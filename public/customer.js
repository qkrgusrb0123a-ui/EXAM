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
    if (['COMPLETED','CANCELLED'].includes(order.status)) tracking=''
  } catch(e) {
    if (tracking===number) {
      tracking=''
      $('result').textContent=e.message
    }
  }
}
$('lookup').onsubmit=e=>{
  e.preventDefault()
  $('orders').hidden=true
  $('showAll').hidden=false
  tracking=$('number').value.replace(/\D/g,'').replace(/^0+/,'')
  if (!tracking || tracking.length>10) {
    tracking=''
    $('result').textContent='주문번호를 확인해 주세요.'
    return
  }
  $('result').textContent='조회 중…'
  lookup()
}
async function myOrders() {
  const orders=read('token')?await api('me/orders'):[]
  render('orders',orders.reverse().map(o=>ticket(o)).join('') || '<p class="empty">진행 중이거나 오늘 완료·취소된 주문이 없습니다.</p>')
}
function refresh() {
  Promise.all([loadStore(),$('orders').hidden?lookup():myOrders()]).catch(report)
}
function showAll() {
  tracking=$('number').value=$('result').textContent=''
  $('orders').hidden=false
  $('showAll').hidden=true
  refresh()
}
$('showAll').onclick=showAll
function afterOrder(id) {
  showAll()
  view('mine')
  $('receiptNumber').textContent='주문번호 #'+id
  $('receipt').showModal()
}
loadMenus().catch(report)
refresh()
setInterval(refresh,3000)
setInterval(()=>loadMenus().catch(report),5000)
