// Optional analytics: no third-party code or pixel before explicit acceptance.
(()=>{
 'use strict';
 if(location.origin!=='https://gerbrf.ru'||window.top!==window.self)return;
 const ID=114857157,KEY='derzhava.analytics.choice.v1',TTL=180*86400000;
 const allowed=new Set(['/','/index.html','/catalog.html','/gerby-subektov-rf.html','/emblemy-vedomstv-rf.html','/payment-delivery.html']);
 const labels={'/':'Главная','/index.html':'Главная','/catalog.html':'Каталог настенных гербов','/gerby-subektov-rf.html':'Гербы субъектов РФ','/emblemy-vedomstv-rf.html':'Эмблемы ведомств','/payment-delivery.html':'Оплата и доставка'};
 const isSettings=location.pathname==='/privacy.html'||location.pathname==='/analytics-consent.html';
 if(!allowed.has(location.pathname)&&!isSettings)return;
 const disabled='disableYaCounter'+ID;
 window[disabled]=true;
 let started=false,panel,settingButton;
 function read(){
  try{
   const v=JSON.parse(localStorage.getItem(KEY)||'null');
   if(v&&v.version===1&&['allow','deny'].includes(v.choice)&&Number.isFinite(v.at)&&v.at<=Date.now()&&Date.now()-v.at<TTL)return v.choice;
  }catch{}
  return null;
 }
 function safePage(){
  if(!allowed.has(location.pathname))return null;
  const u=new URL(location.href);
  if(u.hash&&!/^#[a-zA-Z0-9_-]{1,64}$/.test(u.hash))return null;
  u.hash='';
  const seen=new Set();
  for(const [k,v] of u.searchParams){
   if(seen.has(k))return null;
   seen.add(k);
   if(k==='q'&&u.pathname==='/catalog.html'&&/^\d{4}$/.test(v)){continue;}
   if(k==='yclid'&&/^\d{1,40}$/.test(v))continue;
   if(/^(utm_source|utm_medium|utm_campaign|utm_id|utm_content|utm_term)$/.test(k)&&/^[A-Za-z0-9_-]{1,100}$/.test(v))continue;
   return null;
  }
  return u.href;
 }
 function safeReferrer(){
  try{
   const r=new URL(document.referrer);
   if(!['https:','http:'].includes(r.protocol))return '';
   if(r.origin===location.origin&&allowed.has(r.pathname))return r.origin+r.pathname;
   return r.origin+'/';
  }catch{return '';}
 }
 function start(){
  const url=safePage();
  if(started||!url||read()!=='allow')return;
  started=true;
  window[disabled]=false;
  window.dataLayer=window.dataLayer||[];
  window.ym=window.ym||function(){(window.ym.a=window.ym.a||[]).push(arguments);};
  window.ym.l=Date.now();
  const script=document.createElement('script');
  script.async=true;
  script.referrerPolicy='no-referrer';
  script.src='https://mc.yandex.ru/metrika/tag.js?id='+ID;
  window.ym(ID,'init',{ssr:true,defer:true,clickmap:false,webvisor:false,trackLinks:false,trackHash:false,disableYtm:true,sendTitle:false,ecommerce:'dataLayer',accurateTrackBounce:true});
  window.ym(ID,'hit',url,{title:labels[location.pathname],referer:safeReferrer()});
  document.head.append(script);
 }
 function choose(choice){
  try{
   localStorage.setItem(KEY,JSON.stringify({version:1,choice,at:Date.now()}));
   if(read()!==choice)throw Error('choice not saved');
  }catch{
   window[disabled]=true;
   if(started){location.reload();return;}
   if(panel){panel.querySelector('[data-analytics-message]').textContent='Не удалось сохранить выбор в браузере. Аналитика не включена.';}
   return;
  }
  panel.hidden=true;
  if(choice==='deny'){
   window[disabled]=true;
   if(started)location.reload();
  }else start();
  settingButton.focus({preventScroll:true});
 }
 function makeButton(text,fn){
  const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',fn);return b;
 }
 function show(){
  panel.hidden=false;
  panel.querySelector('[data-analytics-message]').textContent='С вашего разрешения Яндекс Метрика собирает статистику посещений с помощью cookie и технических данных браузера. Отказ не влияет на покупки.';
  panel.querySelector('button').focus({preventScroll:true});
 }
 function setup(){
  if(document.getElementById('derzhava-analytics-settings'))return;
  const footer=document.querySelector('.site-footer')||document.body;
  const wrapper=document.createElement('div');wrapper.className='da-settings-wrap';
  settingButton=makeButton('Настройки аналитики',show);settingButton.id='derzhava-analytics-settings';settingButton.className='da-settings';
  wrapper.append(settingButton);footer.append(wrapper);
  panel=document.createElement('section');panel.className='da-panel';panel.hidden=true;
  panel.setAttribute('aria-label','Настройки аналитики');
  const title=document.createElement('h2');title.textContent='Аналитика сайта';
  const p=document.createElement('p');p.setAttribute('data-analytics-message','');p.textContent='С вашего разрешения Яндекс Метрика собирает статистику посещений с помощью cookie и технических данных браузера. Отказ не влияет на покупки.';
  const link=document.createElement('a');link.href='/analytics-consent.html';link.textContent='Согласие на аналитику и условия обработки';
  const actions=document.createElement('div');actions.className='da-actions';
  actions.append(makeButton('Разрешить аналитику',()=>choose('allow')),makeButton('Отказаться',()=>choose('deny')));
  panel.append(title,p,link,actions);document.body.append(panel);
  const choice=read();
  if(choice==='allow')start();
  else if(!choice&&safePage())panel.hidden=false;
 }
 window.addEventListener('storage',e=>{
  if(e.key!==KEY&&e.key!==null)return;
  if(read()!=='allow'){
   window[disabled]=true;
   if(started)location.reload();
  }else start();
 });
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
