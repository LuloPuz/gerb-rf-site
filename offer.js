
(() => {
  const form=document.querySelector('[data-offer-form]');
  if(!form) return;

  const heraldry=form.elements.heraldry;
  const results=document.querySelector('[data-heraldry-results]');
  const customToggle=document.querySelector('[data-custom-toggle]');
  const customWrap=document.querySelector('[data-custom-wrap]');
  const customInput=form.elements.custom_heraldry;

  const entities=(window.DERZHAVA_HERALDRY_ENTITIES||[]).map(x=>({
    ...x,
    hay:(x.name+' '+x.meta+' '+(x.tokens||'')).toLowerCase().replace(/ё/g,'е')
  }));

  const escapeHtml=s=>String(s||'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  function normalize(s){return String(s||'').toLowerCase().replace(/ё/g,'е').trim()}
  function renderMatches(){
    const q=normalize(heraldry.value);
    if(q.length<2){results.hidden=true;results.innerHTML='';return}
    const tokens=q.split(/\s+/).filter(Boolean);
    const matches=entities
      .map(x=>{
        let score=0;
        if(x.hay.startsWith(q)) score+=80;
        if(x.hay.includes(q)) score+=45;
        for(const t of tokens){
          if(x.hay.includes(t)) score+=12;
          else return {...x,score:0};
        }
        return {...x,score};
      })
      .filter(x=>x.score>0)
      .sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name,'ru'))
      .slice(0,12);
    if(!matches.length){
      results.innerHTML='<div class="home-search-empty">Ничего не нашли в справочнике. Нажмите «Не нашли нужного?» и укажите герб вручную.</div>';
      results.hidden=false;return;
    }
    results.innerHTML=matches.map((x,i)=>'<button type="button" class="offer-result" data-entity-index="'+i+'"><strong>'+escapeHtml(x.name)+'</strong><small>'+escapeHtml(x.meta)+'</small></button>').join('');
    results.hidden=false;
    results.querySelectorAll('[data-entity-index]').forEach((btn,i)=>btn.addEventListener('click',()=>{
      heraldry.value=matches[i].name;
      results.hidden=true;
    }));
  }
  heraldry.addEventListener('input',renderMatches);
  heraldry.addEventListener('focus',renderMatches);
  document.addEventListener('click',e=>{if(!e.target.closest('.offer-heraldry-wrap'))results.hidden=true});

  customToggle.addEventListener('click',()=>{
    const open=customWrap.hidden;
    customWrap.hidden=!open;
    customInput.disabled=!open;customInput.required=open;
    heraldry.required=!open;heraldry.disabled=open;
    results.hidden=true;
    customToggle.setAttribute('aria-expanded',String(open));
    customToggle.textContent=open?'Вернуться к поиску':'Указать вручную';
    if(open) customInput.focus();else heraldry.focus();
  });

  const fields=form.querySelector('[data-offer-fields]');
  const submit=form.querySelector('.offer-submit'), availability=form.querySelector('[data-offer-availability]');
  const status=form.querySelector('[data-offer-status]'),retry=form.querySelector('[data-offer-retry]');
  const canonical=location.origin==='https://gerbrf.ru';
  let ready=false,busy=false,memoryAttempt=null;
  const attemptKey='derzhava:offer-attempt:v1';
  heraldry.required=true;
  const showStatus=message=>{status.textContent=message;status.hidden=!message;};
  function renderReady(){fields.disabled=!ready||busy;submit.disabled=!ready||busy;submit.textContent=busy?'Отправляем заявку…':'Отправить заявку';}
  async function checkAvailability(){
    ready=false;renderReady();retry.hidden=true;availability.hidden=false;
    availability.textContent='Проверяем доступность отправки заявки…';
    if(!canonical){availability.textContent='Отправка доступна только на gerbrf.ru.';return false;}
    try{
      const r=await fetch('/api/catalog/products?snapshot=1',{credentials:'omit',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
      if(!r.ok)throw Error();
      const p=await r.json();
      ready=p.catalog?.published===true&&p.pricing?.published===true&&p.pricing?.intakeEnabled===true;
      availability.hidden=ready;
      if(!ready){availability.textContent='Приём заявок временно закрыт.';retry.hidden=false;}
      return ready;
    }catch{availability.textContent='Не удалось проверить доступность отправки. Повторите проверку.';retry.hidden=false;return false;}
    finally{renderReady();}
  }
  retry.addEventListener('click',()=>{if(!busy)checkAvailability();});
  function phone(value){
    const raw=String(value||'').trim();
    if(!/^\+?[0-9 ()-]+$/.test(raw))return '';
    let d=raw.replace(/\D/g,'');
    if(d.length===10&&!raw.startsWith('+'))d='7'+d;
    if(d.length===11&&d.startsWith('8')&&!raw.startsWith('+'))d='7'+d.slice(1);
    return '+'+d;
  }
  async function fingerprint(key,payload){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key+'\0'+JSON.stringify(payload)));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }
  async function getKey(payload){
    let old=memoryAttempt;
    try{old=old||JSON.parse(sessionStorage.getItem(attemptKey)||'null');}catch{}
    if(old&&typeof old.key==='string'&&old.hash===await fingerprint(old.key,payload))return old.key;
    if(old?.uncertain)throw Error('Результат предыдущей отправки неизвестен. Повторите с прежними данными или свяжитесь с менеджером.');
    const key=crypto.randomUUID();
    memoryAttempt={key,hash:await fingerprint(key,payload),uncertain:true};
    try{sessionStorage.setItem(attemptKey,JSON.stringify(memoryAttempt));}catch{}
    return key;
  }
  function clearAttempt(){memoryAttempt=null;try{sessionStorage.removeItem(attemptKey);}catch{}}
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!ready||busy||!form.reportValidity())return;
    const fd=new FormData(form),get=k=>String(fd.get(k)||'').trim();
    const dimension=k=>get(k)===''?null:Number(get(k));
    const payload={kind:'offer',sku:null,name:get('name'),phone:phone(get('phone')),email:get('email'),heraldry:customWrap.hidden?get('heraldry'):get('custom_heraldry'),width:dimension('width'),height:dimension('height'),comment:get('comment').replace(/[\r\n]+/g,' ')};
    if(!payload.name||!payload.heraldry||!/^\+[1-9][0-9]{6,14}$/.test(payload.phone)){showStatus('Проверьте имя, название герба и номер телефона.');return;}
    busy=true;renderReady();showStatus('Отправляем заявку…');
    try{
      if(!await checkAvailability()){showStatus('Заявка не отправлена. Проверьте доступность и повторите.');return;}
      const key=await getKey(payload);
      const r=await fetch('/api/calculations',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({...payload,requestKey:key}),signal:AbortSignal.timeout(15000)});
      const p=await r.json();
      if(!r.ok){
        const messages={orders_closed:'Приём заявок временно закрыт.',invalid_order:'Проверьте заполненные данные.',rate_limited:'Слишком много запросов. Повторите позже.',session_expired:'Сессия истекла. Войдите в личный кабинет и повторите.',request_conflict:'Не удалось безопасно повторить заявку. Свяжитесь с менеджером.'};
        if([400,401,403,415,429].includes(r.status)||p.error==='orders_closed')clearAttempt();
        showStatus(messages[p.error]||'Не удалось подтвердить отправку. Повторите с теми же данными.');return;
      }
      if(![200,201].includes(r.status)||p.kind!=='offer'||typeof p.number!=='string'||!/^[1-9]\d*$/.test(p.number)||typeof p.linked!=='boolean')throw Error('Не удалось подтвердить отправку. Повторите с теми же данными.');
      clearAttempt();showStatus('Заявка принята. Открываем личный кабинет…');
      await window.derzhavaAnalytics?.beforeNavigation('request_success',p.number);
      location.assign('/account.html');return;
    }catch(error){showStatus(error instanceof Error&&error.message.startsWith('Результат предыдущей')?error.message:'Не удалось подтвердить отправку. Повторите с теми же данными.');}
    finally{busy=false;renderReady();}
  });
  checkAvailability();
  // Remove only the obsolete request-store key, never read or transmit its data.
  try{localStorage.removeItem('derzhava_test_requests_v1')}catch{}
})();
