import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../analytics-runtime.js',import.meta.url),'utf8');
const consent=await readFile(new URL('../analytics-consent.js',import.meta.url),'utf8');
const core=await readFile(new URL('../analytics-core.js',import.meta.url),'utf8');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const runtime=source.replace('./analytics-core.js?v=2',data(core)).replace('./analytics-consent.js',data(consent));
function node(tag){
 return {tag,children:[],dataset:{},listeners:{},hidden:false,setAttribute(){},append(...items){this.children.push(...items)},before(...items){this.beforeItems=items},addEventListener(name,fn){this.listeners[name]=fn},scrollIntoView(){}};
}
test('runtime loads tag only on opt-in and sets official opt-out flag when revoked',async()=>{
 const head=node('head'),main=node('main'),footer=node('footer'),body=node('body'),saved=new Map(),listeners={};
 globalThis.location={href:'https://gerbrf.ru/',pathname:'/',search:''};
 globalThis.document={head,body,referrer:'',createElement:node,querySelector:s=>s==='main'?main:s==='footer'?footer:head.children.find(n=>n.dataset.derzhavaMetrika)};
 globalThis.window={localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},addEventListener:(k,fn)=>listeners[k]=fn};
 try{
  await import(data(runtime));
  assert.equal(head.children.length,0);assert.equal(window.disableYaCounter114857157,true);
  const banner=main.beforeItems[0],buttons=banner.children[2].children;
  buttons[1].listeners.click();
  assert.equal(head.children.length,0);assert.equal(window.disableYaCounter114857157,true);
  buttons[0].listeners.click();
  assert.equal(head.children.length,1);assert.equal(window.disableYaCounter114857157,false);
  assert.equal(window.ym.a[0][1],'init');assert.equal(window.ym.a[1][1],'hit');
  buttons[1].listeners.click();
  assert.equal(window.disableYaCounter114857157,true);assert.equal(window.ym.a.at(-1)[1],'destruct');
  assert.equal(window.derzhavaAnalytics.goal('begin_checkout'),false);
  buttons[0].listeners.click();assert.equal(head.children.length,1);assert.equal(window.disableYaCounter114857157,false);
 }finally{delete globalThis.window;delete globalThis.document;delete globalThis.location}
});
