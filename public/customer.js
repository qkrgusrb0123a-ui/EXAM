function view(page) {
  $('shop').hidden=page==='mine'
  $('mine').hidden=page!=='mine'
  $('catalog').hidden=page!=='menu'
  $('shop').classList.toggle('basket',page==='basket')
  $('bottom').hidden=page!=='menu'
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===page))
  window.scrollTo(0,0)
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>view(b.dataset.view))
let tracking=''
async function lookup() {
  const number=tracking
  if (!number) return
  try {
    const order=await api('orders/'+number)
    if (tracking!==number) return
    $('result').textContent='#'+order.id+' · '+labels[order.status]
    if (order.status==='COMPLETED') tracking=''
  } catch(e) {
    if (tracking===number) {
      tracking=''
      $('result').textContent=e.message
    }
  }
}
$('lookup').onsubmit=e=>{
  e.preventDefault()
  tracking=e.target.elements[0].value
  lookup()
}
async function myOrders() {
  const orders=read('token')?await api('me/orders'):[]
  render('orders',orders.reverse().map(o=>ticket(o)).join('') || '<p class="empty">진행 중이거나 오늘 완료된 주문이 없습니다.</p>')
}
function refresh() {
  Promise.all([loadStore(),myOrders(),lookup()]).catch(report)
}
function afterOrder() { view('mine'); refresh() }
loadMenus().catch(report)
refresh()
setInterval(refresh,3000)
setInterval(()=>loadMenus().catch(report),5000)
