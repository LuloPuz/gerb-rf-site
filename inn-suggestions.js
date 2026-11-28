(()=>{
 'use strict';
 const form=document.querySelector('[data-checkout-form]');
 const inn=form?.elements.inn,org=form?.elements.organization,enabled=form?.querySelector('[data-dadata-enabled]'),hint=document.getElementById('innHint');
 if(location.origin!=='https://gerbrf.ru'||!inn||!org||!enabled||!hint)return;
 let timer,controller,seq=0,lastAuto='',lastQuery='',manualEdit=false;
 const initial='10 или 12 цифр';
 const visible=()=>enabled.checked&&!inn.closest('[hidden]')&&inn.closest('details')?.open;
 function cancel(){seq++;clearTimeout(timer);controller?.abort();controller=null;}
 async function lookup(query,id){
   if(id!==seq||!visible()||inn.value.trim()!==query)return;
   const prior=org.value,c=new AbortController();controller=c;
   const timeout=setTimeout(()=>c.abort(),6000);
   hint.textContent='Ищем организацию…';
   try{
     const response=await fetch('/api/suggest/party',{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({query}),credentials:'omit',signal:c.signal,referrerPolicy:'no-referrer'});
     if(!response.ok)throw Error();
     const data=await response.json();
     if(id!==seq||!visible()||inn.value.trim()!==query||org.value!==prior)return;
     if(typeof data.name==='string'&&data.name.trim()&&data.name.length<=200){
       if(!org.value||org.value===lastAuto){
         org.value=data.name;lastAuto=data.name;lastQuery=query;
         org.dispatchEvent(new Event('change',{bubbles:true}));
         hint.textContent='Организация найдена';
       }else{hint.textContent='Название уже указано. Проверьте реквизиты.';}
     }else hint.textContent='Не найдено. Укажите название вручную.';
   }catch{if(id===seq)hint.textContent='Поиск недоступен. Укажите название вручную.';}
   finally{clearTimeout(timeout);if(controller===c)controller=null;}
 }
 function schedule(){
   cancel();hint.textContent=initial;
   const q=inn.value.trim();
   if(lastAuto&&q!==lastQuery&&org.value===lastAuto){org.value='';lastAuto='';lastQuery='';}
   if(!visible()||! /^(?:\d{10}|\d{12})$/.test(q)||manualEdit&&org.value)return;
   if(q===lastQuery&&org.value===lastAuto)return;
   const id=seq;timer=setTimeout(()=>lookup(q,id),550);
 }
 inn.addEventListener('input',schedule);
 inn.addEventListener('change',schedule);
 org.addEventListener('input',()=>{manualEdit=!!org.value;cancel();lastAuto='';lastQuery='';hint.textContent=initial;});
 enabled.addEventListener('change',()=>{cancel();hint.textContent=initial;});
 inn.closest('details')?.addEventListener('toggle',()=>{if(!inn.closest('details').open)cancel();});
 form.addEventListener('submit',cancel);
 form.addEventListener('reset',()=>{cancel();lastAuto='';lastQuery='';manualEdit=false;hint.textContent=initial;});
 form.querySelector('[data-checkout-cancel]')?.addEventListener('click',cancel);
 window.addEventListener('pagehide',cancel);
})();
