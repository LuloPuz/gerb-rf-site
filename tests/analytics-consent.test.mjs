import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {CONSENT_KEY,CONSENT_TTL,isPublicPage,readConsent,saveConsent,safePageUrl,safeReferrer}=await import('data:text/javascript;base64,'+Buffer.from(await readFile(new URL('../analytics-consent.js',import.meta.url))).toString('base64'));
const store=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)}};
test('only canonical public pages are allowed',()=>{
 assert.equal(isPublicPage('https://gerbrf.ru/'),true);assert.equal(isPublicPage('https://gerbrf.ru/cart.html'),true);
 for(const p of ['https://gerbrf.ru/admin.html','https://gerbrf.ru/account.html','https://gerbrf.ru/address-settings.html','https://lulopuz.github.io/gerb-rf-site/'])assert.equal(isPublicPage(p),false);
});
test('explicit choice, expiry, deny and invalid values',()=>{
 const s=store(),t=100000;assert.equal(readConsent(s,t),null);assert.equal(saveConsent(s,'allow',t),true);assert.equal(readConsent(s,t),'allow');assert.equal(readConsent(s,t+CONSENT_TTL),null);assert.equal(saveConsent(s,'deny',t),true);assert.equal(readConsent(s,t),'deny');assert.equal(saveConsent(s,'other',t),false);
 s.setItem(CONSENT_KEY,'broken');assert.equal(readConsent(s,t),null);assert.equal(saveConsent(undefined,'allow',t),false);
});
test('page and referrer payloads do not include free-form queries, fragments or private paths',()=>{
 assert.equal(safePageUrl('https://gerbrf.ru/product.html?sku=1001&email=private%40example.test&yclid=123&utm_source=yandex#secret'),'https://gerbrf.ru/product.html?sku=1001&yclid=123&utm_source=yandex');
 assert.equal(safePageUrl('https://gerbrf.ru/catalog.html?q=private'),'https://gerbrf.ru/catalog.html');
 assert.equal(safeReferrer('https://example.test/private?email=x'),'https://example.test/');
 assert.equal(safeReferrer('https://gerbrf.ru/account.html?token=x'),'https://gerbrf.ru/');
});

test('Direct identifiers survive while opaque etext and unreviewed parameters are omitted from manual hit',()=>{
 const u=new URL(safePageUrl('https://gerbrf.ru/catalog.html?etext=test-only&yclid=12345678901234567890&utm_source=yandex&utm_medium=cpc&utm_campaign=717086603&utm_content=1928866336933822121&utm_term=diagnostic&email=private%40example.test'));
 assert.equal(u.searchParams.get('yclid'),'12345678901234567890');
 assert.equal(u.searchParams.get('utm_content'),'1928866336933822121');
 assert.equal(u.searchParams.get('utm_campaign'),'717086603');
 assert.equal(u.searchParams.get('utm_source'),'yandex');
 assert.equal(u.searchParams.get('utm_medium'),'cpc');
 assert.equal(u.searchParams.has('etext'),false);
 assert.equal(u.searchParams.has('email'),false);
 assert.equal(new URL(safePageUrl('https://gerbrf.ru/?utm_term=123456789012')).searchParams.has('utm_term'),false);
});

test('permanent public paths preserve privacy',()=>{for(const p of ['/catalog/','/catalog/gerb-rf/','/catalog/gerb-moskvy/','/catalog/regiony/','/catalog/vedomstva/','/individualnyj-zakaz/','/product/gerb-rf-1009/'])assert.equal(isPublicPage('https://gerbrf.ru'+p),true);assert.equal(isPublicPage('https://gerbrf.ru/product/private/'),false);assert.equal(safePageUrl('https://gerbrf.ru/product/gerb-rf-1009/?email=private'),'https://gerbrf.ru/product/gerb-rf-1009/');});
