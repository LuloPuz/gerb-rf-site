(() => {
'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const gate=$('[data-gate]'),dashboard=$('[data-dashboard]'),message=$('[data-message]');
let generation=0,tab='overview',busy=false,orders=[],variants=[],orderCursor=null,catalogCursor=null,reference='';
let marker=null,mutationBusy=false,catalogTotal=0,filterTimer=null;
let calculations=[],calculationCursor=null,calculationLifecycle=false;
const calculationStatuses=new Set(['Новая заявка','Подтверждён','Ожидает оплаты','В производстве','Отправлен','Получен','Отменён','На расчёте','Предложение отправлено','Согласовано','Отменено']);
const displayCalculationStatus=s=>({'На расчёте':'Новая заявка','Предложение отправлено':'Новая заявка','Согласовано':'Подтверждён','Отменено':'Отменён'}[s]||s);
const catalogDrafts=new Map(),expandedProducts=new Set();
const createDialog=$('[data-create-dialog]'),createForm=$('[data-create-form]'),createStatus=$('[data-create-status]');
let createExisting=false;
const photoDialog=$('[data-photo-dialog]'),photoForm=$('[data-photo-form]'),photoList=$('[data-photo-list]'),photoStatus=$('[data-photo-status]');
let photoSku=null,photoGeneration=0,photoRecords=[];
const detailsDialog=$('[data-details-dialog]'),detailsForm=$('[data-details-form]'),detailsStatus=$('[data-details-status]');
const detailsKeys=['title','finish','category','description','material','specs','leadTime'];
const displayKeys=['productTitle','eyebrow','productFinish'];
let detailsSku=null,detailsRevision=null,detailsGeneration=0,displaySupported=false;
const previewDialog=$('[data-preview-dialog]'),previewBody=$('[data-preview-body]'),previewStatus=$('[data-preview-status]');
let previewGeneration=0;
const reviewDialog=$('[data-review-dialog]'),reviewBody=$('[data-review-body]'),reviewStatus=$('[data-review-status]');
let reviewGeneration=0;
const transitions={'Новая заявка':['Подтверждён','Отменён'],'Подтверждён':['Ожидает оплаты','В производстве','Отменён'],'Ожидает оплаты':['В производстве','Отменён'],'В производстве':['Отправлен','Отменён'],'Отправлен':['Получен']};
const originOK=location.origin==='https://gerbrf.ru';
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;return el;};
const money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
const validCost=n=>Number.isSafeInteger(n)&&n>=1&&n<=100000000;
const taxRate=7;
const decimalMoney=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n)+' ₽';
const percent=n=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:2}).format(n)+'%';
function economics(price,cost){
 if(!validCost(price)||!validCost(cost))return null;
 const tax=price*taxRate/100,profit=(price*93-cost*100)/100;
 return {tax,profit,margin:profit/price*100};
}
async function editPurchaseCost(item,cost,button){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog'||!validCost(cost)||!Object.hasOwn(item,'cost'))return;
 if(cost===item.cost)return;
 const current=generation,session=marker;mutationBusy=true;button.disabled=true;
 try{
  const response=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'purchaseCost',id:item.id,expectedCost:item.cost,cost}),signal:AbortSignal.timeout(12000)});
  if(current!==generation)return;
  if(response.status===401||response.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(response.status===409){await select('catalog');message.textContent='Закупочная цена или сессия изменились. Проверьте обновлённые данные.';return;}
  if(!response.ok)throw Error();
  const result=await response.json();if(result?.id!==item.id||result.cost!==cost)throw Error();
  item.cost=cost;await select('catalog');message.textContent='Закупочная цена сохранена.';
 }catch{if(current===generation)message.textContent='Не удалось подтвердить сохранение закупки. Обновите данные.';}
 finally{mutationBusy=false;button.disabled=false;}
}
const date=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}):'—';};
function clear(){
 generation++;busy=false;marker=null;reference='';clearPhotos();clearDetails();clearPreview();clearReview();if(createDialog.open)createDialog.close();createForm.reset();createStatus.textContent='';catalogDrafts.clear();expandedProducts.clear();orders=[];variants=[];orderCursor=null;catalogCursor=null;
 resetCalculations(true);
 dashboard.hidden=true;gate.hidden=false;$('[data-logout]').hidden=true;
 for(const s of ['[data-stats]','[data-intake]','[data-orders]','[data-catalog]','[data-release]','[data-code]'])$(s).replaceChildren();
 for(const s of ['[data-enroll]','[data-code]','[data-copy]','[data-login]','[data-retry]','[data-orders-more]','[data-catalog-more]'])$(s).hidden=true;
 $('[data-enroll-status]').textContent='';message.textContent='';
}
function deny(text,login=false,enroll=false){
 clear();$('[data-gate-status]').textContent=text;$('[data-login]').hidden=!login;
 $('[data-retry]').hidden=false;$('[data-enroll]').hidden=!enroll;
}
async function get(path){
 const r=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
 if(!r.ok){const err=Error('HTTP '+r.status);err.status=r.status;throw err;}
 return r.json();
}
function failure(err,current){
 if(current!==generation)return;
 if(err.status===401||err.status===403)deny('Доступ к панели закрыт. Войдите заново в аккаунт администратора.',true,err.status===403);
 else message.textContent='Не удалось загрузить данные. Нажмите «Обновить».';
}
async function boot(){
 clear();const current=generation;
 if(!originOK){deny('Панель доступна только на gerbrf.ru.');return;}
 $('[data-gate-status]').textContent='Проверяем права доступа…';
 try{
 const r=await get('/api/admin/session');if(current!==generation)return;
 if(r.authorized!==true||typeof r.sessionMarker!=='string'||!/^[a-f0-9]{64}$/.test(r.sessionMarker))throw Error();
 marker=r.sessionMarker;
 gate.hidden=true;dashboard.hidden=false;$('[data-logout]').hidden=false;
 await select(tab);
 }catch(err){if(current!==generation)return;deny(err.status===401?'Войдите в личный кабинет.':err.status===403?'Административный доступ не подтверждён. Если вы владелец, войдите заново через Яндекс ID (административная сессия действует 12 часов).':'Не удалось проверить доступ. Повторите попытку.',err.status===401||err.status===403,err.status===403);}
}
async function select(key){
 tab=key;const current=++generation;busy=false;
 all('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===key)));
 all('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==key);
 $('[data-title]').textContent={overview:'Обзор',orders:'Заказы',calculations:'Расчётные заявки',catalog:'Товары',publication:'Публикация'}[key];
 // Drop private data from inactive panels.
 resetCalculations(key!=='calculations');
 orders=[];variants=[];orderCursor=null;catalogCursor=null;
 $('[data-orders]').replaceChildren();$('[data-catalog]').replaceChildren();$('[data-release]').replaceChildren();
 $('[data-orders-more]').hidden=true;$('[data-catalog-more]').hidden=true;
 message.textContent='Загружаем…';
 if(key==='overview'){
  try{
   const v=await get('/api/admin/overview');if(current!==generation)return;
   const metrics=[['Товары',v.products],['Варианты',v.variants],['Доступные варианты',v.activeVariants],['Все заказы',v.orders],['Новые заявки',v.newOrders]];
   if(!metrics.every(x=>Number.isSafeInteger(x[1])&&x[1]>=0)||typeof v.intakeEnabled!=='boolean')throw Error();
   $('[data-stats]').replaceChildren(...metrics.map(([label,n])=>{const el=node('article',undefined,'sa-stat');el.append(node('span',label),node('strong',n));return el;}));
   $('[data-intake]').textContent=v.intakeEnabled?'Приём заказов включён':'Приём заказов закрыт';
   message.textContent='';
  }catch(err){failure(err,current);}
 }else if(key==='publication')await loadRelease(current);
 else if(key==='calculations')await loadCalculations(false);
 else await load(false);
}

function validRelease(data){
 const p=data?.preflight;
 return data&&['published','intakeEnabled'].every(k=>typeof data[k]==='boolean')&&typeof data.revision==='string'&&/^[a-f0-9]{64}$/.test(data.revision)&&Array.isArray(data.queue)&&p&&typeof p.eligible==='boolean'&&['products','queued','ready','selectedVariants','approved'].every(k=>Number.isSafeInteger(p[k])&&p[k]>=0)&&Array.isArray(p.entries)&&p.entries.every(e=>typeof e.sku==='string'&&/^[0-9]{4}$/.test(e.sku)&&typeof e.valid==='boolean'&&Number.isSafeInteger(e.selected)&&Array.isArray(e.issues));
}
function renderRelease(data){
 const target=$('[data-release]'),p=data.preflight;
 target.replaceChildren();
 const stats=node('div',undefined,'sa-stats');
 for(const [label,value] of [['Всего товаров',p.products],['Опубликовано',p.approved]]){
  const item=node('article',undefined,'sa-stat');item.append(node('span',label),node('strong',value));stats.append(item);
 }
 target.append(stats);
 const state=node('section',undefined,'sa-release-card');
 state.append(node('h2',data.published?'Серверная витрина открыта':'Серверная витрина закрыта'),node('p','Приём заказов: '+(data.intakeEnabled?'открыт':'закрыт'),'sa-note'));
 state.append(node('p','Публикуйте и скрывайте отдельные товары в разделе «Товары». Здесь можно закрыть всю серверную витрину при необходимости.','sa-note'));
 const actions=node('div',undefined,'sa-release-actions'),refresh=node('button','Обновить'),button=node('button','Закрыть всю витрину','sa-status-save');
 refresh.type=button.type='button';refresh.onclick=()=>{if(!mutationBusy)select('publication');};button.disabled=data.intakeEnabled||!data.published;
 button.onclick=()=>changeRelease(data,button);actions.append(refresh,button);state.append(actions);target.append(state);
}
async function loadRelease(current){
 const session=marker;
 try{
  const r=await fetch('/api/admin/catalog/review?release=1',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(35000)});
  if(current!==generation||session!==marker)return;
  if(!r.ok){const e=Error();e.status=r.status;throw e;}
  const data=await r.json();if(current!==generation||session!==marker)return;
  if(!validRelease(data))throw Error();renderRelease(data);message.textContent='';
 }catch(e){failure(e,current);}
}
async function changeRelease(data,button){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='publication'||data.intakeEnabled||!data.published)return;
 const action='close';
 const prompt='Закрыть всю серверную витрину? Все товары будут скрыты. Цены и фотографии сохранятся.';
 if(!window.confirm(prompt))return;
 const current=generation,session=marker;mutationBusy=true;button.disabled=true;
 try{
  const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action,expected:data.revision}),signal:AbortSignal.timeout(35000)});
  if(current!==generation||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok){await select('publication');message.textContent='Действие отклонено. Проверьте актуальное состояние.';return;}
  const result=await r.json();if(current!==generation||session!==marker)return;
  if(!validRelease(result)||result.published!==(action==='publish')||result.intakeEnabled)throw Error();
  renderRelease(result);message.textContent=action==='publish'?'Серверный каталог опубликован. Приём заказов закрыт.':'Серверный каталог закрыт.';
 }catch{if(current===generation){message.textContent='Не удалось подтвердить результат. Обновите состояние перед повтором.';}}
 finally{mutationBusy=false;}
}

