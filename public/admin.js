let logged=false
function showLogin() {
  logged=false
  $('login').hidden=false
  $('panel').hidden=$('logout').hidden=true
}
function page(name) {
  for (const el of document.querySelectorAll('[data-page]')) {
    $(el.dataset.page).hidden=el.dataset.page!==name
    el.classList.toggle('active',el.dataset.page===name)
  }
  if (name==='history') historyList().catch(report)
}
async function historyList() {
  const date=$('date').value
  if (!date) return
  const rows=await api('admin/history?date='+date)
  if ($('date').value===date) render('past',rows.map(o=>ticket(o)).join('') || '<p>접수된 주문이 없습니다.</p>')
}
$('date').value=new Date(Date.now()+9*3600000).toISOString().slice(0,10)
$('date').onchange=()=>historyList().catch(report)
async function dashboard() {
  const [stats,orders]=await Promise.all([api('admin/dashboard'),api('admin/orders')])
  render('stats',[['신규',stats.received],['조리중',stats.cooking],['전체 대기',stats.waiting],['오늘 완료',stats.completed],['오늘 매출',money(stats.sales)]].map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join(''))
  render('board',Object.entries(labels).map(([status,label])=>'<section><h2>'+label+'</h2>'+
    (orders.filter(o=>o.status===status).map(o=>ticket(o,true)).join('')||'<p class="empty">주문 없음</p>')+'</section>').join(''))
}
async function start() {
  await dashboard()
  logged=true
  $('login').hidden=true
  $('panel').hidden=$('logout').hidden=false
  page('dashboard')
  await Promise.all([loadStore(),loadMenus()])
}
$('login').onsubmit=async e=>{
  e.preventDefault()
  try {
    await api('admin/login',{username:$('username').value,password:$('password').value})
    $('password').value=''
    await start()
  } catch(e) { report(e) }
}
$('logout').onclick=async ()=>{
  try {
    await api('admin/logout',{})
    save('cart',{})
    save('pending',null)
    location.reload()
  } catch(e) { report(e) }
}
function refresh() {
  if (logged) Promise.all([dashboard(),loadStore()]).catch(report)
}
function afterOrder(id) {
  $('receiptLabel').textContent='최근 현장 주문 등록 완료'
  $('receiptNumber').textContent='주문번호 #'+id
  $('receipt').hidden=false
  page('dashboard')
  window.scrollTo(0,0)
  refresh()
}
document.addEventListener('click',async e=>{
  const button=e.target.closest('button')
  if (!button || !logged) return
  const d=button.dataset
  if (d.page) return page(d.page)
  if (!(d.stock||d.order||button.id==='toggle')) return
  if (d.next==='CANCELLED' && !window.confirm('주문번호 #'+d.order+'의 모든 메뉴를 취소하시겠습니까?')) return
  button.disabled=true
  try {
    if (d.stock) {
      const menu=menus.find(m=>m.id===Number(d.stock))
      await api('menus/'+menu.id,{sold_out:!menu.sold_out},'PATCH')
      await loadMenus()
    } else if (d.order) {
      await api('orders/'+d.order,{status:d.next},'PATCH')
      await Promise.all([dashboard(),loadStore()])
    } else {
      await api('admin/store',{is_open:!open},'PATCH')
      await loadStore()
    }
  } catch(e) { report(e) }
  finally { button.disabled=false }
})
start().catch(e=>{ if (e.message!=='관리자 로그인이 필요합니다.') report(e) })
setInterval(refresh,3000)
setInterval(()=>{ if (logged) loadMenus().catch(report) },5000)
