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
    $('result').textContent='주문번호 #'+order.id+' · '+labels[order.status]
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
  tracking=$('number').value.replace(/^#/,'')
  $('result').textContent='조회 중…'
  lookup()
}
async function myOrders() {
  const orders=read('token')?await api('me/orders'):[]
  render('orders',orders.reverse().map(o=>ticket(o)).join('') || '<p class="empty">진행 중이거나 오늘 완료된 주문이 없습니다.</p>')
}
function refresh() {
  Promise.all([loadStore(),myOrders(),lookup()]).catch(report)
}
function afterOrder(id) {
  tracking=$('number').value=String(id)
  $('result').textContent='조회 중…'
  view('mine')
  refresh()
}
const recent=read('numbers',[])[0]
if (recent) {
  showReceipt(recent,'최근 모바일 주문')
  $('number').value=String(recent)
}
loadMenus().catch(report)
refresh()
setInterval(refresh,3000)
setInterval(()=>loadMenus().catch(report),5000)
