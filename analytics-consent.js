export const CONSENT_KEY='derzhava.analytics.consent.v1';
export const CONSENT_TTL=180*24*60*60*1000;
const pages=new Set(['/','/index.html','/catalog.html','/product.html','/cart.html','/offer.html','/gerb-rf.html','/gerb-moskvy.html','/gerby-subektov-rf.html','/emblemy-vedomstv-rf.html','/products.html','/payment-delivery.html','/payment-delivery/','/privacy.html']);
export function isPublicPage(url){
 try{const u=new URL(url);return u.origin==='https://gerbrf.ru'&&(pages.has(u.pathname)||['/catalog/','/catalog/gerb-rf/','/catalog/gerb-moskvy/','/catalog/regiony/','/catalog/vedomstva/','/individualnyj-zakaz/'].includes(u.pathname)||/^\/product\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9]{4}\/$/.test(u.pathname))}catch{return false}
}
export function readConsent(storage,now=Date.now()){
 try{const r=JSON.parse(storage.getItem(CONSENT_KEY));return r&&['allow','deny'].includes(r.choice)&&Number.isFinite(r.until)&&r.until>now&&r.until<=now+CONSENT_TTL?r.choice:null}catch{return null}
}
export function saveConsent(storage,choice,now=Date.now()){
 if(!['allow','deny'].includes(choice))return false;
 try{storage.setItem(CONSENT_KEY,JSON.stringify({choice,until:now+CONSENT_TTL}));return readConsent(storage,now)===choice}catch{return false}
}
export function safePageUrl(value){
 if(!isPublicPage(value))return '';
 const u=new URL(value),out=new URL(u.pathname,u.origin);
 for(const [k,v] of u.searchParams){
  // Direct campaign and ad IDs are numeric and may exceed ten digits.
  if(['utm_campaign','utm_content'].includes(k)&&/^[0-9]{1,32}$/.test(v)){out.searchParams.set(k,v);continue;}
  if(k==='sku'&&/^[0-9]{4,12}$/.test(v))out.searchParams.set(k,v);
  if(['yclid','utm_source','utm_medium','utm_campaign','utm_content','utm_term'].includes(k)&&v.length<=180&&/^[\p{L}\p{N} _.,+\-]+$/u.test(v)&&!/[0-9]{10,}/.test(v)&&k!=='yclid')out.searchParams.set(k,v);
  if(k==='yclid'&&/^[0-9]{1,32}$/.test(v))out.searchParams.set(k,v);
 }
 return out.href;
}
export function safeReferrer(value){
 try{const u=new URL(value);if(!['http:','https:'].includes(u.protocol))return '';return u.origin=== 'https://gerbrf.ru'?safePageUrl(value)||u.origin+'/':u.origin+'/'}catch{return ''}
}
