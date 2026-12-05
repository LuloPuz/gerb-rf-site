import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {createAnalytics,COUNTER_ID}=await import('data:text/javascript;base64,'+Buffer.from(await readFile(new URL('../analytics-core.js',import.meta.url))).toString('base64'));
function setup(allow=true){
 const calls=[],layer=[],saved=new Map();
 const storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
 const options={allowed:()=>allow,getYm:()=> (...a)=>calls.push(a),getLayer:()=>layer,storage};
 return {calls,layer,options,analytics:createAnalytics(options)};
}
const item={sku:'1001',price:2500,size:'20 × 30 см',name:'private name',email:'private'};
test('no analytics without explicit consent',()=>{
 const s=setup(false);
 assert.equal(s.analytics.goal('begin_checkout'),false);
 assert.equal(s.analytics.add(item),false);
 assert.deepEqual(s.calls,[]);assert.deepEqual(s.layer,[]);
});
test('only allowed goal IDs and no personal data or references sent',()=>{
 const s=setup();
 assert.equal(s.analytics.goal('order_success','123'),true);
 assert.equal(s.analytics.goal('unknown'),false);
 assert.equal(s.analytics.goal('request_success','name@example.test'),false);
 assert.deepEqual(s.calls,[[COUNTER_ID,'reachGoal','order_success']]);
});
test('confirmed goals deduplicate across adapter instances with same storage',()=>{
 const s=setup();
 assert.equal(s.analytics.goal('order_success','123'),true);
 assert.equal(s.analytics.goal('order_success','123'),false);
 assert.equal(createAnalytics(s.options).goal('order_success','123'),false);
 assert.equal(s.analytics.goal('request_success','123'),true);
 assert.equal(s.calls.length,2);
});
test('cart ecommerce contains only validated product fields and RUB',()=>{
 const s=setup();
 assert.equal(s.analytics.add(item,2),true);
 assert.deepEqual(s.layer,[{ecommerce:{currencyCode:'RUB',add:{products:[{id:'1001',price:2500,quantity:2,variant:'20 × 30 см'}]}}}]);
 assert.equal(s.analytics.add({...item,sku:'email@x.test'}),false);
 assert.equal(s.analytics.add({...item,size:'private address'}),false);
 assert.equal(s.analytics.add(item,0),false);
});
test('analytics transport failure never breaks commerce',()=>{
 const a=createAnalytics({allowed:()=>true,getYm:()=>()=>{throw Error('blocked')},getLayer:()=>{throw Error('blocked')}});
 assert.equal(a.goal('begin_checkout'),false);assert.equal(a.add(item),false);
});
