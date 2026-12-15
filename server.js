const express = require('express')
const session = require('express-session')
const bcrypt = require('bcryptjs')
const { rateLimit } = require('express-rate-limit')
const { randomBytes, createHash } = require('node:crypto')
const { query, transaction } = require('./db')
const { ADMIN_ID, ADMIN_HASH, SESSION_SECRET, COOKIE_SECURE } = process.env
if (!ADMIN_ID || !ADMIN_HASH || bcrypt.getRounds(ADMIN_HASH) < 10 || !(SESSION_SECRET?.length >= 32))
  throw Error('관리자 계정과 비밀번호 해시, 세션 키를 확인하세요.')

const app = express()
app.disable('x-powered-by')
app.use((req,res,next) => {
  res.set('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  res.set('X-Content-Type-Options','nosniff')
  next()
})
app.get('/admin', (_,res) => res.sendFile(__dirname + '/public/admin.html'))
app.use(express.static(__dirname + '/public'))
app.use('/api', (req,res,next) => {
  res.set('Cache-Control','no-store')
  if (!['GET','HEAD'].includes(req.method) && !req.is('application/json'))
    return res.status(415).json({error:'JSON 요청이 필요합니다.'})
  next()
}, express.json({limit:'12kb'}), session({
  secret:SESSION_SECRET, saveUninitialized:false, resave:false,
  cookie:{httpOnly:true, sameSite:'strict', secure:COOKIE_SECURE==='true', maxAge:28800000}
}))
function check(ok, message='입력값을 확인하세요.', status=400) {
  if (!ok) throw Object.assign(Error(message),{status,public:true})
}
function admin(req,res,next) {
  check(req.session.admin, '관리자 로그인이 필요합니다.',401)
  next()
}
const hex = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x)
function guest(req) {
  const token = req.get('X-Guest-Token')
  check(hex(token),'비회원 토큰이 필요합니다.',401)
  return createHash('sha256').update(token).digest('hex')
}
function id(req) {
  check(/^[1-9]\d{0,9}$/.test(req.params.id))
  return Number(req.params.id)
}
const limit = n => rateLimit({windowMs:60000,limit:n,message:{error:'잠시 후 다시 시도하세요.'}})
app.post('/api/admin/login',limit(10),async (req,res,next) => {
  const {username,password} = req.body || {}
  check(typeof password==='string' && await bcrypt.compare(password,ADMIN_HASH) && username===ADMIN_ID,
    '아이디 또는 비밀번호를 확인하세요.',401)
  req.session.regenerate(err => {
    if (err) return next(err)
    req.session.admin=true
    res.json({ok:true})
  })
})
app.use('/api/admin',admin)
app.post('/api/admin/logout',(req,res,next)=>req.session.destroy(err=>err?next(err):res.json({ok:true})))
app.get('/api/health',async (_,res)=>{
  check((await query('SELECT id FROM store WHERE id=1')).length,'DB 초기화 필요',503)
  res.json({ok:true})
})
app.get('/api/menus',async (_,res)=>res.json(await query('SELECT * FROM menus ORDER BY id')))
const activeOrders="status IN ('RECEIVED','COOKING')"
app.patch('/api/admin/store', async (req,res)=>{
  check(typeof req.body?.is_open==='boolean')
  await query('UPDATE store SET is_open=? WHERE id=1',[req.body.is_open])
  res.json({ok:true})
})
app.patch('/api/menus/:id',admin,async (req,res)=>{
  check(typeof req.body?.sold_out==='boolean')
  const result=await query('UPDATE menus SET sold_out=? WHERE id=?',[req.body.sold_out,id(req)])
  check(result.affectedRows,'없는 메뉴입니다.',404)
  res.json({ok:true})
})
app.post('/api/guests',(_,res)=>res.json({token:randomBytes(32).toString('hex')}))

