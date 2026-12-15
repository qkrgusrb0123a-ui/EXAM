const $ = id => document.getElementById(id)
const onsite = !!$('panel')
const money = n => Number(n).toLocaleString('ko-KR')+'원'
const labels = {RECEIVED:'접수',COOKING:'조리중',COMPLETED:'준비 완료',CANCELLED:'주문 취소'}
const escapeText = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('')
const prefix = onsite?'counter':'mobile'
const read = (k, fallback) => JSON.parse(localStorage.getItem(prefix+k) || 'null') ?? fallback
const save = (k,v) => localStorage.setItem(prefix+k, JSON.stringify(v))
let timer
function notify(text) {
  $('message').textContent=text
  $('message').hidden=false
  clearTimeout(timer)
  timer=setTimeout(()=>$('message').hidden=true,4500)
}
async function api(path,body,method=body?'POST':'GET') {
  const headers={'Content-Type':'application/json'}
  if (!onsite && read('token')) headers['X-Guest-Token']=read('token')
  const response=await fetch('/api/'+path,{method,headers,body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
  const data=await response.json()
  if (response.status===401 && onsite) showLogin()
  if (!response.ok) throw Error(data.error)
  return data
}
function report(e) { notify(e.name==='Error'?e.message:'연결을 확인하고 다시 시도하세요.') }
function render(id,html) {
  if ($(id).innerHTML!==html) $(id).innerHTML=html
}
function ticket(o,controls=false) {
  const button=controls && ['RECEIVED','COOKING'].includes(o.status)
    ? '<button class="primary" data-order="'+o.id+'" data-next="'+(o.status==='RECEIVED'?'COOKING':'COMPLETED')+'">'+(o.status==='RECEIVED'?'조리 시작':'준비 완료')+'</button>'+
      '<button class="cancelOrder" data-order="'+o.id+'" data-next="CANCELLED">주문 취소</button>':''
  return '<article class="'+o.status+'"><div class="row"><b>주문번호 #'+o.id+' · '+(o.order_type==='MOBILE'?'모바일':'현장')+'</b><em>'+labels[o.status]+'</em></div>'+
    '<small>접수 '+o.created_at+(o.completed_at?'<br>'+(o.status==='CANCELLED'?'취소 ':'완료 ')+o.completed_at:'')+'</small>'+
    o.items.map(i=>'<p>'+escapeText(i.menu_name)+' × '+i.quantity+' · '+money(i.price*i.quantity)+'</p>').join('')+
    '<strong>'+money(o.total_price)+'</strong>'+button+'</article>'
}
let menus=[], open=false, cart=read('cart',{}), items=[], total=0, busy=false, limitReached=false
async function loadStore() {
  const s=await api('store')
  open=!!s.is_open
  $('store').textContent=(open?'영업 중':'영업 종료')+' · 대기 '+s.waiting+'건'
  if (onsite) $('toggle').textContent=open?'영업 종료':'영업 시작'
  else {
    limitReached=s.remaining===0
    $('reorder').hidden=!s.used
    $('reorder').disabled=!open||limitReached
    $('reorder').textContent=limitReached?'오늘의 주문 횟수를 모두 사용했습니다':'추가 주문하기 · '+s.remaining+'회 남음'
  }
  draw()
}
async function loadMenus() {
  menus=await api('menus')
  draw()
}
function draw() {
  render('menus',menus.map(m=>'<button class="food" data-add="'+m.id+'" '+(!open||m.sold_out?'disabled':'')+'>'+
    '<span class="photo p'+m.id+'"></span><span class="caption"><b>'+escapeText(m.name)+'</b><small>'+money(m.price)+'</small><i>'+(m.sold_out?'품절':'+')+'</i></span></button>').join(''))
  if (onsite) render('stock',menus.map(m=>'<article class="row"><b>'+escapeText(m.name)+' · '+(m.sold_out?'품절':'판매 중')+'</b><button data-stock="'+m.id+'">'+(m.sold_out?'판매 재개':'품절 처리')+'</button></article>').join(''))
  items=menus.filter(m=>cart[m.id]).map(m=>({id:m.id,price:m.price,quantity:cart[m.id]}))
  total=items.reduce((sum,i)=>sum+i.quantity*i.price,0)
  const count=items.reduce((sum,i)=>sum+i.quantity,0)
  render('lines',items.map(i=>{
    const m=menus.find(m=>m.id===i.id)
    return '<div class="line"><div class="row"><b>'+escapeText(m.name)+(m.sold_out?' (품절)':'')+'</b><button data-remove="'+m.id+'">삭제</button></div>'+
      '<div class="row"><span><button data-minus="'+m.id+'">−</button> '+i.quantity+' <button data-add="'+m.id+'">+</button></span>'+money(i.price*i.quantity)+'</div></div>'
  }).join('') || '<p class="empty">메뉴를 눌러 담아 주세요.</p>')
  const blocked=limitReached&&!read('pending')
  $('pay').disabled=blocked||busy||!open||!count||menus.some(m=>cart[m.id]&&m.sold_out)
  $('pay').textContent=blocked?'오늘의 주문 횟수를 모두 사용했습니다':money(total)+' · 주문 확인'
  if (!onsite) {
    $('count').textContent=count
    $('bottom').textContent='장바구니 '+count+'개 · '+money(total)
  }
}
document.addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset
  if (!d || busy) return
  const id=d.add||d.minus||d.remove
  if (!id) return
  const n=(cart[id]||0)+(d.add?1:-1)
  if (n>99) return notify('메뉴당 최대 99개입니다.')
  if (d.remove || !n) delete cart[id]
  else cart[id]=n
  save('cart',cart)
  save('pending',null)
  draw()
})
let pending
$('pay').onclick=()=>{
  pending=read('pending')
  if (JSON.stringify(pending?.items)!==JSON.stringify(items)) {
    pending={items,request_key:randomKey()}
    save('pending',pending)
  }
  $('summary').innerHTML=items.map(i=>'<p>'+escapeText(menus.find(m=>m.id===i.id).name)+' × '+i.quantity+' · '+money(i.price*i.quantity)+'</p>').join('')+'<b>합계 '+money(total)+'</b>'
  $('notice').textContent=onsite?'현장 결제를 확인한 후 등록하세요.':'실제 금액이 청구되지 않는 모의 결제입니다.'
  $('submit').textContent=onsite?'결제 확인 및 등록':'결제하기'
  $('confirm').showModal()
}
$('cancel').onclick=()=>$('confirm').close()
$('confirm').oncancel=e=>{ if (busy) e.preventDefault() }
$('submit').onclick=async ()=>{
  if (busy) return
  busy=$('submit').disabled=$('cancel').disabled=true
  try {
    if (!onsite && !read('token')) save('token',(await api('guests',{})).token)
    const order=await api(onsite?'admin/orders':'orders',pending)
    cart={}
    save('cart',cart)
    save('pending',null)
    $('confirm').close()
    afterOrder(order.id)
  } catch(e) {
    $('notice').textContent=e.name==='Error'?e.message:'접수 여부를 확인할 수 없습니다. 같은 요청으로 다시 시도하세요.'
  } finally {
    busy=$('submit').disabled=$('cancel').disabled=false
    draw()
  }
}
