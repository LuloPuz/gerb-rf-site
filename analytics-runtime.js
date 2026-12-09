import {COUNTER_ID,createAnalytics} from './analytics-core.js?v=2';
import {CONSENT_KEY,isPublicPage,readConsent,saveConsent,safePageUrl,safeReferrer} from './analytics-consent.js?v=3';
if(isPublicPage(location.href)&&!window.__derzhavaAnalyticsRuntime){
 window.__derzhavaAnalyticsRuntime=true;
 let storage;try{storage=window.localStorage}catch{}
 let started=false;
 const disableKey='disableYaCounter'+COUNTER_ID;
 window[disableKey]=true;
 const allowed=()=>readConsent(storage)==='allow';
 const analytics=createAnalytics({allowed,getYm:()=>started?window.ym:null,getLayer:()=>started?window.dataLayer:null,storage});
 window.derzhavaAnalytics=analytics;
 function start(){
  if(started||!allowed())return;
  // Do not track legal documents or free-form search URLs with unreviewed parameters.
  if(location.pathname==='/privacy.html'||[...new URLSearchParams(location.search).keys()].some(k=>!['sku','yclid','etext','utm_source','utm_medium','utm_campaign','utm_content','utm_term','_ym_debug'].includes(k)))return;
  try{
   window[disableKey]=false;
   window.dataLayer=Array.isArray(window.dataLayer)?window.dataLayer:[];
   window.ym=window.ym||function(){(window.ym.a=window.ym.a||[]).push(arguments)};
   window.ym.l=Date.now();
   if(!document.querySelector('script[data-derzhava-metrika]')){
    const tag=document.createElement('script');tag.async=true;tag.src='https://mc.yandex.ru/metrika/tag.js?id='+COUNTER_ID;
    tag.referrerPolicy='origin';tag.dataset.derzhavaMetrika='true';
    document.head.append(tag);
   }
   started=true;
   const formPage=['/cart.html','/offer.html','/individualnyj-zakaz/'].includes(location.pathname);
   window.ym(COUNTER_ID,'init',{ssr:true,defer:true,clickmap:!formPage,trackLinks:true,accurateTrackBounce:true,ecommerce:'dataLayer',webvisor:false,disableYtm:true,sendTitle:false});
   window.ym(COUNTER_ID,'hit',safePageUrl(location.href),{referer:safeReferrer(document.referrer)});
  }catch{}
 }
 function stop(){
  window[disableKey]=true;
  if(!started)return;
  started=false;
  try{window.ym(COUNTER_ID,'destruct')}catch{}
 }
 const make=(tag,txt)=>{const el=document.createElement(tag);el.textContent=txt;return el};
 const banner=make('section','');banner.className='da-consent';banner.hidden=true;banner.setAttribute('aria-label','Настройки аналитики');
 const message=make('p','Мы используем Яндекс Метрику для анализа посещений и эффективности рекламы. Это необязательно для оформления заказа.');
 const policy=make('a','Политика обработки данных');policy.href='/privacy.html#analytics';
 const allow=make('button','Разрешить аналитику'),deny=make('button','Только необходимые');allow.type=deny.type='button';
 const status=make('p','');status.setAttribute('role','status');
 const actions=make('div','');actions.className='da-consent-actions';actions.append(allow,deny);
 banner.append(message,policy,actions,status);
 (document.querySelector('main')||document.body.firstElementChild||document.body).before(banner);
 const settings=make('button','Настройки аналитики');settings.type='button';settings.className='da-consent-settings';settings.setAttribute('aria-expanded','false');
 (document.querySelector('footer')||document.body).append(settings);
 function show(open){banner.hidden=!open;settings.setAttribute('aria-expanded',String(open))}
 settings.addEventListener('click',()=>{show(banner.hidden);if(!banner.hidden)banner.scrollIntoView({block:'nearest'})});
 function choose(choice){
  if(!saveConsent(storage,choice)){status.textContent='Не удалось сохранить настройку браузера. Аналитика не включена.';stop();return}
  status.textContent='';show(false);
  if(choice==='allow')start();else stop();
 }
 allow.addEventListener('click',()=>choose('allow'));deny.addEventListener('click',()=>choose('deny'));
 window.addEventListener('storage',event=>{if(event.key===CONSENT_KEY){if(allowed())start();else stop();show(readConsent(storage)===null)}});
 window.addEventListener('pageshow',()=>{if(allowed())start();else{stop();show(readConsent(storage)===null)}});
 if(allowed())start();else if(readConsent(storage)===null)show(true);
}