async function changeStatus(o,next,button,selectControl){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='orders'||!transitions[o.status]?.includes(next))return;
 if(!window.confirm('Изменить статус заказа № '+String(o.number).padStart(6,'0')+' на «'+next+'»?'))return;
 const current=generation,session=marker;mutationBusy=true;button.disabled=true;selectControl.disabled=true;
 try{
  const r=await fetch('/api/admin/orders/status',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({number:o.number,expected:o.status,next}),signal:AbortSignal.timeout(12000)});
  if(current!==generation)return;
  if(r.status===401||r.status===403){deny('Доступ к панели закрыт. Войдите заново.',true);return;}
  if(r.status===409){await select('orders');message.textContent='Заказ или сессия изменились. Проверьте актуальные данные.';return;}
  if(!r.ok)throw Error();
  const data=await r.json();
  if(data.number!==o.number||data.status!==next)throw Error();
  await select('orders');message.textContent='Статус заказа обновлён.';
 }catch{if(current===generation)message.textContent='Не удалось подтвердить изменение. Обновите список перед повтором.';}
 finally{mutationBusy=false;button.disabled=false;selectControl.disabled=false;}
}
const financeEditable=status=>['Новая заявка','Подтверждён','Ожидает оплаты'].includes(status);
const validDelivery=n=>n===null||typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100000000&&/^\d+(\.\d{1,2})?$/.test(String(n));
const validGoods=(n,kind)=>n===null?kind==='calculations':Number.isSafeInteger(n)&&n>=1&&n<=(kind==='calculations'?100000000:1000000000);
const financeTotal=(g,d)=>g===null||d===null?null:(g*100+Math.round(d*100))/100;
const validFinance=(o,kind)=>validGoods(o.goods,kind)&&validDelivery(o.deliveryPrice)&&o.payableTotal===financeTotal(o.goods,o.deliveryPrice)&&Number.isFinite(Date.parse(o.updatedAt));
const financialText=n=>n===null?'Уточняется':decimalMoney(n);
const headlineFinance=o=>o.payableTotal===null?financialText(o.goods):decimalMoney(o.payableTotal);
function statusAllowed(o,next){
 return !(next==='Подтверждён'&&o.goods===null)&&!(['Ожидает оплаты','В производстве'].includes(next)&&o.payableTotal===null);
}
async function saveFinance(o,kind,goods,delivery,button,fields,refresh){
 if(mutationBusy||busy||!marker||dashboard.hidden||tab!==kind||!financeEditable(o.status)||!validFinance(o,kind)||!validGoods(goods,kind)||!validDelivery(delivery)||goods===o.goods&&delivery===o.deliveryPrice)return;
 if(goods===null&&o.status!=='Новая заявка'||delivery===null&&o.status==='Ожидает оплаты')return;
 const current=generation,session=marker;mutationBusy=true;button.disabled=true;fields.forEach(el=>el.disabled=true);
 try{
  const r=await fetch('/api/admin/orders/finance',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({kind:kind==='calculations'?'calculation':'order',number:o.number,expected:o.status,expectedUpdatedAt:o.updatedAt,goods,deliveryPrice:delivery}),signal:AbortSignal.timeout(12000)});
  if(current!==generation||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(r.status===409){await select(kind);message.textContent='Заказ изменился. Проверьте актуальные данные.';return;}
  if(!r.ok)throw Error();
  const data=await r.json();
  if(current!==generation||session!==marker)return;
  if(data.number!==o.number||data.kind!==(kind==='calculations'?'calculation':'order')||data.status!==o.status||data.goods!==goods||data.deliveryPrice!==delivery||!validFinance(data,kind))throw Error();
  await select(kind);if(generation===current+1&&session===marker&&!message.textContent)message.textContent='Стоимость заказа и доставки сохранена.';
 }catch{if(current===generation&&session===marker)message.textContent='Не удалось подтвердить сохранение. Обновите список перед повтором.';}
 finally{mutationBusy=false;if(current===generation&&session===marker){fields.forEach(el=>el.disabled=false);refresh();}}
}
function financePanel(o,kind='orders'){
 const panel=node('section',undefined,'sa-finance');
 panel.append(node('h3','Стоимость заказа'));
 const grid=node('div',undefined,'sa-payment-grid');
 const editable=financeEditable(o.status)&&(kind!=='calculations'||calculationLifecycle);
 const gbox=node(editable?'label':'div',undefined,'sa-payment-value'),dbox=node(editable?'label':'div',undefined,'sa-payment-value');
 gbox.append(node('span',kind==='calculations'?'Стоимость изделия, ₽':'Стоимость товаров, ₽'));
 dbox.append(node('span','Стоимость доставки, ₽'));
 const totalBox=node('div',undefined,'sa-payment-value sa-payment-total'),total=node('strong',financialText(o.payableTotal));
 totalBox.append(node('span','Итого к оплате'),total);
 grid.append(gbox,dbox,totalBox);
 if(kind==='orders'&&o.goods!==o.total)panel.append(node('p','Первоначальная стоимость товаров: '+money(o.total),'sa-note'));
 if(!editable){
  gbox.append(node('strong',financialText(o.goods)));dbox.append(node('strong',financialText(o.deliveryPrice)));panel.append(grid,node('p','Финансовые данные зафиксированы.','sa-note'));return panel;
 }
 const form=node('form',undefined,'sa-finance-form');form.autocomplete='off';
 const input=(value,min,max,step)=>{const el=node('input');el.type='number';el.min=String(min);el.max=String(max);el.step=String(step);el.inputMode=step===1?'numeric':'decimal';el.placeholder='Уточняется';el.value=value===null?'':String(value);return el;};
 const goods=input(o.goods,1,kind==='calculations'?100000000:1000000000,1),shipping=input(o.deliveryPrice,0,100000000,0.01);
 gbox.append(goods);dbox.append(shipping);
 const button=node('button','Сохранить стоимость','sa-status-save'),feedback=node('p','','sa-note');button.type='submit';feedback.setAttribute('role','status');
 const value=el=>el.value.trim()===''?null:Number(el.value);
 function refresh(){
  const g=value(goods),d=value(shipping),dirty=g!==o.goods||d!==o.deliveryPrice;
  const valid=goods.checkValidity()&&shipping.checkValidity()&&validGoods(g,kind)&&validDelivery(d)&&(g!==null||o.status==='Новая заявка')&&(d!==null||o.status!=='Ожидает оплаты');
  total.textContent=valid?financialText(financeTotal(g,d)):'—';
  button.disabled=!valid||!dirty;
  feedback.textContent=!valid?'Проверьте суммы.':dirty?'Сохраните стоимость перед изменением статуса.':d===null?'Доставка уточняется. Для бесплатной доставки укажите 0 ₽.':'Стоимость сохранена.';
  panel.dataset.dirty=dirty?'1':'0';
 }
 goods.addEventListener('input',refresh);shipping.addEventListener('input',refresh);
 form.addEventListener('submit',e=>{e.preventDefault();if(!button.disabled)saveFinance(o,kind,value(goods),value(shipping),button,[goods,shipping],refresh);});
 const actions=node('div',undefined,'sa-finance-actions');actions.append(feedback,button);form.append(grid,actions);panel.append(form);refresh();return panel;
}
// Load a single order's payment data only when its payment section is opened.
function paymentPanel(o,kind='orders'){
 const panel=node('details',undefined,'sa-payment-prep sa-live-payment');
 const summary=node('summary','Оплата');
 const body=node('div',undefined,'sa-payment-prep-body');
 const result=node('div',undefined,'sa-live-payment-result');
 const feedback=node('p','Откройте раздел для проверки оплаты.','sa-note');feedback.setAttribute('role','status');
 const refresh=node('button','Обновить оплату','sa-status-save');refresh.type='button';
 const actions=node('div',undefined,'sa-payment-actions');actions.append(refresh);
 body.append(result,feedback,actions);panel.append(summary,body);
 const current=generation,session=marker,apiKind=kind==='calculations'?'calculation':'order';
 let loading=false,attempt=0,writing=false,refundReviewRequired=false;
 const valid=()=>current===generation&&session===marker&&!!session&&!dashboard.hidden&&tab===kind&&panel.isConnected;
 const kopecks=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,11})$/.test(v)&&BigInt(v)<=110000000000n;
 const amount=v=>kopecks(v)?decimalMoney(Number(v)/100):'Уточняется';
 const methods={sbp:'СБП',bank_card:'Банковская карта',bank_transfer:'По счёту'};
 const states={reserved:'Ожидает оплаты',unknown:'Требуется сверка',pending:'Ожидает оплаты',waiting_for_capture:'Ожидает подтверждения',succeeded:'Оплачено',canceled:'Отменён'};
 const receipts={reserved:'Подготовлен',unknown:'Требуется сверка',pending:'В обработке',succeeded:'Зарегистрирован',canceled:'Не зарегистрирован'};
 function field(label,value){const el=node('div',undefined,'sa-live-payment-field');el.append(node('span',label),node('strong',value));return el;}

 function hasUnsavedFinance(){return !!panel.closest('.sa-order')?.querySelector('.sa-finance[data-dirty="1"]')||!!panel.parentElement?.querySelector('.sa-finance[data-dirty="1"]');}
 function canAct(){if(!valid()||loading||writing||busy||mutationBusy)return false;if(hasUnsavedFinance()){feedback.textContent='Сначала сохраните изменённую стоимость.';return false;}return true;}
 function button(label,primary=false){const el=node('button',label,primary?'sa-status-save':'sa-bank-secondary');el.type='button';return el;}
 async function bankAction(payload){
  if(!canAct())return;
  writing=true;mutationBusy=true;refresh.disabled=true;
  const controls=[...result.querySelectorAll('button,input,textarea')];controls.forEach(el=>el.disabled=true);
  feedback.textContent='Сохраняем изменение…';
  let notice='';
  try{
   const r=await fetch('/api/admin/orders/payment/bank',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
   if(!valid())return;
   if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
   if(!r.ok){
    const error=(await r.json().catch(()=>({}))).error;
    notice=error==='duplicate_bank_reference'?'Это банковское поступление уже учтено.':error==='bank_payment_disabled'?'Оплата по счёту пока отключена.':r.status===409?'Данные изменились. Проверьте текущее состояние.':'Не удалось выполнить действие. Проверьте текущее состояние.';
   }else{
    const v=await r.json();if(!v||typeof v.paymentId!=='string'||(payload.paymentId&&payload.paymentId!==v.paymentId)||!['reserved','succeeded','canceled'].includes(v.status))throw Error();
    notice='Изменение сохранено.';
   }
  }catch{notice='Результат действия не подтверждён. Проверьте состояние оплаты перед повтором.';}
  finally{
   writing=false;mutationBusy=false;refresh.disabled=false;
   if(valid()){
    // Always replace stale action controls with newly read data; never retry a write automatically.
    result.replaceChildren();
    await loadPayment();
    if(valid()&&notice)feedback.textContent=notice+' '+feedback.textContent;
   }
  }
 }
 function renderBankActions(v){
  const p=v.payment,wrap=node('div',undefined,'sa-bank-actions');
  if(['Подтверждён','Ожидает оплаты'].includes(v.orderStatus)&&v.payableKopecks!==null&&(!p||p.method==='bank_transfer'&&p.status==='reserved')){
   const copy=button('Скопировать сумму и назначение');
   copy.addEventListener('click',async()=>{
    if(!canAct())return;
    const ref=kind==='calculations'?'Расчётный заказ № '+o.number:'Заказ № '+String(o.number).padStart(6,'0');
    const text=[ref,'Товары: '+amount(v.goodsKopecks),'Доставка: '+amount(v.deliveryKopecks),'К оплате (100% предоплата): '+amount(v.payableKopecks),'Назначение: Предоплата за товар, '+ref].join('\n');
    try{await navigator.clipboard.writeText(text);if(valid())feedback.textContent='Сумма и назначение скопированы.';}catch{if(valid())feedback.textContent='Не удалось скопировать. Сумму можно переписать вручную.';}
   });
   wrap.append(copy);
  }
  if(v.orderStatus==='Ожидает оплаты'&&v.payableKopecks!==null&&!p){
   const reserve=button('Выбрать оплату по счёту',true);
   reserve.disabled=!v.bankReservationEnabled;
   if(!v.bankReservationEnabled)reserve.title='Приём банковских платежей пока отключён';
   reserve.addEventListener('click',()=>{
    if(!canAct()||!v.bankReservationEnabled)return;
    if(window.confirm('Зафиксировать оплату по счёту на '+amount(v.payableKopecks)+'? Онлайн-оплата этого заказа будет недоступна до снятия резерва.')){
     bankAction({action:'reserve',kind:apiKind,number:o.number,expectedUpdatedAt:v.updatedAt});
    }
   });
   wrap.append(reserve);
  }
  if(v.orderStatus==='Ожидает оплаты'&&p?.method==='bank_transfer'&&p.status==='reserved'){
   const confirm=button('Подтвердить поступление оплаты',true),release=button('Снять резерв');
   const editor=node('div',undefined,'sa-bank-editor');editor.hidden=true;
   confirm.addEventListener('click',()=>{
    if(!canAct())return;editor.replaceChildren();editor.hidden=false;
    const form=node('form',undefined,'sa-bank-form');form.autocomplete='off';
    const fieldInput=(label,type)=>{const box=node('label',label),input=node('input');input.type=type;input.required=true;box.append(input);return {box,input};};
    const sum=fieldInput('Поступило на счёт, ₽','number');sum.input.min='0.01';sum.input.max='1100000000';sum.input.step='0.01';sum.input.inputMode='decimal';
    const received=fieldInput('Дата поступления','date');
    const reference=fieldInput('Уникальный номер операции из выписки','text');reference.input.maxLength=128;
    const grid=node('div',undefined,'sa-bank-form-grid');grid.append(sum.box,received.box,reference.box);
    const check=node('input');check.type='checkbox';check.required=true;
    const attest=node('label',undefined,'sa-bank-attest');attest.append(check,document.createTextNode('Подтверждаю поступление полной суммы от организации или ИП обычным банковским переводом.'));
    const cancel=button('Отмена'),save=button('Подтвердить оплату',true);save.type='submit';cancel.onclick=()=>{editor.hidden=true;editor.replaceChildren();};
    const row=node('div',undefined,'sa-bank-actions');row.append(cancel,save);
    form.append(node('p','Проверьте банковскую выписку. Ожидаемая сумма: '+amount(p.amountKopecks),'sa-note'),grid,attest,row);
    form.addEventListener('submit',e=>{
     e.preventDefault();if(!canAct()||!form.reportValidity())return;
     const raw=sum.input.value;
     if(!/^\d+(\.\d{1,2})?$/.test(raw)){feedback.textContent='Введите точную сумму из выписки.';return;}
     const [rub,frac='']=raw.split('.');const entered=(BigInt(rub)*100n+BigInt(frac.padEnd(2,'0'))).toString();
     if(entered!==p.amountKopecks){feedback.textContent='Сумма не совпадает. Требуется ручная сверка.';return;}
     const ref=reference.input.value.trim();if(!ref){feedback.textContent='Укажите номер операции.';return;}
     bankAction({action:'confirm',paymentId:p.id,amountKopecks:entered,receivedOn:received.input.value,statementReference:ref,confirmed:check.checked});
    });
    editor.append(form);
   });
   release.addEventListener('click',()=>{
    if(!canAct())return;editor.replaceChildren();editor.hidden=false;
    const form=node('form',undefined,'sa-bank-form'),label=node('label','Причина смены способа оплаты'),reason=node('input');
    reason.required=true;reason.maxLength=500;label.append(reason);
    const check=node('input');check.type='checkbox';check.required=true;
    const attest=node('label',undefined,'sa-bank-attest');attest.append(check,document.createTextNode('Проверил выписку: деньги не поступили. Выставленный счёт отозван, покупатель уведомлён.'));
    const cancel=button('Отмена'),save=button('Снять неоплаченный резерв',true);save.type='submit';cancel.onclick=()=>{editor.hidden=true;editor.replaceChildren();};
    const row=node('div',undefined,'sa-bank-actions');row.append(cancel,save);
    form.append(label,attest,row);
    form.addEventListener('submit',e=>{e.preventDefault();if(!canAct()||!form.reportValidity()||!reason.value.trim())return;bankAction({action:'release',paymentId:p.id,reason:reason.value.trim(),confirmed:check.checked});});
    editor.append(form);
   });
   wrap.append(confirm,release);result.append(wrap,editor);
  }else if(wrap.childNodes.length)result.append(wrap);
 }

 function renderRefundActions(v){
  const p=v.payment;if(!p||p.status!=='succeeded')return;
  const section=node('section',undefined,'sa-refund-section');
  section.append(node('h4','Возвраты'));
  const labels={reserved:'Подготовлен',unknown:'Требуется сверка',pending:'В обработке',succeeded:'Выполнен',canceled:'Отменён'};
  if(p.recentRefunds.length){
   const list=node('div',undefined,'sa-refund-list');
   for(const r of p.recentRefunds){
    if(!r||!kopecks(r.amountKopecks)||!Object.hasOwn(labels,r.status)||typeof r.reason!=='string')throw Error('Invalid refund');
    const item=node('div',undefined,'sa-refund-item'),head=node('div',undefined,'sa-refund-head');
    head.append(node('strong',amount(r.amountKopecks)),node('span',labels[r.status]));
    item.append(head,node('p',date(r.createdAt)+' · '+r.reason,'sa-note'));
    if(r.receiptRegistration)item.append(node('p','Чек: '+(receipts[r.receiptRegistration]||'Требуется проверка'),'sa-note'));
    list.append(item);
   }
   section.append(list);
   if(p.refundCount>p.recentRefunds.length)section.append(node('p','Показаны последние '+p.recentRefunds.length+' из '+p.refundCount+' возвратов.','sa-note'));
  }else section.append(node('p','Возвратов нет.','sa-note'));
  let explanation='';
  if(p.method==='bank_transfer')explanation='Возврат банковского перевода оформляется вручную через банк. Согласуйте его с бухгалтерией; не отменяйте подтверждённое поступление.';
  else if(p.refundUnresolved)explanation='Предыдущий возврат или чек требует сверки. Новый возврат недоступен.';
  else if(p.remainingKopecks==='0')explanation='Вся сумма уже возвращена.';
  else if(p.refundedKopecks!=='0'||p.remainingKopecks!==p.amountKopecks)explanation='Частичный возврат требует отдельной проверки.';
  else if(!['Ожидает оплаты','В производстве'].includes(v.orderStatus)||p.handoverAt!==null||p.settlementStatus!==null)explanation='Возврат после передачи товара оформляется отдельно.';
  else if(p.receiptRegistration!=='succeeded')explanation='Сначала необходимо проверить регистрацию чека предоплаты.';
  if(explanation){section.append(node('p',explanation,'sa-note'));result.append(section);return;}
  const open=button('Оформить возврат'),editor=node('div',undefined,'sa-bank-editor');editor.hidden=true;
  const allowed=v.refundEnabled===true;
  open.disabled=!allowed;
  if(!allowed)section.append(node('p','Перечисление возвратов пока отключено.','sa-note'));
  const row=node('div',undefined,'sa-bank-actions');row.append(open);section.append(row,editor);
  open.addEventListener('click',()=>{
   if(!allowed||!canAct())return;
   editor.replaceChildren();editor.hidden=false;
   const form=node('form',undefined,'sa-bank-form'),reasonLabel=node('label','Причина возврата'),reason=node('textarea');
   reason.required=true;reason.maxLength=400;reason.rows=3;reasonLabel.append(reason);
   const check=node('input');check.type='checkbox';check.required=true;
   const attest=node('label',undefined,'sa-bank-attest');attest.append(check,document.createTextNode('Подтверждаю полный возврат предоплаты покупателю. Товар ещё не передан.'));
   const cancel=button('Отмена'),submit=button('Подтвердить возврат',true);submit.type='submit';cancel.onclick=()=>{editor.hidden=true;editor.replaceChildren();};
   const buttons=node('div',undefined,'sa-bank-actions');buttons.append(cancel,submit);
   form.append(node('p','Сумма возврата: '+amount(p.amountKopecks),'sa-refund-amount'),reasonLabel,attest,buttons);
   form.addEventListener('submit',async e=>{
    e.preventDefault();if(!canAct()||!form.reportValidity()||!allowed||!reason.value.trim())return;
    if(!window.confirm('Вернуть покупателю '+amount(p.amountKopecks)+'?'))return;
    if(!canAct())return;
    const payload={paymentId:p.id,approvalKey:crypto.randomUUID(),amountKopecks:p.amountKopecks,reason:reason.value.trim(),confirmed:check.checked};
    writing=true;mutationBusy=true;refresh.disabled=true;
    const controls=[...result.querySelectorAll('button,input,textarea')];controls.forEach(el=>el.disabled=true);
    feedback.textContent='Проверяем платёж и оформляем возврат…';
    let notice='',uncertain=false;
    try{
     const r=await fetch('/api/admin/orders/payment/refund',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify(payload),signal:AbortSignal.timeout(90000)});
     if(!valid())return;
     if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
     const data=await r.json().catch(()=>({}));
     if(!r.ok){
      uncertain=r.status>=500||data.error==='refund_requires_review';
      notice=uncertain?'Результат возврата не подтверждён. Не повторяйте операцию до сверки с ЮKassa.':data.error==='refund_disabled'?'Возвраты отключены.':'Возврат не принят. Проверьте актуальные данные.';
     }else{
      if(!data||typeof data.id!=='string'||!['unknown','pending','succeeded','canceled'].includes(data.status))throw Error();
      notice=data.status==='succeeded'?'Возврат подтверждён ЮKassa.':data.status==='canceled'?'Возврат отменён ЮKassa.':'Возврат ожидает подтверждения.';
     }
    }catch{uncertain=true;notice='Результат возврата не подтверждён. Не повторяйте операцию до сверки с ЮKassa.';}
    finally{
     writing=false;mutationBusy=false;refresh.disabled=false;
     if(valid()){
      if(uncertain)refundReviewRequired=true;
      result.replaceChildren();await loadPayment();
      if(valid()&&notice)feedback.textContent=notice+' '+feedback.textContent;
     }
    }
   });
   editor.append(form);
  });
  if(refundReviewRequired){open.disabled=true;section.append(node('p','Требуется ручная сверка предыдущей попытки возврата.','sa-note'));}
  result.append(section);
 }
 async function loadPayment(){
  if(!valid()||loading||writing)return;
  loading=true;const id=++attempt;refresh.disabled=true;feedback.textContent='Проверяем оплату…';result.replaceChildren();
  summary.textContent='Оплата';
  try{
   const params=new URLSearchParams({kind:apiKind,number:o.number});
   const r=await fetch('/api/admin/orders/payment?'+params,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
   if(!valid()||id!==attempt)return;
   if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
   if(r.status===409){feedback.textContent='Сессия изменилась. Обновите страницу.';return;}
   if(!r.ok)throw Error('HTTP '+r.status);
   const v=await r.json();if(!valid()||id!==attempt)return;
   if(!v||v.kind!==apiKind||v.number!==o.number||typeof v.orderStatus!=='string'||
    !Number.isFinite(Date.parse(v.updatedAt))||typeof v.onlineEnabled!=='boolean'||typeof v.bankReservationEnabled!=='boolean'||
    !(v.payableKopecks===null||kopecks(v.payableKopecks))||!Object.hasOwn(v,'payment'))throw Error();
   const p=v.payment;
   if(p!==null&&(!p||!Object.hasOwn(methods,p.method)||!Object.hasOwn(states,p.status)||!kopecks(p.amountKopecks)||
    !kopecks(p.refundedKopecks)||!kopecks(p.remainingKopecks)||!Array.isArray(p.recentRefunds)||
    typeof p.refundUnresolved!=='boolean'||typeof p.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(p.id)))throw Error();
   const grid=node('div',undefined,'sa-live-payment-grid');
   let status=p===null?(v.orderStatus==='Отменён'?'Заказ отменён':'Не оплачено'):states[p.status];
   if(p&&p.status==='succeeded'&&BigInt(p.refundedKopecks)>0n)status=p.remainingKopecks==='0'?'Возвращено':'Частичный возврат';
   summary.textContent='Оплата · '+status;
   const state=field('Статус оплаты',status);state.dataset.state=p?.status==='succeeded'&&p.refundedKopecks==='0'?'paid':p?.status==='unknown'||p?.refundUnresolved?'warning':'neutral';
   grid.append(state,field('Способ оплаты',p?methods[p.method]:'Не выбран'),field('К оплате',amount(v.payableKopecks)));
   result.append(grid);
   if(p){
    if(p.succeededAt)result.append(node('p','Подтверждена: '+date(p.succeededAt),'sa-note'));
    if(p.method==='bank_transfer')result.append(node('p','Счёт и реквизиты согласовываются с менеджером вне сайта.','sa-note'));
    else{
     const fiscal=node('div',undefined,'sa-live-payment-grid sa-live-payment-fiscal');
     fiscal.append(field('Чек предоплаты',p.receiptRegistration?receipts[p.receiptRegistration]||'Требуется проверка':'Нет данных'),
      field('Чек полного расчёта',p.settlementStatus?receipts[p.settlementStatus]||'Требуется проверка':'Не сформирован'));
     result.append(fiscal);
    }
    if(p.refundedKopecks!=='0'||p.refundUnresolved)result.append(node('p','Возвращено: '+amount(p.refundedKopecks)+(p.refundUnresolved?' · Возврат требует проверки.':''),'sa-note'));
   }
   if(v.orderStatus!==o.status||v.payableKopecks!==(o.payableTotal===null?null:String(Math.round(o.payableTotal*100)))){
    feedback.textContent='Заказ изменился. Обновите список заказов.';
   }else{
    feedback.textContent=!v.onlineEnabled&&!v.bankReservationEnabled?'Приём новых платежей отключён.':'Данные оплаты обновлены.';
    renderBankActions(v);
    renderRefundActions(v);
   }
  }catch{if(valid()&&id===attempt){summary.textContent='Оплата · Нет данных';result.replaceChildren();feedback.textContent='Не удалось проверить оплату. Повторите запрос.';}}
  finally{if(id===attempt){loading=false;refresh.disabled=false;}}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)loadPayment();});
 refresh.addEventListener('click',loadPayment);
 return panel;
}