// Store a single local business clock independent of the RDS session time zone.
const now='DATE_ADD(UTC_TIMESTAMP(), INTERVAL 9 HOUR)'
const today='DATE('+now+')'
const daily='completed_at >= '+today+' AND completed_at < '+today+' + INTERVAL 1 DAY'
const visibleOrders=activeOrders+' OR ('+daily+')'
const mobileLimit=4
const mobileCount="SELECT COUNT(*) AS used FROM orders WHERE guest_token_hash=? AND status!='CANCELLED' AND created_at >= "+today+" AND created_at < "+today+" + INTERVAL 1 DAY"
app.get('/api/store',async (req,res)=>{
  const hash=req.get('X-Guest-Token')?guest(req):null
  const [store]=await query('SELECT is_open,(SELECT COUNT(*) FROM orders WHERE '+activeOrders+') waiting, ('+mobileCount+') used FROM store WHERE id=1',[hash])
  res.json({...store,remaining:Math.max(0,mobileLimit-store.used)})
})
function receive(type) {
  return async (req,res)=>{
    const hash=type==='MOBILE'?guest(req):null
    const {items,request_key:key}=req.body || {}
    check(hex(key) && Array.isArray(items) && items.length && items.length<=5)
    check(items.every(i=>Number.isInteger(i?.id) && Number.isInteger(i.quantity) && i.quantity>=1 && i.quantity<=99))
    check(new Set(items.map(i=>i.id)).size===items.length)
    const result=await transaction(async db=>{
      const run=(sql,args)=>query(sql,args,db)
      // Serialize both sales channels and closing against the same store row.
      const [store]=await run('SELECT is_open FROM store WHERE id=1 FOR UPDATE')
      const [prior]=await run('SELECT id,guest_token_hash FROM orders WHERE request_key=?',[key])
      if (prior) {
        check(prior.guest_token_hash===hash,'요청 키가 중복되었습니다.',409)
        return {id:prior.id}
      }
      check(store?.is_open,'영업이 종료되었습니다.',409)
      if (hash) {
        const [count]=await run(mobileCount,[hash])
        check(count.used<mobileLimit,'오늘의 주문 횟수를 모두 사용했습니다.',409)
      }
      const menus=await run('SELECT * FROM menus ORDER BY id FOR UPDATE')
      let total=0
      const lines=items.map(i=>{
        const m=menus.find(m=>m.id===i.id)
        check(m && !m.sold_out,'판매할 수 없는 메뉴가 있습니다.',409)
        check(m.price===i.price,'가격이 변경되었습니다. 다시 확인하세요.',409)
        total+=m.price*i.quantity
        return [m.id,m.name,i.quantity,m.price]
      })
      const {insertId}=await run('INSERT INTO orders(order_type,total_price,guest_token_hash,request_key,created_at) VALUES(?,?,?,?,'+now+')',[type,total,hash,key])
      for (const line of lines) await run('INSERT INTO order_items(order_id,menu_id,menu_name,quantity,price) VALUES(?,?,?,?,?)',[insertId,...line])
      return {id:insertId}
    })
    res.json(result)
  }
}
app.post('/api/orders',limit(30),receive('MOBILE'))
app.post('/api/admin/orders',receive('ONSITE'))
app.get('/api/orders/:id',async (req,res)=>{
  const [row]=await query('SELECT id,status FROM orders WHERE id=?',[id(req)])
  check(row,'주문 번호를 찾을 수 없습니다.',404)
  res.json(row)
})
app.patch('/api/orders/:id',admin,async (req,res)=>{
  const status=req.body?.status
  check(['COOKING','COMPLETED','CANCELLED'].includes(status))
  const previous=status==='CANCELLED'?activeOrders:status==='COOKING'?"status='RECEIVED'":"status='COOKING'"
  const endedAt=status==='COOKING'?'NULL':now
  const result=await query('UPDATE orders SET status=?,completed_at='+endedAt+' WHERE id=? AND '+previous,
    [status,id(req)])
  check(result.affectedRows,'이미 처리되었거나 없는 주문입니다.',409)
  res.json({ok:true})
})
async function list(where,args=[]) {
  const rows=await query('SELECT o.id,order_type,status,total_price,created_at,completed_at,menu_name,quantity,price FROM orders o JOIN order_items i ON o.id=i.order_id WHERE '+where+' ORDER BY o.id,i.id',args)
  const groups=new Map()
  for (const {menu_name,quantity,price,...order} of rows) {
    if (!groups.has(order.id)) groups.set(order.id,{...order,items:[]})
    groups.get(order.id).items.push({menu_name,quantity,price})
  }
  return [...groups.values()]
}
app.get('/api/me/orders',async (req,res)=>res.json(await list(
  'guest_token_hash=? AND ('+visibleOrders+')',[guest(req)])))
app.get('/api/admin/orders',async (_,res)=>res.json(await list(visibleOrders)))
app.get('/api/admin/history',async (req,res)=>{
  const date=req.query.date
  check(typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date))
  res.json(await list('created_at>=? AND created_at<DATE_ADD(CAST(? AS DATE),INTERVAL 1 DAY)',[date,date]))
})
app.get('/api/admin/dashboard',async (_,res)=>{
  const [row]=await query("SELECT COUNT(IF(status='RECEIVED',1,NULL)) received, COUNT(IF(status='COOKING',1,NULL)) cooking, COUNT(IF(status='COMPLETED',1,NULL)) completed, COALESCE(SUM(IF(status='COMPLETED',total_price,0)),0) sales FROM orders WHERE "+visibleOrders)
  res.json({...row,waiting:row.received+row.cooking})
})
app.use((err,req,res,next)=>{
  if (!err.public) console.error(err.code || err.name)
  res.status(err.status || 500).json({error:err.public?err.message:'요청을 처리하지 못했습니다. 다시 시도하세요.'})
})
app.listen(3000,'0.0.0.0',()=>console.log('TruckOrder :3000'))