function renderOrders(){
 const q=$('[data-order-search]').value.trim().toLowerCase(),status=$('[data-order-filter]').value;
 const list=orders.filter(o=>(!status||o.status===status)&&(!q||[o.number,String(o.number).padStart(6,'0'),'№ '+String(o.number).padStart(6,'0'),'ДРЖ-'+o.number,o.customer?.name,o.customer?.phone,o.customer?.email,o.customer?.organization,...(o.items||[]).map(i=>i.sku)].join(' ').toLowerCase().includes(q)));
 const target=$('[data-orders]');target.replaceChildren();
 if(!list.length){target.append(node('p',orders.length?'Среди загруженных заказов ничего не найдено.':'Заказов пока нет.','sa-empty'));return;}
 for(const o of list){
  const card=node('article',undefined,'sa-order'),head=node('div',undefined,'sa-order-head'),title=node('div');
  title.append(node('h2','Заказ № '+String(o.number).padStart(6,'0')),node('p',date(o.createdAt),'sa-note'));
  head.append(title,node('span',o.status,'sa-pill'),node('strong',headlineFinance(o)));card.append(head);
  const details=node('details');details.append(node('summary','Подробнее о заказе'));
  const contact=node('div',undefined,'sa-details');
  for(const [label,value] of [['Имя',o.customer?.name],['Телефон',o.customer?.phone],['Email',o.customer?.email],['Организация',o.customer?.organization],['ИНН',o.customer?.inn],['Доставка',o.delivery],['Адрес',o.customer?.address],['Комментарий',o.comment]]){const el=node('p');el.append(node('strong',label+': '),document.createTextNode(value||'—'));contact.append(el);}
  details.append(contact,node('h3','Состав заказа'));
  for(const i of o.items||[]){const item=node('div',undefined,'sa-item');item.append(node('strong',i.title),node('p',[i.sku,i.size,i.finish].filter(Boolean).join(' · '),'sa-note'),node('p',i.quantity+' шт. × '+money(i.price)));details.append(item);}
  if(o.history?.length){details.append(node('h3','История статусов'));for(const h of o.history)details.append(node('p',date(h.at)+' · '+h.status,'sa-note'));}
  card.append(details);
  const quick=node('div',undefined,'sa-order-contact');
  if(o.customer?.name)quick.append(node('strong',o.customer.name));
  for(const [value,scheme] of [[o.customer?.phone,'tel:'],[o.customer?.email,'mailto:']]){if(typeof value!=='string'||!value)continue;const a=node('a',value);a.href=scheme+value;quick.append(a);}
  if(quick.childNodes.length)head.after(quick);
  card.append(financePanel(o),paymentPanel(o));
  const available=transitions[o.status]||[];
  if(available.length){
   const action=node('div',undefined,'sa-status-action'),selectControl=node('select');
   selectControl.setAttribute('aria-label','Новый статус заказа '+o.number);
   const placeholder=node('option','Выберите статус');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;selectControl.append(placeholder);
   for(const value of available){const option=node('option',value);option.value=value;selectControl.append(option);}
   const button=node('button','Изменить статус','sa-status-save');button.type='button';button.disabled=true;
   selectControl.addEventListener('change',()=>button.disabled=!selectControl.value);
   button.addEventListener('click',()=>{if(card.querySelector('.sa-finance[data-dirty="1"]')){message.textContent='Сначала сохраните изменённую стоимость.';return;}if(!statusAllowed(o,selectControl.value)){message.textContent='Сначала сохраните стоимость заказа и доставки.';return;}changeStatus(o,selectControl.value,button,selectControl);});
   action.append(selectControl,button);card.append(action);
  }
  target.append(card);
 }
}
async function editVariant(v,price,active,button){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 if(!Number.isSafeInteger(price)||price<1||price>100000000){message.textContent='Введите целую цену от 1 до 100 000 000 ₽.';return;}
 if(price===v.price&&active===v.active)return;
 
 const current=generation,session=marker;mutationBusy=true;button.disabled=true;
 try{
  const priceOnly=active===v.active;
  const r=await fetch(priceOnly?'/api/admin/catalog/review/edit':'/api/admin/catalog/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify(priceOnly?{action:'livePrices',items:[{id:v.id,expectedPrice:v.price,price}]}:{id:v.id,expectedPrice:v.price,expectedActive:v.active,price,active}),signal:AbortSignal.timeout(35000)});
  if(current!==generation)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(r.status===409){await boot();message.textContent='Изменение отклонено: данные или сессия изменились либо действует ограничение редактирования.';return;}
  if(!r.ok)throw Error();
  const result=await r.json(),data=priceOnly?result.variants?.[0]:result;
  if(data?.id!==v.id||data.price!==price||typeof data.active!=='boolean'||(!priceOnly&&data.active!==active))throw Error();
  Object.assign(v,data);catalogDrafts.delete(v.id);await select('catalog');message.textContent='Вариант сохранён в серверном каталоге.';
 }catch{if(current===generation)message.textContent='Не удалось подтвердить сохранение. Обновите данные.';}
 finally{mutationBusy=false;button.disabled=false;}
}
async function nextSku(session){
 const r=await fetch('/api/admin/catalog/review?nextSku=1',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
 if(r.status===401||r.status===403){if(session===marker)deny('Доступ закрыт. Войдите заново.',true);throw Error();}
 if(!r.ok)throw Error();
 const data=await r.json();if(typeof data.sku!=='string'||!/^[0-9]{4}$/.test(data.sku))throw Error();return data.sku;
}
let createSuggestion=0;
async function openCreate(existingSku=null){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 createExisting=existingSku!==null;createForm.reset();createStatus.textContent='';
 $('[data-create-dialog] h2').textContent=createExisting?'Добавить размер':'Новый товар';
 createForm.elements.sku.value=existingSku||'';
 createForm.elements.sku.readOnly=createExisting;
 for(const label of all('[data-create-meta]')){
  label.hidden=createExisting;
  const input=label.querySelector('input');input.disabled=createExisting;
 }
 createForm.elements.title.required=!createExisting;
 createDialog.showModal();
 (createExisting?createForm.elements.size:createForm.elements.sku).focus();
 const request=++createSuggestion,session=marker;
 if(!createExisting){
  createStatus.textContent='Подбираем свободный артикул…';
  try{const sku=await nextSku(session);if(request===createSuggestion&&session===marker&&createDialog.open&&!createExisting){if(!createForm.elements.sku.value)createForm.elements.sku.value=sku;createStatus.textContent='';}}
  catch{if(request===createSuggestion&&session===marker&&createDialog.open&&!createExisting)createStatus.textContent='Не удалось предложить артикул. Введите свободный номер вручную.';}
 }
}
$('[data-new-product]').addEventListener('click',()=>openCreate());
all('[data-create-cancel]').forEach(b=>b.addEventListener('click',()=>{if(!mutationBusy)createDialog.close();}));
createDialog.addEventListener('cancel',e=>{if(mutationBusy)e.preventDefault();});
createForm.addEventListener('submit',async e=>{
 e.preventDefault();if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 const value=k=>createForm.elements[k].value.trim();
 const m=value('size').match(/^([0-9]{1,5}(?:[,.][0-9]{1,2})?)\s*[×хx]\s*([0-9]{1,5}(?:[,.][0-9]{1,2})?)(?:\s*см)?$/iu);
 if(!m||Number(m[1].replace(',','.'))<=0||Number(m[2].replace(',','.'))<=0){createStatus.textContent='Укажите размер, например 42 × 50 см.';return;}
 const p={sku:value('sku'),existing:createExisting,title:createExisting?'':value('title'),finish:createExisting?'':value('finish'),size:m[1].replace('.',',')+' × '+m[2].replace('.',',')+' см',price:Number(value('price'))};
 if(!/^[0-9]{4}$/.test(p.sku)||!Number.isSafeInteger(p.price)||p.price<1||p.price>100000000||(!p.existing&&!p.title)){createStatus.textContent='Проверьте артикул, название и цену.';return;}
 const current=generation,session=marker,submit=$('[data-create-submit]');
 mutationBusy=true;submit.disabled=true;createStatus.textContent='Сохраняем черновик…';
 try{
  const r=await fetch('/api/admin/catalog/create',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify(p),signal:AbortSignal.timeout(12000)});
  if(current!==generation)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  const data=await r.json();
  if(r.status!==201){
   const errors={duplicate_variant:'Артикул или этот размер уже существует.',sku_not_found:'Товар не найден. Обновите каталог.',invalid_request:'Проверьте заполненные поля.',intake_open:'Закройте приём заказов перед добавлением.',session_changed:'Сессия изменилась. Обновите панель.'};
   createStatus.textContent=errors[data.error]||'Не удалось подтвердить сохранение. Проверьте каталог перед повтором.';return;
  }
  if(data.sku!==p.sku||data.size!==p.size||data.active!==false||data.storefrontReady!==false||typeof data.id!=='string')throw Error();
  createDialog.close();createForm.reset();
  // A confirmed new record is displayed immediately, with no duplicate id.
  variants=variants.filter(v=>v.id!==data.id);variants.push(data);expandedProducts.add(p.sku);
  resetCatalogFilters(p.sku);await select('catalog');
  message.textContent='Черновик сохранён. Публикация отключена.';
 }catch{if(current===generation)createStatus.textContent='Не удалось подтвердить создание. Обновите список, прежде чем повторять.';}
 finally{mutationBusy=false;submit.disabled=false;}
});
function clearPhotos(){
 photoGeneration++;photoSku=null;photoRecords=[];photoList.replaceChildren();photoForm.reset();photoStatus.textContent='';
 if(photoDialog.open)photoDialog.close();
}
async function loadPhotos(sku,current){
 photoStatus.textContent='Загружаем галерею…';
 try{
  const data=await get('/api/admin/catalog/photos?sku='+encodeURIComponent(sku));
  if(current!==photoGeneration||!photoDialog.open)return;
  if(!Array.isArray(data.photos)||data.photos.length>8||!data.photos.every(p=>p.sku===sku&&/^[0-9a-f-]{36}$/.test(p.id)&&Number.isInteger(p.width)&&Number.isInteger(p.height)))throw Error();
  photoRecords=data.photos;
  renderPhotoRecords();
  photoStatus.textContent=data.photos.length+' из 8 фотографий';
  $('[data-photo-submit]').disabled=data.photos.length>=8;
 }catch(e){if(current===photoGeneration){photoStatus.textContent='Не удалось загрузить галерею. Закройте и откройте её заново.';if(e.status===401||e.status===403)deny('Доступ закрыт. Войдите заново.',true);}}
}
function renderPhotoRecords(){
  photoList.replaceChildren();
  for(const [index,p] of photoRecords.entries()){
   const fig=node('figure',undefined,'sa-photo-item'),im=node('img');im.alt='Фото товара';im.loading='lazy';im.src='/api/admin/catalog/photo?id='+encodeURIComponent(p.id);
   fig.append(im,node('figcaption',p.width+' × '+p.height+' px','sa-note'));
   const main=node('button',index===0?'Главное фото':'Сделать главным','sa-photo-main');main.type='button';main.disabled=index===0;
   main.addEventListener('click',()=>changeGallery([p.id,...photoRecords.filter(x=>x.id!==p.id).map(x=>x.id)]));
   const actions=node('div',undefined,'sa-photo-actions');
   const move=(delta,label,aria)=>{const b=node('button',label);b.type='button';b.setAttribute('aria-label',aria);b.disabled=index+delta<0||index+delta>=photoRecords.length;
    b.addEventListener('click',()=>{const next=photoRecords.map(x=>x.id);[next[index],next[index+delta]]=[next[index+delta],next[index]];changeGallery(next);});return b;};
   const remove=node('button','Удалить','sa-photo-delete');remove.type='button';
   remove.addEventListener('click',()=>{if(window.confirm('Удалить эту фотографию из галереи?'))changeGallery(photoRecords.filter(x=>x.id!==p.id).map(x=>x.id));});
   actions.append(move(-1,'←','Переместить фото раньше'),move(1,'→','Переместить фото позже'),remove);
   fig.append(main,actions);photoList.append(fig);
  }
  if(!photoRecords.length)photoList.append(node('p','Загруженных фотографий пока нет.','sa-note'));
}
async function changeGallery(next){
 if(mutationBusy||!marker||!photoSku||!photoDialog.open||dashboard.hidden)return;
 const current=photoGeneration,session=marker,sku=photoSku,expected=photoRecords.map(x=>x.id);
 mutationBusy=true;photoStatus.textContent='Сохраняем галерею…';
 try{
  const r=await fetch('/api/admin/catalog/photos/manage',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({sku,expected,next}),signal:AbortSignal.timeout(12000)});
  if(current!==photoGeneration)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok){await loadPhotos(sku,current);if(current===photoGeneration)photoStatus.textContent='Не удалось изменить галерею. Проверьте актуальный список.';return;}
  const result=await r.json();
  if(!Array.isArray(result.photos)||result.photos.map(x=>x.id).join(',')!==next.join(','))throw Error();
  await loadPhotos(sku,current);
 }catch{if(current===photoGeneration)photoStatus.textContent='Не удалось подтвердить изменение. Закройте и откройте галерею перед повтором.';}
 finally{mutationBusy=false;}
}
function openPhotos(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearPhotos();photoSku=sku;$('[data-photo-title]').textContent='Артикул '+sku;photoDialog.showModal();$('[data-photo-submit]').disabled=true;loadPhotos(sku,photoGeneration);
}
$('[data-photo-close]').addEventListener('click',()=>{if(!mutationBusy){clearPhotos();if(tab==='catalog')select('catalog');}});
photoDialog.addEventListener('cancel',e=>{e.preventDefault();if(!mutationBusy){clearPhotos();if(tab==='catalog')select('catalog');}});
photoForm.addEventListener('submit',async e=>{
 e.preventDefault();
 if(mutationBusy||!marker||!photoSku||!photoDialog.open||dashboard.hidden)return;
 const file=photoForm.elements.image.files[0],sku=photoSku,current=photoGeneration,session=marker,submit=$('[data-photo-submit]');
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>30*1024*1024){photoStatus.textContent='Выберите JPG, PNG или WebP до 30 МБ.';return;}
 mutationBusy=true;submit.disabled=true;photoStatus.textContent='Подготавливаем изображение…';
 let bitmap;
 try{
  bitmap=await createImageBitmap(file);
  if(bitmap.width*bitmap.height>50000000)throw Error('dimensions');
  const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
  if(scale<1&&!window.confirm('Исходный размер '+bitmap.width+' × '+bitmap.height+' px. Для галереи будет создана копия '+Math.max(1,Math.round(bitmap.width*scale))+' × '+Math.max(1,Math.round(bitmap.height*scale))+' px. Оригинал на вашем компьютере останется без изменений. Продолжить?')){photoStatus.textContent='Загрузка отменена. Оригинал не изменён.';return;}
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error();
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  canvas.width=canvas.height=1;
  if(!blob||blob.size>8*1024*1024){if(current===photoGeneration)photoStatus.textContent='PNG-копия превышает 8 МБ. Выберите изображение меньшего размера.';return;}
  if(current!==photoGeneration||session!==marker)return;
  photoStatus.textContent='Загружаем фотографию…';
  const r=await fetch('/api/admin/catalog/photo/upload?sku='+encodeURIComponent(sku),{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'image/png','X-Session-Marker':session},body:blob,signal:AbortSignal.timeout(30000)});
  if(current!==photoGeneration)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  const data=await r.json();
  if(r.status!==201){photoStatus.textContent=data.error==='photo_quota'?'Лимит галереи или хранилища исчерпан.':data.error==='session_changed'?'Сессия изменилась. Обновите панель.':'Не удалось загрузить фото. Проверьте формат и размер.';return;}
  if(data.sku!==sku||typeof data.id!=='string')throw Error();
  photoForm.reset();await loadPhotos(sku,current);
 }catch{if(current===photoGeneration)photoStatus.textContent='Не удалось подтвердить загрузку. Проверьте галерею перед повтором.';}
 finally{bitmap?.close();mutationBusy=false;if(current===photoGeneration&&photoList.querySelectorAll('figure').length<8)submit.disabled=false;}
});
function clearDetails(){
 detailsGeneration++;detailsSku=null;detailsRevision=null;detailsForm.reset();detailsStatus.textContent='';$('[data-details-submit]').disabled=true;
 if(detailsDialog.open)detailsDialog.close();
}
async function openDetails(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearDetails();detailsSku=sku;const current=detailsGeneration;
 $('[data-details-sku]').textContent='Артикул '+sku;detailsDialog.showModal();detailsStatus.textContent='Загружаем карточку…';
 try{
  const data=await get('/api/admin/catalog/product?sku='+encodeURIComponent(sku));
  if(current!==detailsGeneration||!detailsDialog.open)return;
  if(data.sku!==sku||typeof data.revision!=='string'||!/^[a-f0-9]{64}$/.test(data.revision)||!detailsKeys.every(k=>typeof data.fields?.[k]==='string'))throw Error();
  displaySupported=displayKeys.every(k=>typeof data.fields[k]==='string');
  for(const label of detailsForm.querySelectorAll('[data-display-field]'))label.hidden=!displaySupported;
  for(const k of [...detailsKeys,...displayKeys])detailsForm.elements[k].value=data.fields[k]||'';
  detailsRevision=data.revision;detailsStatus.textContent='';$('[data-details-submit]').disabled=false;
 }catch(e){if(current===detailsGeneration){detailsStatus.textContent='Не удалось загрузить карточку.';if(e.status===401||e.status===403)deny('Доступ закрыт. Войдите заново.',true);}}
}
all('[data-details-close]').forEach(b=>b.addEventListener('click',()=>{if(!mutationBusy)clearDetails();}));
detailsDialog.addEventListener('cancel',e=>{e.preventDefault();if(!mutationBusy)clearDetails();});
detailsForm.addEventListener('submit',async e=>{
 e.preventDefault();if(mutationBusy||!marker||!detailsSku||!detailsRevision||dashboard.hidden||!detailsDialog.open)return;
 const sku=detailsSku,current=detailsGeneration,session=marker,submit=$('[data-details-submit]');
 const fields=Object.fromEntries([...detailsKeys,...(displaySupported?displayKeys:[])].map(k=>[k,detailsForm.elements[k].value.trim()]));
 if(!fields.title){detailsStatus.textContent='Укажите название.';return;}
 
 mutationBusy=true;submit.disabled=true;detailsStatus.textContent='Сохраняем…';
 try{
  const r=await fetch('/api/admin/catalog/product/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({sku,expected:detailsRevision,fields}),signal:AbortSignal.timeout(12000)});
  if(current!==detailsGeneration)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  const data=await r.json();
  if(!r.ok){detailsStatus.textContent=data.error==='details_changed'?'Карточка изменилась. Закройте и откройте редактор заново.':data.error==='publication_open'?'Перед изменением снимите этот товар с публикации и закройте приём заказов.':'Не удалось сохранить. Проверьте поля.';return;}
  if(data.sku!==sku||typeof data.revision!=='string')throw Error();
  clearDetails();catalogDrafts.clear();expandedProducts.add(sku);resetCatalogFilters(sku);
  await select('catalog');message.textContent='Карточка сохранена в серверном каталоге.';
 }catch{if(current===detailsGeneration)detailsStatus.textContent='Не удалось подтвердить сохранение. Проверьте карточку перед повтором.';}
 finally{mutationBusy=false;if(current===detailsGeneration)submit.disabled=false;}
});
function clearPreview(){
 previewGeneration++;previewBody.replaceChildren();previewStatus.textContent='';
 if(previewDialog.open)previewDialog.close();
}
const categoryNames={rf:'Гербы РФ',region:'Гербы субъектов РФ',city:'Гербы городов РФ',department:'Эмблемы ведомств',other:'Категория не выбрана'};
async function renderPreview(data,current,session){
 const {renderProductCard}=await import('./storefront-product.js?v=20261128-leadtime1');
 if(current!==previewGeneration||session!==marker)return;
 const f=data.fields,photos=data.photos.map(p=>({id:'/api/admin/catalog/photo?id='+encodeURIComponent(p.id)}));
 if(!photos.length&&data.legacyImage){
  try{const u=new URL(data.legacyImage,location.href);if(u.origin===location.origin&&/\.(png|jpe?g|webp)$/i.test(u.pathname)&&!u.pathname.startsWith('/api/'))photos.push({id:u.pathname+u.search});}catch{}
 }
 const host=node('div',undefined,'sa-storefront-preview'),root=host.attachShadow({mode:'open'});
 host.hidden=true;previewBody.replaceChildren(host);
 const body=node('body',undefined,'product-paint-page');body.dataset.dynamicPage='product';
 const section=node('section',undefined,'product-final ds-main'),target=node('div',undefined,'container');section.append(target);body.append(section);
 const html=node('html');html.append(body);root.append(html);
 const styles=['styles.css?v=20261128-shared1','shop.css?v=20261128-promo1','mobile.css?v=20261124-header-search3','dynamic-storefront.css?v=20261128-layout2'];
 await Promise.all(styles.map(path=>new Promise((resolve,reject)=>{
  const link=node('link');link.rel='stylesheet';link.href=path;link.onload=resolve;link.onerror=reject;root.insertBefore(link,html);
 })));
 if(current!==previewGeneration||session!==marker)return;
 const makePhoto=(url,alt)=>{const im=node('img');im.alt=alt;im.src=url;im.decoding='async';return im;};
 renderProductCard({...f,sku:data.sku,photos,variants:data.variants},{target,makePhoto,preview:true,zoomRoot:body});
 host.hidden=false;
}
async function openPreview(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearPreview();const current=previewGeneration,session=marker;previewDialog.showModal();previewStatus.textContent='Загружаем сохранённые данные…';
 try{
  const r=await fetch('/api/admin/catalog/preview?sku='+encodeURIComponent(sku),{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
  if(current!==previewGeneration||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok)throw Error();
  const data=await r.json();
  if(current!==previewGeneration||session!==marker)return;
  if(data.sku!==sku||!detailsKeys.every(k=>typeof data.fields?.[k]==='string')||!Array.isArray(data.variants)||!data.variants.length||!data.variants.every(v=>typeof v.size==='string'&&Number.isSafeInteger(v.price)&&v.price>0&&typeof v.active==='boolean'&&typeof v.storefrontReady==='boolean')||!Array.isArray(data.photos)||data.photos.length>8||!data.photos.every(p=>p.sku===sku&&/^[0-9a-f-]{36}$/.test(p.id)))throw Error();
  await renderPreview(data,current,session);if(current===previewGeneration&&session===marker)previewStatus.textContent='';
 }catch{if(current===previewGeneration)previewStatus.textContent='Не удалось открыть предпросмотр. Обновите панель.';}
}
all('[data-preview-close]').forEach(b=>b.addEventListener('click',clearPreview));
previewDialog.addEventListener('cancel',e=>{e.preventDefault();clearPreview();});
function clearReview(){
 reviewGeneration++;reviewBody.replaceChildren();reviewStatus.textContent='';
 if(reviewDialog.open)reviewDialog.close();
 reviewDialog.removeAttribute('data-copy-mode');$('#sa-review-title').textContent='Подготовка к публикации';$('[data-review-intro]').hidden=false;
}
const reviewNames={draft:'Черновик',ready:'Готов к публикации',stale:'Требуется повторная проверка',archived:'В архиве'};
const issueNames={category:'Выберите категорию',description:'Заполните описание',photos:'Загрузите хотя бы одну фотографию',sizes:'Добавьте размер'};
function validIndividual(d,sku){
 return d?.sku===sku&&validReview(d.review,sku)&&['published','intakeEnabled','listed','canPublish','canUnpublish'].every(k=>typeof d[k]==='boolean')&&typeof d.revision==='string'&&/^[a-f0-9]{64}$/.test(d.revision);
}
async function fetchIndividual(sku,session){
 const r=await fetch('/api/admin/catalog/review?individual=1&sku='+encodeURIComponent(sku),{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
 if(r.status===401||r.status===403){if(session===marker)deny('Доступ закрыт. Войдите заново.',true);throw Error();}
 if(!r.ok)throw Error();
 const data=await r.json();if(!validIndividual(data,sku))throw Error();return data;
}
async function changeIndividual(data,button){
 if(mutationBusy||!marker||!reviewDialog.open||dashboard.hidden||tab!=='catalog'||(!data.canPublish&&!data.canUnpublish))return;
 const action=data.listed?'unpublish':'publish';
 if(!window.confirm(action==='publish'?'Опубликовать товар арт. '+data.sku+' с проверенными ценами и размерами?':'Снять товар арт. '+data.sku+' с витрины? Остальные товары останутся опубликованными.'))return;
 const current=reviewGeneration,session=marker;mutationBusy=true;button.disabled=true;reviewStatus.textContent='Обновляем публикацию…';
 try{
  const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({sku:data.sku,action,expected:data.revision}),signal:AbortSignal.timeout(12000)});
  if(current!==reviewGeneration||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok)throw Error();
  const result=await r.json();if(current!==reviewGeneration||session!==marker)return;
  if(!validIndividual(result,data.sku)||result.listed!==(action==='publish'))throw Error();
  catalogDrafts.clear();expandedProducts.add(data.sku);await select('catalog');
  if(current===reviewGeneration&&session===marker){renderReview(result.review,result);reviewStatus.textContent=action==='publish'?'Товар опубликован.':'Товар снят с витрины. Можно редактировать.';}
  else if(session===marker)message.textContent=action==='publish'?'Товар опубликован.':'Товар снят с витрины.';
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить действие. Откройте проверку заново.';}
 finally{mutationBusy=false;}
}
function renderReview(data,individual){
 reviewBody.replaceChildren();
 const archived=data.state==='archived',listed=individual.listed;
 reviewBody.append(node('h3',listed?'Опубликован':archived?'В архиве':'Черновик'));
 if(!listed&&!archived&&data.issues.length){
  const note=node('div',undefined,'sa-review-checklist');note.append(node('strong','Для публикации необходимо'));
  for(const issue of data.issues)note.append(node('p',issue==='photos'?'Добавьте фото в галерею товара. Если старое фото уже есть на сайте, его нужно перенести в галерею.':issueNames[issue]||'Заполните карточку.'));
  reviewBody.append(note);
 }
 const actions=node('div',undefined,'sa-review-actions');
 const button=(name,action,cls,disabled=false)=>{const b=node('button',name,cls);b.type='button';b.disabled=disabled;b.onclick=()=>simpleProductAction(individual,action,b);actions.append(b);return b;};
 if(archived)button('Восстановить товар','simpleRestore','sa-status-save');
 else if(listed){button('Скрыть с сайта','simpleHide','sa-status-save');button('В архив','simpleArchive');}
 else{
  button('Опубликовать',''+(individual.published?'simplePublish':'simpleLaunchPublish'),'sa-status-save',data.issues.length>0||(!individual.published&&individual.intakeEnabled));
  button('В архив','simpleArchive');
  if(!individual.published)reviewBody.append(node('p','При первой публикации потребуется подтверждение запуска серверной витрины. Приём заказов останется закрытым.','sa-note'));
 }
 reviewBody.append(actions);
}
async function simpleProductAction(data,action,button){
 if(mutationBusy||!marker||dashboard.hidden||!reviewDialog.open)return;
 if(action==='simpleLaunchPublish'&&!window.confirm('Включить серверную витрину и опубликовать товар арт. '+data.sku+'? Приём заказов останется закрытым. Продолжайте только после проверки готовности магазина к запуску.'))return;
 if(action==='simpleArchive'&&!window.confirm('Переместить товар в архив? Он будет скрыт с сайта, данные сохранятся.'))return;
 const current=reviewGeneration,session=marker;mutationBusy=true;button.disabled=true;reviewStatus.textContent='Сохраняем…';
 try{
  const response=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action,sku:data.sku,expected:data.revision}),signal:AbortSignal.timeout(35000)});
  if(current!==reviewGeneration||session!==marker)return;
  if(response.status===401||response.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!response.ok){reviewStatus.textContent='Не удалось изменить статус. Обновите карточку и проверьте обязательные данные.';return;}
  const result=await response.json();if(current!==reviewGeneration||session!==marker)return;
  if(!validIndividual(result,data.sku)||result.listed!==['simplePublish','simpleLaunchPublish'].includes(action))throw Error();
  clearReview();expandedProducts.add(data.sku);await select('catalog');message.textContent={simplePublish:'Товар опубликован.',simpleLaunchPublish:'Товар опубликован. Приём заказов закрыт.',simpleHide:'Товар скрыт с сайта.',simpleArchive:'Товар в архиве.',simpleRestore:'Товар восстановлен как черновик.'}[action];
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить результат. Откройте окно заново.';}
 finally{mutationBusy=false;if(current===reviewGeneration)button.disabled=false;}
}
function validReview(d,sku){
 return d?.sku===sku&&Object.hasOwn(reviewNames,d.state)&&['none','prepared','stale'].includes(d.publicationState)&&typeof d.revision==='string'&&/^[a-f0-9]{64}$/.test(d.revision)&&Array.isArray(d.issues)&&Array.isArray(d.selected)&&Array.isArray(d.variants)&&d.variants.every(v=>typeof v.id==='string'&&typeof v.size==='string'&&Number.isSafeInteger(v.price));
}
async function openPublicationSummary(){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker;
 $('[data-review-sku]').textContent='Весь ассортимент';
 reviewDialog.showModal();reviewStatus.textContent='Проверяем очередь публикации…';
 try{
  const r=await fetch('/api/admin/catalog/review?summary=1',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(35000)});
  if(current!==reviewGeneration||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok)throw Error();
  const data=await r.json();
  if(current!==reviewGeneration||session!==marker)return;
  if(!data||!['published','intakeEnabled','eligible'].every(k=>typeof data[k]==='boolean')||
   !['products','queued','ready','selectedVariants','approved'].every(k=>Number.isSafeInteger(data[k])&&data[k]>=0)||
   !Array.isArray(data.entries)||data.entries.length!==data.queued||
   !data.entries.every(e=>typeof e.sku==='string'&&/^[0-9]{4}$/.test(e.sku)&&typeof e.valid==='boolean'&&Number.isSafeInteger(e.selected)&&Array.isArray(e.issues)))throw Error();
  reviewBody.replaceChildren();
  reviewBody.append(node('h3',data.eligible?'Очередь прошла проверку':'Очередь требует подготовки'),
   node('p','Всего товаров: '+data.products+' · В очереди: '+data.queued+' · Проверено: '+data.ready+' · Размеров: '+data.selectedVariants),
   node('p','Публикация: '+(data.published?'открыта':'закрыта')+' · Приём заказов: '+(data.intakeEnabled?'открыт':'закрыт'),'sa-note'),
   node('p','Проверка не размещает товары на сайте. Подтверждение юридических документов, фактических цен и запуска продаж выполняется отдельно.','sa-note'));
  if(!data.entries.length)reviewBody.append(node('p','Очередь пока пуста. Откройте товар, подтвердите готовность и включите его в очередь.','sa-note'));
  const labels={...issueNames,stale:'Требуется повторное подтверждение',selection:'Выбранные размеры изменились',metadata:'Различаются данные вариантов'};
  for(const e of data.entries){
   const row=node('div',undefined,'sa-review-checklist');
   row.append(node('strong','Арт. '+e.sku+' · '+(e.valid?'Готов':'Требует проверки')),node('p','Выбранных размеров: '+e.selected,'sa-note'));
   for(const issue of e.issues)row.append(node('p',labels[issue]||'Проверьте карточку'));
   const button=node('button','Открыть товар','sa-status-save');button.type='button';button.addEventListener('click',()=>{if(!mutationBusy)openReview(e.sku);});row.append(button);reviewBody.append(row);
  }
  reviewStatus.textContent='Проверка завершена. Данные не изменены.';
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось проверить очередь. Повторите проверку.';}
}


async function openReview(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker;$('[data-review-sku]').textContent='Артикул '+sku;reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent='Публикация товара';$('[data-review-intro]').hidden=true;
 reviewDialog.showModal();reviewStatus.textContent='Проверяем карточку…';
 try{
  const data=await fetchIndividual(sku,session);
  if(current!==reviewGeneration||session!==marker)return;
  renderReview(data.review,data);reviewStatus.textContent='';
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось проверить карточку. Обновите панель.';}
}
async function saveReview(data,next,selected){
 if(mutationBusy||!marker||!reviewDialog.open||dashboard.hidden)return;
 const current=reviewGeneration,session=marker;mutationBusy=true;reviewStatus.textContent='Сохраняем состояние…';
 try{
  const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({sku:data.sku,expected:data.revision,state:data.state,next,selected}),signal:AbortSignal.timeout(12000)});
  if(current!==reviewGeneration||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok){reviewStatus.textContent='Изменение отклонено. Закройте и откройте проверку заново.';return;}
  const result=await r.json();if(current!==reviewGeneration||session!==marker)return;
  if(!validReview(result,data.sku))throw Error();
  if(next==='prepare'){if(result.state!=='ready'||result.publicationState!=='prepared')throw Error();}
  else if(next==='cancel'){if(result.publicationState!=='none')throw Error();}
  else if(result.state!==next||result.publicationState!=='none')throw Error();
  if(next==='archived'){catalogDrafts.clear();expandedProducts.add(data.sku);resetCatalogFilters(data.sku);}await select('catalog');
  if(current===reviewGeneration){const individual=await fetchIndividual(data.sku,session);if(current!==reviewGeneration||session!==marker)return;renderReview(individual.review,individual);reviewStatus.textContent=next==='prepare'?'Товар в очереди.':next==='cancel'?'Товар убран из очереди.':'Состояние сохранено.';}
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить изменение. Откройте проверку заново.';}
 finally{mutationBusy=false;}
}
all('[data-review-close]').forEach(b=>b.addEventListener('click',()=>{if(!mutationBusy)clearReview();}));
reviewDialog.addEventListener('cancel',e=>{e.preventDefault();if(!mutationBusy)clearReview();});
async function openCopy(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker;
 $('[data-review-sku]').textContent='Исходный артикул '+sku;
 reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent='Дублировать товар';$('[data-review-intro]').hidden=true;
 reviewDialog.showModal();reviewStatus.textContent='Подбираем свободный артикул…';
 try{
  const [source,suggested]=await Promise.all([fetchIndividual(sku,session),nextSku(session)]);
  if(current!==reviewGeneration||session!==marker)return;
  if(source.intakeEnabled){reviewStatus.textContent='Копирование пока доступно только при закрытом приёме заказов.';return;}
  reviewStatus.textContent='';
  const note=node('p','Описание, характеристики, размеры и цены будут скопированы в новый черновик. Исходный товар не изменится. Проверьте данные перед публикацией.','sa-note');
  const form=node('form',undefined,'sa-copy-form'),label=node('label',undefined,'sa-copy-sku'),input=node('input');input.type='text';input.inputMode='numeric';input.pattern='[0-9]{4}';input.maxLength=4;input.required=true;input.value=suggested;input.id='sa-copy-target';input.autocomplete='off';label.htmlFor=input.id;label.append(node('span','Новый артикул'),input,node('small','Предложен свободный номер. Можно изменить вручную.','sa-note'));
  const photoLabel=node('label',undefined,'sa-copy-photos'),photos=node('input');photos.type='checkbox';photos.id='sa-copy-photos';photos.checked=true;photoLabel.htmlFor=photos.id;photoLabel.append(photos,node('span','Скопировать загруженные фотографии'));
  const hint=node('p','Копируются только фотографии из базы данных. Старые изображения сайта не переносятся.','sa-note');
  const actions=node('div',undefined,'sa-review-actions'),button=node('button','Создать копию','sa-status-save');button.type='submit';actions.append(button);form.append(label,photoLabel,hint,actions);reviewBody.append(note,form);
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(mutationBusy||current!==reviewGeneration||session!==marker||!form.reportValidity())return;
   const target=input.value.trim();if(target===sku){reviewStatus.textContent='Укажите другой артикул.';return;}
   if(!window.confirm('Создать новый черновик арт. '+target+'?'))return;
   mutationBusy=true;button.disabled=true;input.disabled=photos.disabled=true;reviewStatus.textContent='Копируем товар…';
   try{
    const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'copy',sku,target,expected:source.review.revision,photos:photos.checked}),signal:AbortSignal.timeout(35000)});
    if(current!==reviewGeneration||session!==marker)return;
    if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
    if(!r.ok){reviewStatus.textContent=r.status===409?'Копирование отклонено: артикул занят, карточка изменилась или достигнут лимит. Закройте окно и повторите проверку.':'Не удалось создать копию.';return;}
    const data=await r.json();if(current!==reviewGeneration||session!==marker)return;
    if(data.sku!==target||data.source!==sku||data.state!=='draft')throw Error();
    clearReview();catalogDrafts.clear();expandedProducts.add(target);resetCatalogFilters(target);await select('catalog');
    for(let page=0;page<20&&session===marker&&tab==='catalog'&&catalogCursor&&!variants.some(v=>v.sku===target);page++){const cursor=catalogCursor;await load(true);if(catalogCursor===cursor)break;}
    if(session===marker&&tab==='catalog')message.textContent='Создан черновик арт. '+target+'. Проверьте данные и фотографии перед публикацией.';
   }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить результат. Проверьте наличие нового артикула перед повтором.';}
   finally{mutationBusy=false;button.disabled=false;input.disabled=photos.disabled=false;}
  });
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подготовить копирование. Обновите панель.';}
}
async function openSizeOrder(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker;
 reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent='Порядок размеров';$('[data-review-intro]').hidden=true;$('[data-review-sku]').textContent='Артикул '+sku;
 reviewDialog.showModal();reviewStatus.textContent='Загружаем размеры…';
 try{
  const r=await fetch('/api/admin/catalog/review?sizeOrder=1&sku='+encodeURIComponent(sku),{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
  if(current!==reviewGeneration||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok)throw Error();const data=await r.json();if(current!==reviewGeneration||session!==marker)return;
  if(data.sku!==sku||!Array.isArray(data.order)||!Array.isArray(data.variants)||data.order.length!==data.variants.length||!data.order.length||data.order.length>100||new Set(data.order).size!==data.order.length||!data.variants.every((v,i)=>v.id===data.order[i]&&/^[a-f0-9-]{36}$/.test(v.id)&&typeof v.size==='string'&&Number.isSafeInteger(v.price))||typeof data.custom!=='boolean')throw Error();
  let rows=[...data.variants],reset=false;
  const note=node('p','Перемещайте размеры стрелками. Первый размер будет выбран по умолчанию на витрине, если он опубликован. Цены и доступность не изменятся.','sa-note');
  const list=node('div',undefined,'sa-size-order-list'),hint=node('p',undefined,'sa-note'),actions=node('div',undefined,'sa-review-actions'),natural=node('button','От меньшего к большему'),save=node('button','Сохранить порядок','sa-status-save');
  natural.type=save.type='button';actions.append(natural,save);reviewBody.append(note,list,hint,actions);reviewStatus.textContent='';
  const compare=(a,b)=>a.size.localeCompare(b.size,'ru',{numeric:true});
  function render(){
   list.replaceChildren();
   const moved=rows.some((v,i)=>v.id!==data.order[i]);
   for(const [i,v] of rows.entries()){
    const row=node('div',undefined,'sa-size-order-row'),name=node('div'),buttons=node('div',undefined,'sa-size-order-buttons'),up=node('button','↑'),down=node('button','↓');
    name.append(node('strong',v.size),node('small',money(v.price),'sa-note'));up.type=down.type='button';up.disabled=mutationBusy||i===0;down.disabled=mutationBusy||i===rows.length-1;
    up.setAttribute('aria-label','Переместить выше: '+v.size);down.setAttribute('aria-label','Переместить ниже: '+v.size);
    for(const [b,delta] of [[up,-1],[down,1]])b.onclick=()=>{if(mutationBusy)return;const j=i+delta;if(j<0||j>=rows.length)return;[rows[i],rows[j]]=[rows[j],rows[i]];reset=false;render();list.children[j]?.querySelector(delta<0?'button:first-child':'button:last-child')?.focus();};
    buttons.append(up,down);row.append(node('span',String(i+1),'sa-size-order-number'),name,buttons);list.append(row);
   }
   hint.textContent=reset?'Будет восстановлен автоматический порядок.':moved?'Порядок изменён. Сохраните изменения.':data.custom?'Используется ручной порядок.':'Используется автоматический порядок.';
   natural.disabled=mutationBusy;save.disabled=mutationBusy||(!moved&&!(reset&&data.custom));
  }
  natural.onclick=()=>{if(mutationBusy)return;rows=[...data.variants].sort(compare);reset=true;render();};
  save.onclick=async()=>{
   if(mutationBusy||save.disabled||current!==reviewGeneration||session!==marker)return;
   mutationBusy=true;render();reviewStatus.textContent='Сохраняем порядок…';
   try{
    const response=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'sizeOrder',sku,expected:data.order,order:rows.map(v=>v.id),reset}),signal:AbortSignal.timeout(12000)});
    if(current!==reviewGeneration||session!==marker)return;
    if(response.status===401||response.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
    if(!response.ok){reviewStatus.textContent=response.status===409?'Список размеров изменился. Откройте окно заново.':'Не удалось сохранить порядок.';return;}
    const result=await response.json();if(current!==reviewGeneration||session!==marker)return;
    if(result.sku!==sku||!Array.isArray(result.order)||result.order.length!==rows.length||new Set(result.order).size!==rows.length||!result.order.every(id=>data.order.includes(id)))throw Error();
    expandedProducts.add(sku);clearReview();await select('catalog');message.textContent='Порядок размеров сохранён.';
   }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить сохранение. Откройте окно заново.';}
   finally{mutationBusy=false;if(current===reviewGeneration)render();}
  };
  render();
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось загрузить порядок размеров.';}
}
async function openPlacement(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker;
 reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent='Положение в каталоге';$('[data-review-intro]').hidden=true;$('[data-review-sku]').textContent='Артикул '+sku;
 reviewDialog.showModal();reviewStatus.textContent='Загружаем настройки…';
 try{
  const r=await fetch('/api/admin/catalog/review?placement=1&sku='+encodeURIComponent(sku),{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
  if(current!==reviewGeneration||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(!r.ok)throw Error();const data=await r.json();if(current!==reviewGeneration||session!==marker)return;
  if(data.sku!==sku||!Number.isInteger(data.position)||data.position<1||data.position>999999||typeof data.featured!=='boolean')throw Error();
  reviewStatus.textContent='';
  const form=node('form',undefined,'sa-placement-form'),label=node('label',undefined,'sa-copy-sku'),input=node('input');input.type='number';input.min='1';input.max='999999';input.step='1';input.required=true;input.value=String(data.position);
  label.append(node('span','Приоритет сортировки'),input,node('small','Меньшее число — выше в каталоге. При совпадении чисел порядок определяется артикулом.','sa-note'));
  const featured=node('label',undefined,'sa-promo-select-all'),check=node('input');check.type='checkbox';check.checked=data.featured;featured.append(check,node('span','Показывать в разделе «Популярные» на главной'));
  const description=node('p','Настройки не публикуют черновик. На главной и в каталоге показываются только опубликованные товары.','sa-note');
  const actions=node('div',undefined,'sa-review-actions'),cancel=node('button','Отмена'),save=node('button','Сохранить положение','sa-status-save');cancel.type='button';save.type='submit';cancel.onclick=()=>{if(!mutationBusy)clearReview();};actions.append(cancel,save);form.append(label,featured,description,actions);reviewBody.append(form);
  function refresh(){save.disabled=mutationBusy||!input.checkValidity()||input.value===''||(Number(input.value)===data.position&&check.checked===data.featured);}
  input.addEventListener('input',refresh);check.addEventListener('change',refresh);refresh();
  form.addEventListener('submit',async e=>{
   e.preventDefault();refresh();if(save.disabled||current!==reviewGeneration||session!==marker)return;
   const position=Number(input.value),featured=check.checked;mutationBusy=true;input.disabled=check.disabled=cancel.disabled=save.disabled=true;reviewStatus.textContent='Сохраняем…';
   try{
    const response=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'placement',sku,expectedPosition:data.position,expectedFeatured:data.featured,position,featured}),signal:AbortSignal.timeout(12000)});
    if(current!==reviewGeneration||session!==marker)return;
    if(response.status===401||response.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
    if(!response.ok){reviewStatus.textContent=response.status===409?'Настройки изменились. Откройте окно заново.':'Не удалось сохранить положение.';return;}
    const result=await response.json();if(current!==reviewGeneration||session!==marker)return;
    if(result.sku!==sku||result.position!==position||result.featured!==featured)throw Error();
    for(const v of variants)if(v.sku===sku){v.position=position;v.featured=featured;}
    expandedProducts.add(sku);clearReview();await select('catalog');message.textContent='Положение товара сохранено.';
   }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить результат. Откройте окно заново.';}
   finally{mutationBusy=false;input.disabled=check.disabled=cancel.disabled=false;if(current===reviewGeneration)refresh();}
  });
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось загрузить настройки положения.';}
}
async function openRemoveSize(item){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker,sku=item.sku;
 reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent='Удалить размер';$('[data-review-intro]').hidden=true;$('[data-review-sku]').textContent='Артикул '+sku;
 reviewDialog.showModal();reviewStatus.textContent='Проверяем размер…';
 try{
  const source=await fetchIndividual(sku,session);if(current!==reviewGeneration||session!==marker)return;
  const v=source.review.variants.find(x=>x.id===item.id);
  if(!v){reviewStatus.textContent='Размер уже отсутствует. Обновите каталог.';return;}
  if(source.listed||source.intakeEnabled||source.review.state==='archived'){reviewStatus.textContent='Удаление доступно для черновика при закрытом приёме заказов. Снимите товар с публикации или верните его из архива.';return;}
  if(source.review.variants.length<=1){reviewStatus.textContent='Нельзя удалить последний размер товара. Добавьте другой размер или отправьте товар в архив.';return;}
  reviewStatus.textContent='';
  const summary=node('div',undefined,'sa-remove-summary');summary.append(node('strong',item.title),node('p',v.size),node('strong',money(v.price)));
  if(v.oldPrice)summary.append(node('s',money(v.oldPrice),'sa-old-price'));
  const note=node('p','Размер исчезнет из каталога. История заказов и изменений сохранится. Остальные размеры не изменятся.','sa-note');
  const actions=node('div',undefined,'sa-review-actions'),cancel=node('button','Отмена'),remove=node('button','Удалить размер','sa-remove-confirm');cancel.type=remove.type='button';cancel.onclick=()=>{if(!mutationBusy)clearReview();};actions.append(cancel,remove);reviewBody.append(summary,note,actions);
  remove.onclick=async()=>{
   if(mutationBusy||current!==reviewGeneration||session!==marker)return;
   mutationBusy=true;remove.disabled=cancel.disabled=true;reviewStatus.textContent='Удаляем размер…';
   try{
    const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'removeSize',sku,id:v.id,expected:source.review.revision}),signal:AbortSignal.timeout(35000)});
    if(current!==reviewGeneration||session!==marker)return;
    if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
    if(!r.ok){reviewStatus.textContent=r.status===409?'Размер не удалён: данные изменились или действует ограничение публикации. Обновите каталог.':'Не удалось удалить размер.';return;}
    const data=await r.json();if(current!==reviewGeneration||session!==marker)return;
    if(data.removed!==v.id||data.sku!==sku||!validReview(data.review,sku)||data.review.state!=='draft'||data.review.variants.some(x=>x.id===v.id))throw Error();
    variants=variants.filter(x=>x.id!==v.id);catalogDrafts.delete(v.id);expandedProducts.add(sku);clearReview();await select('catalog');message.textContent='Размер '+v.size+' удалён. История заказов сохранена.';
   }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить результат. Обновите каталог перед повтором.';}
   finally{mutationBusy=false;remove.disabled=cancel.disabled=false;}
  };
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось проверить размер. Обновите панель.';}
}
async function openPromotion(sku){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 clearReview();const current=reviewGeneration,session=marker;
 reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent='Акция и скидка';$('[data-review-intro]').hidden=true;$('[data-review-sku]').textContent='Артикул '+sku;
 reviewDialog.showModal();reviewStatus.textContent='Загружаем цены всех размеров…';
 try{
  const source=await fetchIndividual(sku,session);if(current!==reviewGeneration||session!==marker)return;
  if((source.intakeEnabled&&!source.listed)||source.review.state==='archived'){reviewStatus.textContent='Изменение акции черновика доступно при закрытом приёме заказов. Архивный товар сначала восстановите.';return;}
  const rows=source.review.variants;
  if(!rows.length||!rows.every(v=>Number.isSafeInteger(v.price)&&v.price>=1&&(!Object.hasOwn(v,'oldPrice')||Number.isSafeInteger(v.oldPrice)&&v.oldPrice>v.price)))throw Error();
  reviewStatus.textContent='';
  const form=node('form',undefined,'sa-bulk-form'),note=node('p','Выберите размеры для акции. Скидка рассчитывается от обычной цены; цены и скидки остальных размеров не изменятся.','sa-note');
  const label=node('label',undefined,'sa-copy-sku'),amount=node('input');amount.type='number';amount.min='0';amount.max='90';amount.step='1';amount.required=true;amount.value='0';label.append(node('span','Скидка, %'),amount,node('small','От 1 до 90%. Значение 0 снимает акцию.','sa-note'));
  const wrap=node('div',undefined,'sa-variant-wrap'),table=node('table',undefined,'sa-bulk-table'),head=node('thead'),tr=node('tr'),body=node('tbody');
  const allCheck=node('input');allCheck.type='checkbox';allCheck.setAttribute('aria-label','Выбрать все размеры');const selectTh=node('th');selectTh.append(allCheck);tr.append(selectTh);for(const title of ['Размер','Обычная цена','Новая цена'])tr.append(node('th',title));head.append(tr);table.append(head,body);wrap.append(table);
  const fields=rows.map(v=>{const line=node('tr'),next=node('td'),check=node('input'),cell=node('td'),size=node('td',v.size);check.type='checkbox';check.setAttribute('aria-label','Выбрать размер '+v.size);cell.append(check);if(v.oldPrice)size.append(node('small','Сейчас: '+money(v.price),'sa-promo-current'));line.append(cell,size,node('td',money(v.oldPrice??v.price)),next);body.append(line);return{v,next,check};});
  const hint=node('p',undefined,'sa-note'),actions=node('div',undefined,'sa-review-actions'),remove=node('button','Снять акцию'),save=node('button','Сохранить акцию','sa-status-save');remove.type='button';save.type='submit';actions.append(remove,save);const selectAll=node('label',undefined,'sa-promo-select-all'),toggle=node('input');toggle.type='checkbox';selectAll.append(toggle,node('span','Выбрать все размеры'));form.append(note,label,selectAll,wrap,hint,actions);reviewBody.append(form);
  function refresh(){
   const p=Number(amount.value);let valid=amount.value!==''&&Number.isInteger(p)&&p>=0&&p<=90;const count=fields.filter(f=>f.check.checked).length;
   for(const {v,next,check} of fields){const base=v.oldPrice??v.price,n=check.checked?Math.round(base*(100-p)/100):v.price,ok=Number.isSafeInteger(n)&&n>=1&&(!check.checked||p===0||n<base);next.textContent=ok?money(n):'Некорректно';next.classList.toggle('sa-bulk-changed',ok&&check.checked&&n!==v.price);if(check.checked)valid=valid&&ok;}
   toggle.checked=allCheck.checked=count===fields.length;toggle.indeterminate=allCheck.indeterminate=count>0&&count<fields.length;
   hint.textContent=!count?'Выберите размеры для изменения.':!valid?'Проверьте процент и минимальную цену.':'Выбрано: '+count+' из '+fields.length+'. '+(p===0?'Будут восстановлены обычные цены выбранных размеров.':'Скидка от обычной цены, без накопления скидок.');
   save.textContent=p===0?'Снять акцию':'Сохранить акцию';save.disabled=!valid||!count||count>100||mutationBusy;
  }
  for(const f of fields)f.check.addEventListener('change',refresh);for(const el of [allCheck,toggle])el.addEventListener('change',()=>{for(const f of fields)f.check.checked=el.checked;refresh();});amount.addEventListener('input',refresh);remove.addEventListener('click',()=>{amount.value='0';refresh();});remove.hidden=!rows.some(v=>v.oldPrice);refresh();
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(mutationBusy||current!==reviewGeneration||session!==marker)return;refresh();if(save.disabled)return;
   const percent=Number(amount.value),selected=fields.filter(f=>f.check.checked).map(f=>f.v.id);if(!window.confirm(percent===0?'Снять акцию у выбранных размеров ('+selected.length+')?':'Применить скидку '+percent+'% к выбранным размерам ('+selected.length+') артикула '+sku+'?'))return;
   mutationBusy=true;amount.disabled=remove.disabled=save.disabled=true;for(const el of [allCheck,toggle,...fields.map(f=>f.check)])el.disabled=true;reviewStatus.textContent='Сохраняем…';
   try{
    const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'livePromotion',sku,expected:source.review.revision,percent,selected}),signal:AbortSignal.timeout(35000)});
    if(current!==reviewGeneration||session!==marker)return;
    if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
    if(!r.ok){reviewStatus.textContent=r.status===409?'Акция не сохранена: данные изменились или товар недоступен для редактирования. Обновите каталог.':'Не удалось сохранить акцию.';return;}
    const result=await r.json();if(current!==reviewGeneration||session!==marker)return;if(!validReview(result,sku))throw Error();
    for(const item of result.variants){const v=variants.find(x=>x.id===item.id);if(v){delete v.oldPrice;Object.assign(v,item);if(selected.includes(item.id))catalogDrafts.delete(v.id);}}
    clearReview();await select('catalog');message.textContent=percent===0?'Акция снята. Обычные цены восстановлены.':(source.listed?'Акция сохранена. Товар остаётся опубликованным.':'Акция сохранена.');
   }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить результат. Обновите каталог перед повтором.';}
   finally{mutationBusy=false;amount.disabled=remove.disabled=false;for(const el of [allCheck,toggle,...fields.map(f=>f.check)])el.disabled=false;if(current===reviewGeneration)refresh();}
  });
 }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось загрузить цены. Обновите панель.';}
}
function openBulkPrices(sku=null,manual=false){
 if(mutationBusy||!marker||dashboard.hidden||tab!=='catalog')return;
 const q=$('[data-catalog-search]').value.trim().toLowerCase();
 const rows=variants.filter(v=>!v.oldPrice&&(manual?catalogDrafts.has(v.id)&&catalogDrafts.get(v.id).price!==String(v.price):sku?v.sku===sku:true));
 if(!rows.length){message.textContent=manual?'Нет изменённых цен.':'Нет загруженных вариантов для изменения.';return;}
 clearReview();const current=reviewGeneration,session=marker;
 reviewDialog.setAttribute('data-copy-mode','');$('#sa-review-title').textContent=manual?'Сохранить изменённые цены':'Массовое изменение цен';$('[data-review-intro]').hidden=true;
 $('[data-review-sku]').textContent=sku?'Артикул '+sku:'Загруженные варианты';
 reviewDialog.showModal();
 const form=node('form',undefined,'sa-bulk-form'),note=node('p',manual?'Сохраняются только цены. Изменения доступности не затрагиваются.':'Выберите варианты, способ изменения и проверьте новые цены. Расчёт выполняется от сохранённых цен. Размеры с акцией исключены. Опубликованные товары остаются на витрине.','sa-note');
 const scope=node('p','Вариантов в списке: '+rows.length+(catalogCursor?' · Каталог загружен частично.':'')+' · До 50 изменений за одну операцию.','sa-note');
 const controls=node('div',undefined,'sa-bulk-controls'),type=node('select'),amount=node('input');type.setAttribute('aria-label','Способ изменения');for(const [value,label] of [['percent','Изменить на %'],['rub','Изменить на ₽'],['manual','Введённые цены']]){const opt=node('option',label);opt.value=value;type.append(opt);}
 type.value=manual?'manual':'percent';type.disabled=manual;amount.type='number';amount.step='any';amount.value='10';amount.setAttribute('aria-label','Величина изменения');amount.placeholder='Например, -10';controls.append(type,amount);
 const wrap=node('div',undefined,'sa-variant-wrap'),table=node('table',undefined,'sa-bulk-table'),head=node('thead'),tr=node('tr'),body=node('tbody');
 const allCheck=node('input');allCheck.type='checkbox';allCheck.checked=true;allCheck.setAttribute('aria-label','Выбрать все варианты');const th=node('th');th.append(allCheck);tr.append(th);for(const title of ['Товар / размер','Было','Будет'])tr.append(node('th',title));head.append(tr);table.append(head,body);wrap.append(table);
 const fields=rows.map(v=>{const line=node('tr'),check=node('input'),cell=node('td'),next=node('td'),label=node('td');check.type='checkbox';check.checked=true;check.setAttribute('aria-label','Выбрать '+v.sku+' '+v.size);cell.append(check);label.append(node('strong','Арт. '+v.sku+' · '+v.size),node('p',v.title,'sa-note'));line.append(cell,label,node('td',money(v.price)),next);body.append(line);return{v,check,next};});
 const status=node('p',undefined,'sa-note'),actions=node('div',undefined,'sa-review-actions'),save=node('button','Сохранить цены','sa-status-save');save.type='submit';actions.append(save);form.append(note,scope,controls,wrap,status,actions);reviewBody.append(form);
 let items=[];
 function refresh(){
  amount.hidden=type.value==='manual';items=[];let bad=0,selected=0;
  const n=Number(amount.value);
  for(const f of fields){
   const {v,check,next}=f;let p=type.value==='manual'?Number(catalogDrafts.get(v.id)?.price??v.price):type.value==='percent'?Math.round(v.price*(1+n/100)):Math.round(v.price+n);
   const valid=(type.value==='manual'||amount.value.trim()!=='')&&Number.isSafeInteger(p)&&p>=1&&p<=100000000;
   next.textContent=valid?money(p):'Некорректно';next.classList.toggle('sa-bulk-changed',valid&&p!==v.price&&check.checked);
   if(check.checked){selected++;if(!valid)bad++;else if(p!==v.price)items.push({id:v.id,expectedPrice:v.price,price:p});}
  }
  allCheck.checked=selected===fields.length;allCheck.indeterminate=selected>0&&selected<fields.length;
  status.textContent=bad?'Проверьте новые цены: '+bad+' некорректных.':items.length>50?'Выберите не более 50 изменяемых вариантов.':'Изменится цен: '+items.length+'.';
  save.disabled=bad>0||items.length===0||items.length>50||mutationBusy;
 }
 type.addEventListener('change',refresh);amount.addEventListener('input',refresh);for(const f of fields)f.check.addEventListener('change',refresh);
 allCheck.addEventListener('change',()=>{for(const f of fields)f.check.checked=allCheck.checked;refresh();});refresh();
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(mutationBusy||current!==reviewGeneration||session!==marker)return;
  refresh();if(save.disabled)return;
  const submitted=items.map(x=>({...x}));if(!window.confirm('Сохранить изменения '+submitted.length+' цен?'))return;
  mutationBusy=true;save.disabled=true;reviewStatus.textContent='Сохраняем цены…';
  const controlsToDisable=[type,amount,allCheck,...fields.map(f=>f.check)];for(const el of controlsToDisable)el.disabled=true;
  try{
   const r=await fetch('/api/admin/catalog/review/edit',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({action:'livePrices',items:submitted}),signal:AbortSignal.timeout(35000)});
   if(current!==reviewGeneration||session!==marker)return;
   if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
   if(!r.ok){reviewStatus.textContent=r.status===409?'Ни одна цена не сохранена: данные изменились, действует акция или выбран недоступный черновик. Обновите каталог.':'Не удалось сохранить цены.';return;}
   const data=await r.json();if(current!==reviewGeneration||session!==marker)return;
   const expected=new Map(submitted.map(x=>[x.id,x.price]));if(!Array.isArray(data.variants)||data.variants.length!==expected.size||new Set(data.variants.map(x=>x.id)).size!==expected.size||!data.variants.every(x=>expected.get(x.id)===x.price&&typeof x.active==='boolean'))throw Error();
   for(const update of data.variants){const v=variants.find(x=>x.id===update.id);if(v){const draft=catalogDrafts.get(v.id);Object.assign(v,update);if(draft&&draft.active!==v.active)catalogDrafts.set(v.id,{price:String(v.price),active:draft.active});else catalogDrafts.delete(v.id);}}
   clearReview();await select('catalog');message.textContent='Сохранено цен: '+submitted.length+'.';
  }catch{if(current===reviewGeneration)reviewStatus.textContent='Не удалось подтвердить результат. Обновите каталог перед повтором.';}
  finally{mutationBusy=false;for(const el of controlsToDisable)el.disabled=false;type.disabled=manual;if(current===reviewGeneration)refresh();}
 });
}
$('[data-bulk-prices]').addEventListener('click',()=>openBulkPrices());
$('[data-save-prices]').addEventListener('click',()=>openBulkPrices(null,true));
function currentFilters(){
 return {q:$('[data-catalog-search]').value.trim(),category:$('[data-filter-category]').value,status:$('[data-filter-status]').value,sale:$('[data-filter-sale]').value,sort:$('[data-filter-sort]').value,featured:$('[data-filter-featured]').checked,noPhotos:$('[data-filter-photos]').checked};
}
function resetCatalogFilters(q=''){
 $('[data-catalog-search]').value=q;
 for(const k of ['category','status','sale'])$('[data-filter-'+k+']').value='';
 $('[data-filter-sort]').value='position';$('[data-filter-featured]').checked=false;$('[data-filter-photos]').checked=false;
}
function renderCatalog(){
 const q=$('[data-catalog-search]').value.trim().toLowerCase();
 const list=variants;
 const groups=new Map();
 for(const v of list){if(!groups.has(v.sku))groups.set(v.sku,[]);groups.get(v.sku).push(v);}
 const target=$('[data-catalog]');target.replaceChildren();
 const summary=$('[data-catalog-summary]');
 summary.textContent='Найдено товаров: '+catalogTotal+' · Показано: '+groups.size+' · Размеров: '+list.length+(catalogCursor!==null?' · Загрузите ещё для просмотра остальных':'');
 for(const [sku,rows] of groups){
  rows.sort((a,b)=>(a.sizePosition??99999)-(b.sizePosition??99999)||parseFloat(a.size.replace(',','.'))-parseFloat(b.size.replace(',','.'))||a.size.localeCompare(b.size,'ru',{numeric:true}));
  const v=rows[0],card=node('details',undefined,'sa-catalog-card');
  card.open=expandedProducts.has(sku)||!!q;
  card.addEventListener('toggle',()=>{if(!q){if(card.open)expandedProducts.add(sku);else expandedProducts.delete(sku);}});
  const head=node('summary',undefined,'sa-catalog-head'),photo=node('div',undefined,'sa-catalog-photo');
  photo.append(node('span','Нет фото','sa-note'));
  try{
   const u=new URL(v.image,location.href);
   if(v.photoId){const im=node('img');im.src='/api/admin/catalog/photo?id='+encodeURIComponent(v.photoId);im.alt='';im.loading='lazy';im.addEventListener('load',()=>photo.replaceChildren(im),{once:true});im.addEventListener('error',()=>im.remove(),{once:true});photo.append(im);}
   else
   if(v.image&&u.origin===location.origin&&/\.(png|jpe?g|webp)$/i.test(u.pathname)){
    const im=node('img');im.src=u.pathname+u.search;im.alt='';im.loading='lazy';im.addEventListener('load',()=>photo.replaceChildren(im),{once:true});im.addEventListener('error',()=>im.remove(),{once:true});photo.append(im);
   }
  }catch{}
  const title=node('div',undefined,'sa-catalog-title');title.append(node('strong',v.title),node('p',v.finish,'sa-note'),node('p','Арт. '+sku+' · Приоритет '+(v.position??Number(sku)*10),'sa-sku'));const marks=node('div',undefined,'sa-catalog-marks');marks.append(node('span',v.status==='published'?'Опубликован':v.status==='archived'?'В архиве':'Черновик','sa-product-state sa-state-'+v.status));if(v.featured===true)marks.append(node('span','Для главной','sa-featured-marker'));if(rows.some(x=>x.oldPrice))marks.append(node('span','Акция','sa-product-sale'));if(v.photoCount===0&&!v.image)marks.append(node('span','Нет фото','sa-product-no-photo'));title.append(marks);
  const meta=node('div',undefined,'sa-catalog-meta');meta.append(node('strong','от '+money(Math.min(...rows.map(x=>x.price)))),node('p',rows.length+' разм.','sa-note'));
  head.append(photo,title,meta);card.append(head);
  const tableWrap=node('div',undefined,'sa-variant-wrap'),table=node('table'),thead=node('thead'),headers=node('tr');
  for(const h of ['Размер','Цена, ₽','Закупка, ₽','Прибыль / маржа','Доступность','Действие'])headers.append(node('th',h));
  table.classList.add('sa-economics-table');
  thead.append(headers);const tbody=node('tbody');table.append(thead,tbody);tableWrap.append(table);
  for(const item of rows){
   const tr=node('tr'),priceCell=node('td'),price=node('input'),draft=catalogDrafts.get(item.id);
   price.type='number';price.min='1';price.max='100000000';price.step='1';price.value=draft?.price??String(item.price);price.className='sa-price-input';price.setAttribute('aria-label','Цена '+item.sku+' '+item.size);priceCell.append(price);if(item.oldPrice){price.readOnly=true;priceCell.append(node('s',money(item.oldPrice),'sa-old-price'));priceCell.append(node('small','Акция','sa-note'));}
   const costCell=node('td',undefined,'sa-cost-cell'),cost=node('input'),costSave=node('button','Сохранить закупку','sa-cost-save'),profitCell=node('td',undefined,'sa-economics-cell');
   const profit=node('strong','—'),margin=node('small','—'),tax=node('small','Налог 7%: —');
   profitCell.append(profit,margin,tax);
   cost.type='number';cost.min='1';cost.max='100000000';cost.step='1';cost.className='sa-price-input';cost.value=validCost(item.cost)?String(item.cost):'';cost.placeholder='Не указана';cost.setAttribute('aria-label','Закупочная цена '+item.sku+' '+item.size);
   costSave.type='button';costCell.append(cost,costSave);
   const supported=Object.hasOwn(item,'cost');cost.disabled=!supported;
   if(!supported)costCell.append(node('small','Ожидается обновление API','sa-note'));
   function refreshEconomics(){
    const c=cost.value===''?NaN:Number(cost.value),p=price.value===''?NaN:Number(price.value);
    const values=economics(p,c);
    costSave.disabled=!supported||!validCost(c)||c===item.cost;
    profit.textContent=values?decimalMoney(values.profit):'—';
    margin.textContent=values?'Маржа '+percent(values.margin):'Закупка и цена обязательны';
    tax.textContent=values?'Налог 7%: '+decimalMoney(values.tax):'Налог 7%: —';
    profitCell.classList.toggle('sa-economics-negative',!!values&&values.profit<0);
    profitCell.classList.toggle('sa-economics-positive',!!values&&values.profit>=0);
   }
   price.addEventListener('input',refreshEconomics);cost.addEventListener('input',refreshEconomics);
   costSave.addEventListener('click',()=>editPurchaseCost(item,Number(cost.value),costSave));refreshEconomics();
   const activeCell=node('td'),label=node('label',undefined,'sa-active-toggle'),active=node('input');active.type='checkbox';active.checked=draft?.active??item.active;active.disabled=item.storefrontReady!==true||item.status==='published';if(item.status==='published')active.title='Доступность опубликованного размера меняется через публикацию, цена редактируется отдельно';label.append(active,node('span',item.storefrontReady!==true?'Черновик':active.checked?'Активен':'Неактивен'));activeCell.append(label);
   const action=node('td'),save=node('button','Сохранить','sa-status-save');save.type='button';
   function changed(){
    label.lastChild.textContent=item.storefrontReady!==true?'Черновик':active.checked?'Активен':'Неактивен';
    const dirty=price.value!==String(item.price)||active.checked!==item.active;
    if(dirty)catalogDrafts.set(item.id,{price:price.value,active:active.checked});else catalogDrafts.delete(item.id);
    save.disabled=!price.checkValidity()||price.value===''||!dirty;
   }
   price.addEventListener('input',changed);active.addEventListener('change',changed);
   save.addEventListener('click',()=>editVariant(item,Number(price.value),active.checked,save));const controls=node('div',undefined,'sa-variant-actions'),remove=node('button','Удалить','sa-remove-size');remove.type='button';remove.setAttribute('aria-label','Удалить размер '+item.size+' артикула '+item.sku);remove.disabled=rows.length<=1;if(remove.disabled)remove.title='Нельзя удалить последний размер';remove.addEventListener('click',()=>openRemoveSize(item));controls.append(save,remove);action.append(controls);
   tr.append(node('td',item.size),priceCell,costCell,profitCell,activeCell,action);tbody.append(tr);changed();
  }
  card.append(tableWrap,node('p','Прибыль после закупки и налога 7% от цены продажи. Без доставки, рекламы и прочих расходов. Изменения в полях — предварительный расчёт до сохранения.','sa-economics-note'));
  const addRow=node('div',undefined,'sa-catalog-add-row'),addSize=node('button','+ Добавить размер');addSize.type='button';addSize.addEventListener('click',()=>openCreate(sku));const gallery=node('button','Фотографии');gallery.type='button';gallery.addEventListener('click',()=>openPhotos(sku));const edit=node('button','Редактировать карточку');edit.type='button';edit.addEventListener('click',()=>openDetails(sku));const preview=node('button','Предпросмотр');preview.type='button';preview.addEventListener('click',()=>openPreview(sku));const review=node('button',v.status==='published'?'Скрыть с сайта':v.status==='archived'?'Восстановить':'Опубликовать');review.type='button';review.addEventListener('click',()=>openReview(sku));const copy=node('button','Дублировать товар');copy.type='button';copy.addEventListener('click',()=>openCopy(sku));const bulk=node('button','Изменить цены');bulk.type='button';bulk.addEventListener('click',()=>openBulkPrices(sku));const promo=node('button','Акция / скидка');promo.type='button';promo.addEventListener('click',()=>openPromotion(sku));const placement=node('button','Положение в каталоге');placement.type='button';placement.addEventListener('click',()=>openPlacement(sku));review.classList.add('sa-publication-button');const sizeOrder=node('button','Порядок размеров');sizeOrder.type='button';sizeOrder.addEventListener('click',()=>openSizeOrder(sku));
  for(const [heading,buttons] of [['Карточка товара',[preview,edit,gallery,copy]],['Размеры и цены',[addSize,sizeOrder,bulk,promo]],['Публикация и витрина',[review,placement]]]){
   const group=node('div',undefined,'sa-action-group'),controls=node('div',undefined,'sa-action-group-controls');controls.append(...buttons);group.append(node('span',heading,'sa-action-group-label'),controls);addRow.append(group);
  }
  card.append(addRow);target.append(card);
 }
 if(!list.length)target.append(node('p','Нет подходящих вариантов.','sa-empty'));
}
function resetCalculations(resetFilters){
 calculations=[];calculationCursor=null;calculationLifecycle=false;
 $('[data-calculations]').replaceChildren();
 $('[data-calculations-more]').hidden=true;$('[data-calculations-more]').disabled=false;
 if(resetFilters){$('[data-calculation-search]').value='';$('[data-calculation-filter]').value='';}
}
const validCalculationNumber=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&BigInt(v)<=9223372036854775807n;
function validAdminCalculation(q){
 return q&&validCalculationNumber(q.number)&&calculationStatuses.has(q.status)&&
 ['offer','custom_size'].includes(q.kind)&&typeof q.linked==='boolean'&&typeof q.heraldry==='string'&&
 (q.sku===null||typeof q.sku==='string')&&typeof q.comment==='string'&&
 [q.widthCm,q.heightCm].every(v=>v===null||(Number.isFinite(v)&&v>0&&v<=10000))&&
 (q.quotedPrice===null||validCost(q.quotedPrice))&&validFinance(q,'calculations')&&q.goods===q.quotedPrice&&Number.isFinite(Date.parse(q.createdAt))&&Number.isFinite(Date.parse(q.updatedAt))&&
 q.customer&&['name','phone','email'].every(k=>typeof q.customer[k]==='string')&&
 Array.isArray(q.history)&&q.history.every(h=>h&&calculationStatuses.has(h.status)&&Number.isFinite(Date.parse(h.at)));
}
async function loadCalculations(more){
 if(busy||dashboard.hidden||tab!=='calculations'||!marker||(more&&!calculationCursor))return;
 const current=generation,session=marker,button=$('[data-calculations-more]'),cursor=calculationCursor;
 busy=true;button.disabled=true;message.textContent='Загружаем…';
 try{
  const data=await get('/api/admin/calculations'+(more?'?before='+encodeURIComponent(cursor):''));
  if(current!==generation||session!==marker)return;
  if(!Array.isArray(data?.calculations)||data.calculations.length>20||!data.calculations.every(validAdminCalculation)||
    !(data.nextBefore===null||validCalculationNumber(data.nextBefore)))throw Error();
  const byNumber=new Map((more?calculations:[]).map(q=>[q.number,q]));
  for(const q of data.calculations)byNumber.set(q.number,q);
  calculations=[...byNumber.values()];calculationCursor=data.nextBefore;calculationLifecycle=data.lifecycle==='order-v1';
  renderCalculations();button.hidden=!calculationCursor;message.textContent='';
 }catch(err){failure(err,current);}
 finally{if(current===generation){busy=false;button.disabled=false;}}
}
async function saveCalculation(q,next,price,button,controls){
 if(mutationBusy||busy||!marker||dashboard.hidden||tab!=='calculations'||!calculationLifecycle||!transitions[q.status])return;
 if(next===q.status?q.status!=='Новая заявка':!transitions[q.status].includes(next))return;
 if(price!==null&&!validCost(price))return;
 if(!['Новая заявка','Отменён'].includes(next)&&price===null)return;
 if((q.status!=='Новая заявка'||next==='Отменён')&&price!==q.quotedPrice)return;
 if(next===q.status&&price===q.quotedPrice)return;
 const current=generation,session=marker;
 if(!window.confirm('Сохранить расчётный заказ № '+q.number+'? Статус: '+next+'. Стоимость: '+(price===null?'уточняется':money(price))+'. Изменения будут видны покупателю. Письмо автоматически не отправляется.'))return;
 mutationBusy=true;button.disabled=true;controls.forEach(el=>el.disabled=true);
 try{
  const r=await fetch('/api/admin/calculations/update',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json','X-Session-Marker':session},body:JSON.stringify({number:q.number,expected:q.status,expectedPrice:q.quotedPrice,next,price}),signal:AbortSignal.timeout(12000)});
  if(current!==generation||session!==marker)return;
  if(r.status===401||r.status===403){deny('Доступ закрыт. Войдите заново.',true);return;}
  if(r.status===409){await boot();if(tab==='calculations'&&!dashboard.hidden)message.textContent='Заявка или сессия изменились. Проверьте актуальные данные.';return;}
  if(!r.ok)throw Error();
  const result=await r.json();if(current!==generation||session!==marker)return;
  if(result?.number!==q.number||result.status!==next||result.quotedPrice!==price||!Number.isFinite(Date.parse(result.updatedAt)))throw Error();
  await select('calculations');
  if(generation===current+1&&session===marker&&tab==='calculations'&&!message.textContent)message.textContent='Расчётный заказ сохранён.';
 }catch{if(current===generation&&session===marker)message.textContent='Не удалось подтвердить сохранение. Обновите список перед повтором.';}
 finally{mutationBusy=false;if(current===generation){controls.forEach(el=>el.disabled=false);controls.at(-1).dispatchEvent(new Event('change'));}}
}
function calculationEditor(q){
 const form=node('form',undefined,'sa-status-action');
 const statusLabel=node('label','Статус'),selectControl=node('select');
 selectControl.setAttribute('aria-label','Новый статус расчётного заказа');
 for(const v of [q.status,...transitions[q.status]]){const option=node('option',v);option.value=v;selectControl.append(option);}
 statusLabel.append(selectControl);
 const button=node('button','Изменить статус','sa-status-save');button.type='submit';button.disabled=true;
 selectControl.addEventListener('change',()=>button.disabled=selectControl.value===q.status);
 form.addEventListener('submit',e=>{
  e.preventDefault();
  if(button.disabled)return;
  if(form.parentElement?.querySelector('.sa-finance[data-dirty="1"]')){message.textContent='Сначала сохраните изменённую стоимость.';return;}
  if(!statusAllowed(q,selectControl.value)){message.textContent='Сначала сохраните стоимость заказа и доставки.';return;}
  saveCalculation(q,selectControl.value,q.quotedPrice,button,[selectControl]);
 });
 form.append(statusLabel,button);return form;
}
function renderCalculations(){
 const query=$('[data-calculation-search]').value.trim().toLowerCase(),status=$('[data-calculation-filter]').value;
 const target=$('[data-calculations]');target.replaceChildren();
 const rows=calculations.filter(q=>(!status||displayCalculationStatus(q.status)===status)&&(!query||[q.number,q.heraldry,q.sku,q.customer.name,q.customer.phone,q.customer.email].join(' ').toLowerCase().includes(query)));
 if(!rows.length){target.append(node('p',calculations.length?'Среди загруженных заявок ничего не найдено.':'Расчётных заказов пока нет.','sa-empty'));return;}
 for(const q of rows){
  const card=node('article',undefined,'sa-order sa-calculation'),head=node('div',undefined,'sa-order-head'),title=node('div');
  title.append(node('h2','Расчётный заказ № '+q.number),node('p',date(q.createdAt),'sa-note'));
  const pill=node('span',displayCalculationStatus(q.status),'sa-pill sa-calculation-pill');pill.dataset.status=displayCalculationStatus(q.status);
  head.append(title,pill,node('strong',headlineFinance(q),'sa-calculation-total'));card.append(head);
  const item=node('div',undefined,'sa-calculation-product');item.append(node('strong',q.heraldry),node('p',[q.kind==='custom_size'?'Индивидуальный размер':'Запрос предложения',q.sku?'Арт. '+q.sku:''].filter(Boolean).join(' · '),'sa-note'));
  const dims=[q.widthCm===null?'':'Ширина: '+q.widthCm+' см',q.heightCm===null?'':'Высота: '+q.heightCm+' см'].filter(Boolean);
  item.append(node('p',dims.length?dims.join(' · '):'Размер уточняется','sa-calculation-dimensions'));card.append(item);
  const contact=node('div',undefined,'sa-order-contact');contact.append(node('strong',q.customer.name));
  for(const [value,scheme] of [[q.customer.phone,'tel:'],[q.customer.email,'mailto:']]){
   const a=node('a',value);a.href=scheme+value;contact.append(a);
  }
  card.append(contact);
  if(q.comment){const note=node('p',undefined,'sa-calculation-comment');note.append(node('strong','Комментарий: '),document.createTextNode(q.comment));card.append(note);}
  const details=node('details');details.append(node('summary','История и сведения о заявке'),node('p',q.linked?'Привязана к личному кабинету':'Пока не привязана к личному кабинету','sa-note'),node('p','Обновлено: '+date(q.updatedAt),'sa-note'));
  for(const h of q.history)details.append(node('p',date(h.at)+' · '+displayCalculationStatus(h.status),'sa-note'));
  card.append(details);
  if(!calculationLifecycle)card.append(node('p','Обновление обработки заказов. Редактирование временно недоступно.','sa-note'));
  else{
   card.append(financePanel(q,'calculations'),paymentPanel(q,'calculations'));
   if(transitions[q.status])card.append(calculationEditor(q));
   else card.append(node('p','Заказ закрыт. Редактирование недоступно.','sa-note'));
  }
  target.append(card);
 }
}

async function load(more){
 if(busy||dashboard.hidden||tab==='overview')return;
 const current=generation,key=tab,isOrders=key==='orders';busy=true;
 const cursor=isOrders?orderCursor:catalogCursor;
 const moreButton=$(isOrders?'[data-orders-more]':'[data-catalog-more]');
 moreButton.disabled=true;message.textContent='Загружаем…';
 try{
  let data;
  if(isOrders)data=await get('/api/admin/orders'+(more&&cursor?'?before='+encodeURIComponent(cursor):''));
  else{
   const params=new URLSearchParams({browse:'1',filters:JSON.stringify(currentFilters()),offset:String(more?cursor??0:0)});
   const r=await fetch('/api/admin/catalog/review?'+params,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':marker},signal:AbortSignal.timeout(30000)});
   if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e;}data=await r.json();
  }
  if(current!==generation)return;
  const list=isOrders?data.orders:data.variants;
  if(!Array.isArray(list)||(isOrders&&list.length>20))throw Error();
  if(isOrders){
   if(!list.every(o=>o&&typeof o.number==='string'&&typeof o.status==='string'&&Number.isSafeInteger(o.total)&&validFinance(o,'orders')&&Array.isArray(o.items)))throw Error();
   orders=more?[...orders,...list]:list;orderCursor=data.nextBefore;
   renderOrders();moreButton.hidden=!orderCursor;
  }else{
   if(!list.every(v=>v&&typeof v.sku==='string'&&typeof v.title==='string'&&Number.isSafeInteger(v.price)&&typeof v.active==='boolean'&&typeof v.storefrontReady==='boolean'))throw Error();
   if(!list.every(v=>!Object.hasOwn(v,'cost')||v.cost===null||validCost(v.cost)))throw Error();
   if(!Number.isSafeInteger(data.totalProducts)||data.totalProducts<0||!(data.nextOffset===null||Number.isSafeInteger(data.nextOffset))||!list.every(v=>['published','draft','ready','stale','archived'].includes(v.status)&&Number.isInteger(v.photoCount)&&v.photoCount>=0&&v.photoCount<=8&&(v.photoId===null||/^[a-f0-9-]{36}$/.test(v.photoId))))throw Error();
   const byId=new Map((more?variants:[]).map(v=>[v.id,v]));for(const v of list)byId.set(v.id,v);variants=[...byId.values()];catalogCursor=data.nextOffset;catalogTotal=data.totalProducts;
   renderCatalog();moreButton.hidden=catalogCursor===null;
  }message.textContent='';
 }catch(err){failure(err,current);}
 finally{if(current===generation){busy=false;moreButton.disabled=false;}}
}
all('[data-tab]').forEach(b=>b.addEventListener('click',()=>select(b.dataset.tab)));
$('[data-refresh]').addEventListener('click',boot);$('[data-retry]').addEventListener('click',boot);
$('[data-calculations-more]').addEventListener('click',()=>loadCalculations(true));
$('[data-calculation-search]').addEventListener('input',renderCalculations);$('[data-calculation-filter]').addEventListener('change',renderCalculations);
$('[data-orders-more]').addEventListener('click',()=>load(true));$('[data-catalog-more]').addEventListener('click',()=>load(true));
$('[data-order-search]').addEventListener('input',renderOrders);$('[data-order-filter]').addEventListener('change',renderOrders);$('[data-catalog-search]').addEventListener('input',()=>{
 clearTimeout(filterTimer);if(tab!=='catalog')return;
 generation++;busy=false;variants=[];catalogCursor=null;catalogTotal=0;$('[data-catalog]').replaceChildren();$('[data-catalog-more]').hidden=true;$('[data-catalog-summary]').textContent='Поиск…';
 filterTimer=setTimeout(()=>{if(tab==='catalog'&&!dashboard.hidden)select('catalog');},250);
});
for(const el of all('[data-catalog-filters] select,[data-catalog-filters] input'))el.addEventListener('change',()=>{clearTimeout(filterTimer);if(tab==='catalog')select('catalog');});
$('[data-filter-reset]').addEventListener('click',()=>{clearTimeout(filterTimer);resetCatalogFilters();if(tab==='catalog')select('catalog');});
$('[data-reference]').addEventListener('click',async()=>{
 const current=generation;reference='';$('[data-code]').hidden=true;$('[data-copy]').hidden=true;
 $('[data-enroll-status]').textContent='Получаем код…';
 try{const r=await get('/api/admin/session?enroll=1');if(current!==generation)return;
 if(!/^[a-f0-9]{64}$/.test(r.reference))throw Error();
 reference=r.reference;$('[data-code]').textContent=reference;$('[data-code]').hidden=false;$('[data-copy]').hidden=false;
 $('[data-enroll-status]').textContent='Вставьте код только в терминал сервера. Сессия должна быть создана менее 10 минут назад.';
 }catch{if(current===generation)$('[data-enroll-status]').textContent='Не удалось получить код. Войдите заново и повторите.';}
});
$('[data-copy]').addEventListener('click',async()=>{if(!reference)return;try{await navigator.clipboard.writeText(reference);$('[data-enroll-status]').textContent='Код скопирован.';}catch{$('[data-enroll-status]').textContent='Выделите код и скопируйте вручную.';}});
$('[data-logout]').addEventListener('click',async()=>{clear();$('[data-gate-status]').textContent='Выходим…';try{const r=await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});if(r.status!==204)throw Error();deny('Вы вышли из аккаунта.',true);}catch{deny('Не удалось подтвердить выход. Повторите проверку.');}});
window.addEventListener('pagehide',clear);window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();}else boot();});
boot();
})();
