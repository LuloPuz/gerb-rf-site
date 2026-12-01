(() => {
  'use strict';
  const root = document.querySelector('[data-server-account]');
  if (!root) return;
  const find = selector => root.querySelector(selector);
  const gate = find('[data-server-gate]');
  const dashboard = find('[data-server-dashboard]');
  const guest = find('[data-guest-receipt]');
  const guestCard = find('[data-guest-receipt-card]');
  const guestDetails = find('[data-guest-details]');
  function clearGuest(){
    if(guest&&guestCard){
      guest.hidden=true;guestCard.replaceChildren();
      guest.querySelector('[data-guest-number]').textContent='';
      guest.querySelector('[data-guest-status]').textContent='';
      if(guestDetails)guestDetails.hidden=true;
      syncGuestConsent();
    }
  }
  async function loadGuest(current){
    if(!guest||!guestCard||!guestDetails)return;
    try{
      const response=await fetch('/api/account/receipt',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
      if(current!==generation||gate.hidden||!dashboard.hidden||adminIntent)return;
      if(response.status===401)return;
      if(!response.ok)throw Error();
      const {receipt:o}=await response.json();
      if(current!==generation||gate.hidden||!dashboard.hidden||adminIntent)return;
      if(!o||typeof o.number!=='string'||!(/^[1-9]\d*$/.test(o.number))||typeof o.status!=='string'||!Number.isFinite(Date.parse(o.createdAt)))throw Error();
      let card;
      if(o.kind==='order'){
        const order={...o,items:Array.isArray(o.items)?o.items.map(i=>({...i,finish:''})):null};
        if(!validOrder(order))throw Error();
        card=renderOrder(order);
      }else if(validCalculation(o)){
        card=renderCalculation(o);
      }else throw Error();
      guestCard.replaceChildren(card);
      guest.querySelector('#guest-receipt-title').textContent=o.kind==='order'?'Заказ оформлен':'Заявка оформлена';
      guest.querySelector('[data-guest-intro]').textContent=['Новая заявка','На расчёте'].includes(o.status)?'Менеджер свяжется с вами для согласования заказа.':'Актуальный статус вашей заявки указан рядом с номером.';
      guestDetails.querySelector('#guest-details-title').textContent=o.kind==='order'?'Детали заказа':'Детали заявки';
      guest.querySelector('[data-guest-number-label]').textContent=o.kind==='order'?'Номер заказа':'Номер заявки';
      guest.querySelector('[data-guest-number]').textContent=o.kind==='order'?'№ '+String(o.number).padStart(6,'0'):'№ '+o.number;
      guest.querySelector('[data-guest-status]').textContent=o.status;
      find('[data-login-title]').textContent=o.kind==='order'?'Войдите для отслеживания заказа':'Войдите для отслеживания заявки';
      find('[data-login-description]').textContent='Введите email из заказа и получите код для входа.';
      guest.hidden=false;guestDetails.hidden=false;
      emailControls();
    }catch{
      if(current===generation&&!gate.hidden&&dashboard.hidden&&!adminIntent){
        status('Не удалось проверить последнюю заявку. Можно войти по почте или обновить страницу.');
      }
    }
  }
  const message = find('[data-session-message]');
  const retry = find('[data-session-retry]');
  const login = find('[data-server-login]');
  const loginButton=login.querySelector('button');
  const consentControls=find('[data-consent-controls]');
  const consentPreview=find('[data-consent-preview]');
  const consentCheck=find('#account-consent-check');
  const consentVersion=find('[data-consent-version]');
  const consentError=find('[data-consent-error]');
  const consentRetry=find('[data-consent-retry]');
  let consentReady=false,consentRequired=false,consentGeneration=0;
  const documents = {
    'account-consent-1.2': {sha:'e4251dd8a891898e979475b6cf2c04183f97179095d3657b6263ca1a5f481510',url:'account-consent.html'},
    'account-consent-1.3': {sha:'908309ae4a7624dc9f3cc40b650311e1a393453989ba61d46fcc4791e6f7bc58',url:'account-consent-1.3.html'}
  };
  const emailForm=find('[data-email-login]');
  const emailInput=emailForm?.querySelector('[data-email-address]');
  const emailCode=emailForm?.querySelector('[data-email-code]');
  const emailCodeRow=emailForm?.querySelector('[data-email-code-row]');
  const emailSubmit=emailForm?.querySelector('[data-email-submit]');
  const emailResend=emailForm?.querySelector('[data-email-resend]');
  const emailChange=emailForm?.querySelector('[data-email-change]');
  const emailMessage=emailForm?.querySelector('[data-email-message]');
  const loginLegal=find('.account-login-legal');
  const loginLegalHome=loginLegal?.parentElement;
  function syncGuestConsent(){
    if(!loginLegal||!loginLegalHome||!emailForm||!emailSubmit)return;
    const inGuest=guest&&!guest.hidden&&!emailForm.hidden;
    if(inGuest&&loginLegal.parentElement!==emailForm)emailForm.insertBefore(loginLegal,emailSubmit);
    else if(!inGuest&&loginLegal.parentElement!==loginLegalHome)loginLegalHome.append(loginLegal);
  }
  let emailGeneration=0,emailBusy=false,emailChallenge=null,emailAddress='',emailResendAt=0,emailTimer=null;
  function emailStatus(message){if(emailMessage){emailMessage.textContent=message;emailMessage.hidden=!message;}}
  function emailControls(){
    if(!emailForm)return;
    const remaining=Math.max(0,Math.ceil((emailResendAt-Date.now())/1000));
    emailInput.readOnly=!!emailChallenge;
    emailCodeRow.hidden=!emailChallenge;
    emailCode.disabled=!emailChallenge||emailBusy;
    emailCode.required=!!emailChallenge;
    emailSubmit.disabled=emailBusy;
    const inGuest=guest&&!guest.hidden;
    emailSubmit.textContent=emailChallenge?(inGuest?'Войти в личный кабинет':'Войти'):(inGuest?'Получить код для входа':'Получить код');
    syncGuestConsent();
    emailResend.hidden=!emailChallenge;
    emailResend.disabled=emailBusy||remaining>0;
    emailResend.textContent=remaining?'Отправить снова через '+remaining+' с':'Отправить код ещё раз';
    emailChange.hidden=!emailChallenge;
    emailChange.disabled=emailBusy;
    clearTimeout(emailTimer);
    if(remaining&&emailChallenge&&!emailForm.hidden)emailTimer=setTimeout(emailControls,250);
  }
  function resetEmail(){
    emailGeneration++;emailBusy=false;emailChallenge=null;emailAddress='';emailResendAt=0;
    if(!emailForm)return;
    emailForm.reset();emailForm.hidden=true;emailStatus('');emailControls();
  }
  async function emailRequest(verify=false){
    if(!emailForm||emailForm.hidden||emailBusy||!consentReady||consentVersion.value!=='account-consent-1.3')return;
    if(!consentCheck.checked){consentCheck.setAttribute('aria-invalid','true');consentStatus('Подтвердите согласие, чтобы продолжить вход.');consentCheck.focus();return;}
    if(!verify&&emailChallenge&&Date.now()<emailResendAt)return;
    if(verify?!emailForm.reportValidity():!emailInput.reportValidity())return;
    if(verify&&!emailChallenge)return;
    const current=emailGeneration;
    const address=verify||emailChallenge?emailAddress:emailInput.value.trim();
    const body=verify?{email:address,challengeId:emailChallenge,code:emailCode.value.trim()}:{email:address,consentAccepted:true,consentVersion:consentVersion.value};
    emailBusy=true;emailControls();emailStatus(verify?'Проверяем код…':'Отправляем код…');
    try{
      const r=await fetch('/api/auth/email/'+(verify?'verify':'start'),{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
      if(current!==emailGeneration||emailForm.hidden)return;
      const p=await r.json();
      if(verify&&r.ok&&p.authenticated===true){location.replace('/account.html');return;}
      if(!verify&&r.status===202&&typeof p.challengeId==='string'){
        emailAddress=address;emailChallenge=p.challengeId;emailResendAt=Date.now()+60000;emailCode.value='';
        emailStatus('Код отправлен. Проверьте входящие и папку «Спам».');return;
      }
      emailStatus(r.status===429?'Слишком много запросов. Попробуйте чуть позже.':r.status===401?'Код неверный или истёк. Запросите новый код.':r.status===400?'Проверьте введённые данные.':'Не удалось выполнить вход. Попробуйте позже.');
    }catch{if(current===emailGeneration)emailStatus('Не удалось связаться с сервером. Попробуйте ещё раз.');}
    finally{if(current===emailGeneration){emailBusy=false;emailControls();if(emailChallenge)emailCode.focus();}}
  }
  if(emailForm){
    emailForm.addEventListener('submit',event=>{event.preventDefault();emailRequest(!!emailChallenge);});
    emailResend.addEventListener('click',()=>{emailCode.value='';emailRequest(false);});
    emailChange.addEventListener('click',()=>{emailChallenge=null;emailAddress='';emailResendAt=0;emailCode.value='';emailStatus('');emailControls();emailInput.focus();});
  }
  const logout = find('[data-server-logout]');
  const adminLink=find('[data-admin-link]'),adminReauth=find('[data-admin-reauth]');
  const adminIntentKey='derzhava:admin-login-intent';
  let adminIntent=false;
  try{
    const expires=Number(sessionStorage.getItem(adminIntentKey));
    // URL and local storage do not establish administrator eligibility.
    sessionStorage.removeItem(adminIntentKey);
  }catch{}
  function hideAdmin(){adminLink.hidden=true;adminReauth.hidden=true;}
  async function checkAdmin(current){
    try{
      const r=await fetch('/api/admin/session',{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
      if(current!==generation||dashboard.hidden||loggingOut)return;
      if(r.status===401||r.status===403){
        if(adminIntent){adminReauth.hidden=false;status('Для управления магазином войдите заново через Яндекс ID.');}
        return;
      }
      if(!r.ok)throw Error();
      const p=await r.json();
      if(current!==generation||dashboard.hidden||loggingOut)return;
      if(p.authorized!==true||typeof p.sessionMarker!=='string'||!/^[a-f0-9]{64}$/.test(p.sessionMarker))return;
      adminLink.hidden=false;
      adminIntent=false;
    }catch{
      if(current===generation&&!dashboard.hidden&&adminIntent)status('Не удалось проверить доступ к управлению. Обновите страницу.');
    }
  }
  adminReauth.addEventListener('click',()=>{adminIntent=false;logout.click();});
  find('[data-admin-cancel]').addEventListener('click',()=>{adminIntent=false;logout.click();});
  const withdrawalPanel=find('[data-withdrawal-panel]');
  const withdrawalOpen=find('[data-withdrawal-open]');
  const withdrawalStatus=find('[data-withdrawal-status]');
  const withdrawalDialog=document.querySelector('[data-withdrawal-dialog]');
  const withdrawalConfirm=withdrawalDialog.querySelector('[data-withdrawal-confirm]');
  const withdrawalCancel=withdrawalDialog.querySelector('[data-withdrawal-cancel]');
  const withdrawalDialogStatus=withdrawalDialog.querySelector('[data-withdrawal-dialog-status]');
  let activeSessionMarker=null,withdrawalBusy=false,withdrawalReady=false;
  function clearWithdrawal(){
    activeSessionMarker=null;withdrawalReady=false;withdrawalPanel.hidden=true;
    withdrawalStatus.hidden=true;withdrawalStatus.textContent='';
    if(!withdrawalBusy&&withdrawalDialog.open)withdrawalDialog.close();
  }
  async function loadWithdrawal(marker,current){
    if(typeof marker!=='string'||!/^[a-f0-9]{64}$/.test(marker))return;
    try{
      const r=await fetch('/api/auth/consent',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!r.ok)return;
      const p=await r.json();
      if(current!==generation||dashboard.hidden||p.enforced!==true)return;
      activeSessionMarker=marker;withdrawalReady=true;withdrawalPanel.hidden=false;
    }catch{}
  }
  withdrawalOpen.addEventListener('click',()=>{
    if(!withdrawalReady||!activeSessionMarker||withdrawalBusy||dashboard.hidden||profileBusy)return;
    withdrawalDialogStatus.hidden=true;withdrawalDialogStatus.textContent='';
    withdrawalDialog.showModal();
  });
  withdrawalCancel.addEventListener('click',()=>{if(!withdrawalBusy)withdrawalDialog.close()});
  withdrawalDialog.addEventListener('cancel',e=>{if(withdrawalBusy)e.preventDefault()});
  withdrawalConfirm.addEventListener('click',async()=>{
    if(!withdrawalReady||!activeSessionMarker||withdrawalBusy||dashboard.hidden)return;
    const marker=activeSessionMarker;
    withdrawalBusy=true;withdrawalConfirm.disabled=true;withdrawalCancel.disabled=true;
    withdrawalDialogStatus.hidden=true;
    try{
      const r=await fetch('/api/auth/consent/withdraw',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
        headers:{'X-Session-Marker':marker,'X-Confirm-Withdrawal':'yes'},signal:AbortSignal.timeout(15000)});
      if(r.status===409||r.status===401){
        withdrawalDialog.close();
        withdrawalBusy=false;
        await refresh();
        status('Не удалось подтвердить запрос. Проверьте текущую учётную запись.');
        return;
      }
      if(r.status!==204)throw Error();
      dirty=false;withdrawalDialog.close();generation++;pending=false;
      showGate('Запрос на отзыв согласия принят. Доступ к личному кабинету закрыт. Для вопросов: primesandal@yandex.ru.');
    }catch{
      withdrawalDialogStatus.textContent='Не удалось подтвердить приём запроса. Проверьте состояние аккаунта или обратитесь по адресу primesandal@yandex.ru.';
      withdrawalDialogStatus.hidden=false;
    }finally{withdrawalBusy=false;withdrawalConfirm.disabled=false;withdrawalCancel.disabled=false;}
  });
  const greeting = find('[data-server-greeting]');
  const profile = find('[data-server-profile]');
  const fields = find('[data-profile-fields]');
  const profilePanel = find('[data-server-panel="profile"]');
  const profileMessage = find('[data-profile-message]');
  const profileRetry = find('[data-profile-retry]');
  const addresses = find('[data-profile-addresses]');
  const addAddress = find('[data-profile-add]');
  const nav = find('[data-server-nav]');
  const layout = find('[data-server-layout]');
  const profileTitle = find('[data-profile-title]');
  const profileIntro = find('[data-profile-intro]');
  const saveButton = find('[data-profile-save]');
  const extras = [...root.querySelectorAll('[data-profile-extra]')];
  const ordersList=find('[data-orders-list]');
  const ordersStatus=find('[data-orders-status]');
  const ordersMore=find('[data-orders-more]');
  const ordersRetry=find('[data-orders-retry]');
  const ordersRefresh=find('[data-orders-refresh]');
  let orderGeneration=0, ordersBusy=false, ordersLoaded=false, nextBefore=null;
  let completing = false;
  let selectedTab = 'orders';
  let paymentReturnTarget=null;
  try{
    const target=JSON.parse(sessionStorage.getItem('derzhava:payment-return-target')||'null');
    if(target&&['order','calculation'].includes(target.kind)&&typeof target.number==='string'&&/^[1-9][0-9]{0,18}$/.test(target.number)&&BigInt(target.number)<=9223372036854775807n){
      paymentReturnTarget={kind:target.kind,number:target.number};
      selectedTab=target.kind==='calculation'?'calculations':'orders';
    }else{
      sessionStorage.removeItem('derzhava:payment-return-target');
      const paymentTab=sessionStorage.getItem('derzhava:payment-return-tab');
      if(['orders','calculations'].includes(paymentTab))selectedTab=paymentTab;
    }
    sessionStorage.removeItem('derzhava:payment-return-tab');
  }catch{}
  let profileRequest = 0, profileBusy = false, profileLoaded = false, dirty = false;
  const canonical = location.origin === 'https://gerbrf.ru';
  let generation = 0, loggingOut = false, pending = false;
  let paymentSessionMarker=null,paymentWriteBusy=false;
  const paymentReview=new Set();
  const url = new URL(location.href);
  const outcome = url.searchParams.get('auth');
  if (url.searchParams.has('auth') || url.searchParams.has('test')) {
    url.searchParams.delete('auth');
    url.searchParams.delete('test');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function status(text) {
    message.textContent = text || '';
    message.hidden = !text;
  }
  function hideAccount() {
    paymentSessionMarker=null;
    clearGuest();
    clearWithdrawal();
    hideAdmin();
    dashboard.hidden = true;
    greeting.textContent = '';
    clearProfile();
    clearOrders();
  }
  function consentStatus(text) {
    consentError.textContent=text||'';
    consentError.hidden=!text;
  }
  function resetConsent(){
    consentGeneration++;
    resetEmail();
    consentReady=false;consentRequired=false;
    loginButton.disabled=true;
    consentControls.hidden=true;
    consentCheck.checked=false;consentCheck.disabled=true;
    consentCheck.removeAttribute('aria-invalid');
    consentVersion.disabled=true;consentVersion.value='';
    consentRetry.hidden=true;
    consentStatus('');
  }
  async function loadConsent(){
    resetConsent();
    const current=consentGeneration;
    if(!canonical)return;
    consentPreview.hidden=false;
    try{
      const response=await fetch('/api/auth/consent',{credentials:'omit',cache:'no-store',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error();
      const p=await response.json();
      if(current!==consentGeneration||gate.hidden)return;
      if(p.enforced===false&&p.version===null&&p.sha256===null){
        consentReady=true;loginButton.disabled=false;return;
      }
      if(p.enforced!==true||typeof p.version!=='string'||!p.version||
         typeof p.sha256!=='string'||!/^[a-f0-9]{64}$/.test(p.sha256)||
         !Object.hasOwn(documents,p.version)||p.sha256!==documents[p.version].sha)throw Error();
      consentControls.querySelectorAll('a[href^="account-consent"]').forEach(a=>a.href=documents[p.version].url);
      // Only an explicitly released, matching local document may be accepted.
      consentRequired=true;consentReady=true;consentVersion.value=p.version;
      consentCheck.disabled=false;consentVersion.disabled=false;
      consentControls.hidden=false;consentPreview.hidden=true;loginButton.disabled=false;
      if(emailForm&&p.version==='account-consent-1.3'&&!adminIntent){
        try{
          const available=await fetch('/api/auth/email/status',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
          if(current===consentGeneration&&!gate.hidden&&available.status===204){emailForm.hidden=false;emailControls();}
        }catch{}
      }
    }catch{
      if(current!==consentGeneration||gate.hidden)return;
      consentPreview.hidden=true;
      consentStatus('Не удалось проверить актуальную версию условий входа. Повторите проверку.');
      consentRetry.hidden=false;
    }
  }
  consentRetry.addEventListener('click',loadConsent);
  consentCheck.addEventListener('change',()=>{
    consentCheck.removeAttribute('aria-invalid');
    consentStatus('');
  });
  function showGate(text) {
    hideAccount();
    gate.hidden = false;
    login.hidden = !canonical || !adminIntent;
    find('[data-admin-cancel]').hidden=!adminIntent;
    const title=find('[data-login-title]'),description=find('[data-login-description]');
    if(title)title.textContent=adminIntent?'Вход для администратора':'Вход в личный кабинет';
    if(description)description.textContent=adminIntent?'Почта подтверждена. Для доступа к управлению подтвердите свой Яндекс ID.':'Укажите электронную почту, которую использовали при оформлении заказа.';
    const firstOrder=find('.account-first-order');if(firstOrder)firstOrder.hidden=adminIntent;
    find('[data-canonical-login]').hidden = canonical;
    retry.hidden = true;
    status(text);
    loadConsent();
  }
  function unavailable(text) {
    hideAccount();
    gate.hidden = true;
    resetConsent();
    retry.hidden = false;
    status(text);
  }
  async function refresh(initial = false) {
    if (!canonical) { showGate('Для входа используйте основной защищённый домен.'); return; }
    if (loggingOut || pending || withdrawalBusy) return;
    pending = true;
    const current = ++generation;
    gate.hidden = true;
    resetConsent();
    hideAccount();
    retry.hidden = true;
    status('Проверяем авторизацию…');
    try {
      const response = await fetch('/api/auth/session', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        redirect: 'error', headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(12000)
      });
      if (current !== generation) return;
      if (response.status === 401) {
        adminIntent=false;
        showGate(initial && outcome === 'yandex_error'
          ? 'Не удалось войти через Яндекс. Попробуйте ещё раз.'
          : initial && outcome === 'yandex_success'
            ? 'Не удалось подтвердить серверную сессию. Попробуйте войти снова.'
            : '');
        await loadGuest(current);
        return;
      }
      if (!response.ok) throw Error('Session unavailable');
      const data = await response.json();
      if (current !== generation) return;
      if (data.authenticated !== true || !Number.isFinite(Date.parse(data.expiresAt)) ||
          Date.parse(data.expiresAt) <= Date.now()) throw Error('Invalid session response');
      adminIntent=data.adminStepRequired===true;
      if(adminIntent){showGate(initial&&outcome==='yandex_error'?'Не удалось подтвердить Яндекс ID. Попробуйте ещё раз.':'');return;}
      const displayName = typeof data.displayName === 'string' ? data.displayName.trim() : '';
      greeting.textContent = displayName ? 'Здравствуйте, ' + displayName : 'Добро пожаловать';

      paymentSessionMarker=typeof data.sessionMarker==='string'&&/^[a-f0-9]{64}$/.test(data.sessionMarker)?data.sessionMarker:null;
      dashboard.hidden = false;
      loadWithdrawal(data.sessionMarker,current);
      status('');
      showProfileLoading();
      loadProfile();
      checkAdmin(current);
    } catch {
      if (current === generation) unavailable('Не удалось проверить авторизацию. Повторите проверку.');
    } finally { if (current === generation) pending = false; }
  }
  retry.addEventListener('click', () => refresh());
  login.addEventListener('submit', event => {
    if(!consentReady || (consentRequired && !consentCheck.checked)){
      event.preventDefault();
      if(consentRequired){
        consentCheck.setAttribute('aria-invalid','true');
        consentStatus('Подтвердите согласие, чтобы продолжить вход.');
        consentCheck.focus();
      }
      return;
    }
    if(adminIntent)try{sessionStorage.setItem(adminIntentKey,String(Date.now()+10*60*1000));}catch{}
    loginButton.disabled=true;
  });
  logout.addEventListener('click', async () => {
    if (loggingOut || profileBusy && profileLoaded) return;
    loggingOut = true;
    paymentSessionMarker=null;
    hideAdmin();
    clearOrders();
    clearProfile();
    generation++;
    pending = false;
    logout.disabled = true;
    status('Завершаем сеанс…');
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        redirect: 'error', signal: AbortSignal.timeout(12000)
      });
      if (response.status !== 204) throw Error('Logout unavailable');
      adminIntent=false;
      showGate('Вы вышли из личного кабинета.');
    } catch {
      unavailable('Не удалось подтвердить выход. Повторите проверку и при необходимости выйдите ещё раз.');
    } finally { loggingOut = false; logout.disabled = false; }
  });
  const tabs = [...root.querySelectorAll('[data-server-tab]')];
  const panels = [...root.querySelectorAll('[data-server-panel]')];
  function selectTab(key) {
    selectedTab = key;
    tabs.forEach(item => {
      const active = item.dataset.serverTab === key;
      item.classList.toggle('active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    panels.forEach(panel => panel.hidden = panel.dataset.serverPanel !== key);
    if(key==='orders'&&profileLoaded&&!completing&&!ordersLoaded)loadOrders();
    if(key==='calculations'&&profileLoaded&&!completing&&!calculationsLoaded)loadCalculations();
  }
  function showProfileLoading() {
    nav.hidden = true;
    layout.classList.add('profile-completing');
    panels.forEach(panel => panel.hidden = panel !== profilePanel);
  }
  function setCompletion(value) {
    completing = value;
    nav.hidden = value;
    layout.classList.toggle('profile-completing', value);
    profileTitle.textContent = value ? 'Завершите регистрацию' : 'Мои данные';
    profileIntro.textContent = value
      ? 'Укажите имя и телефон для связи по заказам. Эти данные понадобятся для оформления заказов.'
      : 'Личные данные, реквизиты и адреса доставки.';
    extras.forEach(el => el.hidden = value);
    saveButton.textContent = value ? 'Завершить регистрацию' : 'Сохранить изменения';
    selectTab(value ? 'profile' : selectedTab);
  }
  tabs.forEach(tab => tab.addEventListener('click', () => {
    if (!profileLoaded || completing) return;
    selectTab(tab.dataset.serverTab);
  }));
  function profileStatus(text) {
    profileMessage.textContent = text || '';
    profileMessage.hidden = !text;
  }
  function clearProfile() {
    profileRequest++;
    profileBusy = false;
    profileLoaded = false;
    dirty = false;
    profile.reset();
    fields.disabled = false;
    profile.hidden = true;
    profileRetry.hidden = true;
    addresses.replaceChildren();
    completing = false;
    nav.hidden = true;
    profileTitle.textContent = 'Мои данные';
    extras.forEach(el => el.hidden = false);
    profileStatus('');
    logout.disabled = loggingOut;
  }
  function syncAddresses() {
    const rows = [...addresses.querySelectorAll('.profile-address')];
    rows.forEach((row, i) => {
      row.querySelector('span').textContent = 'Адрес ' + (i + 1);
      row.querySelector('button').setAttribute('aria-label', 'Удалить адрес ' + (i + 1));
    });
    addAddress.disabled = rows.length >= 5;
  }
  function appendAddress(value = '') {
    if (addresses.children.length >= 5) return;
    const row = document.createElement('div');
    row.className = 'profile-address';
    const label = document.createElement('label');
    label.className = 'account-auth-field';
    const caption = document.createElement('span');
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 300;
    input.required = true;
    input.value = value;
    input.placeholder = 'Город, улица, дом';
    label.append(caption, input);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'account-signout';
    remove.textContent = 'Удалить';
    remove.addEventListener('click', () => { row.remove(); dirty = true; syncAddresses(); });
    row.append(label, remove);
    addresses.append(row);
    syncAddresses();
    return input;
  }
  function validProfile(p) {
    return p && typeof p.name === 'string' && typeof p.organization === 'string' &&
      typeof p.inn === 'string' && Array.isArray(p.addresses) && p.addresses.length <= 5 &&
      p.addresses.every(a => typeof a === 'string') &&
      (p.phone === null || typeof p.phone === 'string') &&
      (p.email === null || typeof p.email === 'string') &&
      (p.contactPhone === null || typeof p.contactPhone === 'string') &&
      (p.contactEmail === null || typeof p.contactEmail === 'string') &&
      typeof p.registrationComplete === 'boolean';
  }
  async function loadProfile() {
    if (dashboard.hidden || loggingOut || profileBusy || profileLoaded) return;
    const current = ++profileRequest;
    profileBusy = true;
    profile.hidden = true;
    profileRetry.hidden = true;
    profileStatus('Загружаем данные…');
    try {
      const response = await fetch('/api/account/profile', {
        credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: {Accept:'application/json'}, signal: AbortSignal.timeout(12000)
      });
      if (current !== profileRequest) return;
      if (response.status === 401) { showGate('Сессия завершена. Войдите снова.'); return; }
      if (!response.ok) throw Error('Profile unavailable');
      const p = await response.json();
      if (current !== profileRequest) return;
      if (!validProfile(p)) throw Error('Invalid profile response');
      profile.elements.name.value = p.name;
      profile.elements.organization.value = p.organization;
      profile.elements.inn.value = p.inn;
      profile.elements.contactPhone.value = p.contactPhone || '';
      profile.elements.contactEmail.value = p.contactEmail || '';
      const verifiedEmail=find('[data-verified-email]');
      const emailHint=find('[data-verified-email-hint]');
      if(verifiedEmail){verifiedEmail.value=p.email||'';verifiedEmail.placeholder='Почта не подтверждена';}
      if(emailHint)emailHint.textContent=p.email?'Подтверждённая почта для входа в личный кабинет.':'Войдите по коду из письма, чтобы подтвердить почту для входа.';
      addresses.replaceChildren();
      p.addresses.forEach(a => appendAddress(a));
      syncAddresses();
      profileLoaded = true;
      dirty = false;
      profile.hidden = false;
      setCompletion(!p.registrationComplete&&!p.email);
      profileStatus('');
    } catch {
      if (current === profileRequest) {
        profileRetry.hidden = false;
        profileStatus('Не удалось загрузить данные. Попробуйте ещё раз.');
      }
    } finally { if (current === profileRequest) profileBusy = false; }
  }
  profileRetry.addEventListener('click', loadProfile);
  profile.addEventListener('input', () => { dirty = true; });
  addAddress.addEventListener('click', () => { dirty = true; appendAddress()?.focus(); });
  function normalizePhone(value) {
    const raw = value.trim();
    if (!/^[+0-9 ()-]+$/.test(raw)) return '';
    let digits = raw.replace(/\D/g,'');
    if (digits.length === 10 && !raw.startsWith('+')) digits = '7' + digits;
    if (digits.length === 11 && digits.startsWith('8') && !raw.startsWith('+')) digits = '7' + digits.slice(1);
    return '+' + digits;
  }
  profile.addEventListener('submit', async event => {
    event.preventDefault();
    if (!profileLoaded || profileBusy || loggingOut || dashboard.hidden) return;
    const payload = {
      name: profile.elements.name.value.trim(),
      organization: profile.elements.organization.value.trim(),
      inn: profile.elements.inn.value.trim(),
      addresses: [...addresses.querySelectorAll('input')].map(input => input.value.trim()),
      contactPhone: normalizePhone(profile.elements.contactPhone.value),
      contactEmail: profile.elements.contactEmail.value.trim() || null
    };
    if (!payload.name || payload.addresses.some(a => !a)) {
      profileStatus('Заполните имя и добавленные адреса или удалите пустые строки.');
      return;
    }
    if (!/^\+[1-9][0-9]{6,14}$/.test(payload.contactPhone)) {
      profileStatus('Введите корректный номер телефона, например +7 000 000-00-00.');
      return;
    }
    const current = ++profileRequest;
    profileBusy = true;
    fields.disabled = true;
    logout.disabled = true;
    profileStatus('Сохраняем данные…');
    try {
      const response = await fetch('/api/account/profile', {
        method:'PUT', credentials:'same-origin', cache:'no-store', redirect:'error',
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify(payload), signal:AbortSignal.timeout(12000)
      });
      if (current !== profileRequest) return;
      if (response.status === 401) { showGate('Сессия завершена. Войдите снова.'); return; }
      if (response.status === 400) { profileStatus('Проверьте имя, телефон, почту, ИНН и адреса.'); return; }
      if (!response.ok || (await response.json()).saved !== true) throw Error('Save unavailable');
      if (current !== profileRequest) return;
      profile.elements.name.value = payload.name;
      profile.elements.organization.value = payload.organization;
      profile.elements.inn.value = payload.inn;
      [...addresses.querySelectorAll('input')].forEach((input, i) => input.value = payload.addresses[i]);
      profile.elements.contactPhone.value = payload.contactPhone;
      profile.elements.contactEmail.value = payload.contactEmail || '';
      greeting.textContent = 'Здравствуйте, ' + payload.name;
      dirty = false;
      const wasCompleting = completing;
      setCompletion(false);
      profileStatus(wasCompleting ? 'Регистрация завершена. Контакты сохранены.' : 'Изменения сохранены.');
    } catch {
      if (current === profileRequest) profileStatus('Не удалось подтвердить сохранение. Повторите попытку.');
    } finally {
      if (current === profileRequest) {
        profileBusy = false;
        fields.disabled = false;
        logout.disabled = false;
        syncAddresses();
      }
    }
  });
  function clearOrders(){
    clearCalculations();
    orderGeneration++;ordersBusy=false;ordersLoaded=false;nextBefore=null;if(ordersRefresh)ordersRefresh.disabled=false;
    ordersList.replaceChildren();ordersMore.hidden=true;ordersRetry.hidden=true;
    ordersStatus.textContent='Загружаем заказы…';
  }
  function node(tag,cls,text){
    const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;
  }
  const rub=value=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(value)+' ₽';
  const displayMoney=value=>value===null?'Уточняется':rub(value);
  function validFinance(o,calculation){
    const g=o.goods,d=o.deliveryPrice;
    if(!(calculation&&g===null||Number.isSafeInteger(g)&&g>0))return false;
    if(!(d===null||typeof d==='number'&&Number.isFinite(d)&&d>=0&&d<=100000000&&/^\d+(\.\d{1,2})?$/.test(String(d))))return false;
    return o.payableTotal===(g===null||d===null?null:(g*100+Math.round(d*100))/100);
  }
  function renderFinance(o,calculation=false){
    const section=node('div','customer-order-finance');
    const goods=node('div','customer-finance-row'),delivery=node('div','customer-finance-row'),total=node('div','server-order-total customer-finance-total');
    goods.append(node('span','',calculation?'Стоимость изделия':o.items.length===1?'Стоимость товара':'Стоимость товаров'),node('strong','',displayMoney(o.goods)));
    delivery.append(node('span','','Доставка'),node('strong','',displayMoney(o.deliveryPrice)));
    total.append(node('span','',o.status==='Отменён'||o.status==='Отменено'?'Итоговая стоимость':'Итого к оплате'),node('strong','',displayMoney(o.payableTotal)));
    section.append(goods,delivery,total);
    if(o.payableTotal===null&&!['Отменён','Отменено','Получен'].includes(o.status))section.append(node('p','server-order-meta','Окончательная сумма будет доступна после согласования стоимости изделия и доставки.'));
    return section;
  }

  // Owner-only payment summary. Guest receipts never mount this section.
  function renderCustomerPayment(o,kind){
    const panel=node('details','customer-payment-panel');
    const heading=node('summary','','Оплата');
    const body=node('div','customer-payment-body'),content=node('div','customer-payment-content');
    const message=node('p','server-order-meta','Откройте раздел, чтобы проверить состояние оплаты.');
    message.setAttribute('role','status');
    const refreshButton=node('button','customer-payment-refresh','Обновить статус оплаты');refreshButton.type='button';
    body.append(content,message,refreshButton);panel.append(heading,body);
    const current=generation,session=paymentSessionMarker;
    const fromReturn=paymentReturnTarget?.kind===kind&&paymentReturnTarget.number===o.number;
    let loading=false,attempt=0,submitting=false;
    const reviewKey='derzhava:payment-review:'+kind+':'+o.number;
    const needsReview=()=>{try{return paymentReview.has(reviewKey)||sessionStorage.getItem(reviewKey)==='1';}catch{return paymentReview.has(reviewKey);}};
    const markReview=flag=>{if(flag)paymentReview.add(reviewKey);else paymentReview.delete(reviewKey);try{if(flag)sessionStorage.setItem(reviewKey,'1');else sessionStorage.removeItem(reviewKey);}catch{}};
    const valid=()=>current===generation&&!!session&&session===paymentSessionMarker&&!dashboard.hidden&&!loggingOut&&panel.isConnected;
    const money=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,11})$/.test(v)&&BigInt(v)<=110000000000n;
    const amount=v=>money(v)?rub(Number(v)/100):'Уточняется';
    const methods={sbp:'СБП',bank_card:'Банковская карта',bank_transfer:'По счёту'};
    const states={reserved:'Ожидает оплаты',unknown:'Платёж проверяется',pending:'Ожидает оплаты',waiting_for_capture:'Платёж проверяется',succeeded:'Оплачено'};
    const statusAliases={'На расчёте':'Новая заявка','Предложение отправлено':'Новая заявка','Согласовано':'Подтверждён','Отменено':'Отменён'};
    const originalStatus=statusAliases[o.status]||o.status;
    function contact(text){
      const section=node('div','customer-payment-bank');
      section.append(node('strong','','Оплата по счёту'),node('p','server-order-meta',text));
      const link=node('a','customer-payment-secondary','Связаться с менеджером');
      link.href='payment-delivery.html#contacts';section.append(link);return section;
    }
    function field(label,value){
      const el=node('div','customer-payment-field');
      el.append(node('span','',label),node('strong','',value));return el;
    }

    async function startPayment(v,method){
      if(!valid()||loading||submitting||paymentWriteBusy||!v.onlineAvailable||needsReview()||!money(v.payableKopecks)||v.payableKopecks==='0'||
        v.business||v.orderStatus!=='Ожидает оплаты'||!['sbp','bank_card'].includes(method)||
        v.payment&&(v.payment.method!==method||!['reserved','pending'].includes(v.payment.status)))return;
      if(!window.confirm('Перейти к оплате '+amount(v.payableKopecks)+'?'))return;
      if(!valid()||loading||submitting||paymentWriteBusy)return;
      submitting=true;paymentWriteBusy=true;refreshButton.disabled=true;
      for(const el of content.querySelectorAll('button'))el.disabled=true;
      markReview(true);
      message.textContent='Подготавливаем защищённую страницу оплаты…';
      let notice='',navigating=false;
      try{
        const r=await fetch('/api/account/payments/create',{
          method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
          headers:{Accept:'application/json','Content-Type':'application/json','X-Session-Marker':session},
          body:JSON.stringify({kind,number:o.number,method,expectedAmountKopecks:v.payableKopecks}),
          signal:AbortSignal.timeout(30000)
        });
        if(!valid())return;
        if(r.status===401){markReview(false);showGate('Сессия завершена. Войдите снова.');return;}
        const data=await r.json();if(!valid())return;
        if(!r.ok){
          const known={payment_amount_changed:'Стоимость изменилась. Обновите список заказов.',payment_conflict:'У заказа уже есть платёж. Проверьте его состояние.',payment_not_available:'Оплата сейчас недоступна.',payments_closed:'Онлайн-оплата пока отключена.',session_changed:'Сессия изменилась. Обновите страницу.',order_not_found:'Заказ недоступен.'};
          if(Object.hasOwn(known,data.error)&&((r.status===409&&['payment_amount_changed','payment_conflict','payment_not_available','session_changed'].includes(data.error))||(r.status===503&&data.error==='payments_closed')||(r.status===404&&data.error==='order_not_found'))){
            markReview(false);notice=known[data.error];
          }else notice='Результат запроса не подтверждён. Не оплачивайте заказ повторно до проверки.';
          return;
        }
        const p=data.payment;
        if(!p||!['pending','waiting_for_capture','succeeded','canceled'].includes(p.status))throw Error();
        if(p.status==='pending'&&typeof p.confirmationUrl==='string'){
          const target=new URL(p.confirmationUrl);
          if(target.protocol!=='https:'||!['yoomoney.ru','yookassa.ru'].includes(target.hostname)||target.port||target.username||target.password||target.href.length>4096)throw Error();
          // The server has saved and verified the pending payment; resuming it does not create another one.
          markReview(false);
          try{sessionStorage.setItem('derzhava:payment-return-target',JSON.stringify({kind,number:o.number}));}catch{}
          navigating=true;location.assign(target.href);return;
        }
        if(p.status==='succeeded'||p.status==='canceled')markReview(false);
        notice=p.status==='succeeded'?'Оплата подтверждена.':p.status==='canceled'?'Платёж отменён.':'Платёж проверяется. Не оплачивайте повторно.';
      }catch{navigating=false;markReview(true);notice='Результат запроса не подтверждён. Не оплачивайте заказ повторно до проверки.';}
      finally{
        submitting=false;paymentWriteBusy=false;
        if(valid()&&!navigating){await load();if(valid()&&notice)message.textContent=notice+' '+message.textContent;}
      }
    }
    function render(v){
      const p=v.payment;
      if(p&&['pending','succeeded'].includes(p.status))markReview(false);
      let state=p?states[p.status]:v.orderStatus==='Отменён'?'Заказ отменён':'Не оплачено';
      if(p?.status==='succeeded'&&p.refundedKopecks!=='0')state=p.refundedKopecks===p.amountKopecks?'Возвращено':'Частичный возврат';
      heading.textContent='Оплата · '+state;
      const fields=node('div','customer-payment-fields');
      fields.append(field('Статус оплаты',state));
      if(p)fields.append(field('Способ оплаты',methods[p.method]));
      content.append(fields);
      if(p?.status==='succeeded'){
        if(p.refundedKopecks!=='0')content.append(node('p','server-order-meta','Возвращено: '+amount(p.refundedKopecks)));
        if(p.refundUnresolved)content.append(node('p','server-order-meta','Состояние возврата уточняется.'));
        message.textContent=p.refundUnresolved?'Состояние возврата уточняется.':p.refundedKopecks!=='0'?'Состояние возврата подтверждено сервером.':'Оплата подтверждена.';return;
      }
      if(p?.method==='bank_transfer'){
        content.append(contact('Счёт и условия доставки согласовываются с менеджером. Если вы уже оплатили счёт, дождитесь подтверждения поступления денег.'));
        message.textContent='Онлайн-оплата недоступна: выбран банковский перевод.';return;
      }
      if(p&&['unknown','waiting_for_capture'].includes(p.status)){
        message.textContent='Уточняем результат платежа. Не оплачивайте заказ повторно, пока его состояние не подтверждено.';return;
      }
      if(!['Подтверждён','Ожидает оплаты'].includes(v.orderStatus)){
        message.textContent='Оплата на текущем этапе заказа недоступна.';return;
      }
      if(!v.business&&v.orderStatus==='Ожидает оплаты'&&v.payableKopecks!==null){
        const methodsBox=node('div','customer-payment-methods');
        for(const method of p?[p.method]:['sbp','bank_card']){
          const label=p?'Продолжить оплату · '+methods[method]:method==='sbp'?'Оплатить через СБП':'Оплатить банковской картой';
          const button=node('button',method==='sbp'?'customer-payment-primary':'customer-payment-secondary',label);
          button.type='button';
          button.disabled=!v.onlineAvailable||needsReview();
          button.addEventListener('click',()=>startPayment(v,method));methodsBox.append(button);
        }
        content.append(methodsBox);
      }
      if(!p)content.append(contact('Для согласования условий доставки и выставления счёта свяжитесь с менеджером.'));
      message.textContent=v.business?'Для этого заказа предусмотрена оплата по счёту.':v.orderStatus==='Подтверждён'||v.payableKopecks===null?'Оплата станет доступна после согласования заказа.':needsReview()?'Требуется проверка предыдущего запроса. Свяжитесь с менеджером, если состояние не меняется.':fromReturn&&p?.status==='pending'?'Оплата ещё не подтверждена. Если деньги уже списаны, не платите повторно; обновите статус чуть позже.':fromReturn&&!p?'Активного платежа нет. Если деньги списаны, свяжитесь с менеджером.':v.onlineAvailable?'Выберите удобный способ оплаты.':'Онлайн-оплата пока недоступна.';
    }
    async function load(){
      if(loading||submitting||!panel.isConnected)return;
      if(!valid()){message.textContent='Обновите страницу для проверки оплаты.';return;}
      loading=true;const id=++attempt;refreshButton.disabled=true;content.replaceChildren();
      heading.textContent='Оплата';message.textContent='Проверяем состояние оплаты…';
      try{
        const params=new URLSearchParams({kind,number:o.number});
        const r=await fetch('/api/account/payments/status?'+params,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:{Accept:'application/json','X-Session-Marker':session},signal:AbortSignal.timeout(12000)});
        if(!valid()||id!==attempt)return;
        if(r.status===401){showGate('Сессия завершена. Войдите снова.');return;}
        if(r.status===409){message.textContent='Сессия изменилась. Обновите страницу.';return;}
        if(!r.ok)throw Error();
        const v=await r.json();if(!valid()||id!==attempt)return;
        if(!v||v.kind!==kind||v.number!==o.number||typeof v.orderStatus!=='string'||
         !(v.payableKopecks===null||money(v.payableKopecks))||typeof v.business!=='boolean'||typeof v.onlineAvailable!=='boolean'||!Object.hasOwn(v,'payment'))throw Error();
        const p=v.payment;
        if(p!==null&&(!p||!Object.hasOwn(methods,p.method)||!Object.hasOwn(states,p.status)||!money(p.amountKopecks)||
         p.amountKopecks!==v.payableKopecks||!money(p.refundedKopecks)||BigInt(p.refundedKopecks)>BigInt(p.amountKopecks)||typeof p.refundUnresolved!=='boolean'))throw Error();
        if(v.orderStatus!==originalStatus||v.payableKopecks!==(o.payableTotal===null?null:String(Math.round(o.payableTotal*100)))){
          message.textContent='Данные заказа изменились. Обновите список заказов.';return;
        }
        render(v);
      }catch{if(valid()&&id===attempt){content.replaceChildren();heading.textContent='Оплата · Нет данных';message.textContent='Не удалось проверить оплату. Повторите запрос.';}}
      finally{if(id===attempt){loading=false;refreshButton.disabled=false;}}
    }
    panel.addEventListener('toggle',()=>{if(panel.open)load();});
    refreshButton.addEventListener('click',load);
    return panel;
  }
  // A return target is only a navigation hint. It never authorizes or confirms payment.
  function openReturnedPayment(card,kind,number){
    if(paymentReturnTarget?.kind!==kind||paymentReturnTarget.number!==number||!paymentSessionMarker||dashboard.hidden||loggingOut)return;
    const panel=card.querySelector('.customer-payment-panel');
    if(!panel||!panel.isConnected)return;
    panel.open=true;
    paymentReturnTarget=null;
    try{sessionStorage.removeItem('derzhava:payment-return-target');}catch{}
    requestAnimationFrame(()=>{if(panel.isConnected&&!dashboard.hidden&&!panel.closest('[hidden]'))panel.scrollIntoView({block:'nearest'});});
  }
  function validOrder(o){
    return o&&typeof o.number==='string'&&/^[1-9]\d*$/.test(o.number)&&typeof o.status==='string'&&
      Number.isSafeInteger(o.total)&&o.total>0&&validFinance(o,false)&&Number.isFinite(Date.parse(o.createdAt))&&Array.isArray(o.items)&&
      o.items.length<=50&&o.items.every(i=>i&&typeof i.title==='string'&&typeof i.sku==='string'&&
        typeof i.size==='string'&&typeof i.finish==='string'&&Number.isInteger(i.quantity)&&i.quantity>0&&Number.isSafeInteger(i.price)&&i.price>0);
  }
  const orderStages=['Новая заявка','Подтверждён','Ожидает оплаты','В производстве','Отправлен','Получен'];
  const orderLabels=['Заявка','Согласование','Оплата','Изготовление','Отправка','Получение'];
  const orderMessages={'Новая заявка':'Менеджер уточнит наличие, сроки и стоимость доставки.','Подтверждён':'Заказ подтверждён. Условия оплаты согласовываются с менеджером.','Ожидает оплаты':'Согласованная сумма и состояние оплаты указаны ниже.','В производстве':'Заказ находится в производстве или подготовке к отправке.','Отправлен':'Заказ отправлен. Информацию о доставке можно уточнить у менеджера.','Получен':'Заказ завершён.','Отменён':'Заказ отменён. Если остались вопросы, свяжитесь с нами.'};
  function orderProgress(o){
    const wrap=node('div','order-progress');
    const current=orderStages.indexOf(o.status);
    if(current>=0){
      const track=node('ol','order-progress-track');
      track.setAttribute('aria-label','Этапы заказа');
      orderLabels.forEach((label,index)=>{
        const li=node('li',index===current?'is-current':index<current?'is-past':'');
        if(index===current)li.setAttribute('aria-current','step');
        li.append(node('span','order-progress-dot',String(index+1)),node('span','order-progress-label',label));track.append(li);
      });wrap.append(track);
    }
    wrap.append(node('p','order-progress-note',orderMessages[o.status]||'Актуальный статус указан выше.'));
    return wrap;
  }
  function renderOrder(o,authenticated=false){
    const card=node('article','server-order-card'),head=node('div','server-order-head'),info=node('div','');
    info.append(node('h3','','Заказ № '+String(o.number).padStart(6,'0')),node('p','server-order-meta',new Date(o.createdAt).toLocaleDateString('ru-RU')));
    const badge=node('span','server-order-status',o.status);badge.dataset.stage=String(orderStages.indexOf(o.status));head.append(info,badge);card.append(head,orderProgress(o));
    const showItemPrices=o.items.length>1&&o.goods===o.total;
    o.items.forEach(i=>{
      const row=node('div','server-order-item'),details=node('div','');
      details.append(node('strong','',i.title),node('p','server-order-meta',[i.sku?'Арт. '+i.sku:'',i.size,i.finish].filter(Boolean).join(' · ')),node('p','server-order-meta',i.quantity+' шт.'+(showItemPrices?' × '+rub(i.price):'')));
      try{
        const url=new URL(i.image,location.href);
        if(i.image&&url.origin===location.origin&&(/\.(png|jpe?g|webp)$/i.test(url.pathname)||(url.pathname==='/api/catalog/photo'&&/^[0-9a-f-]{36}$/.test(url.searchParams.get('id')||'')))){
          const img=node('img','server-order-image');if(url.pathname==='/api/catalog/photo')url.searchParams.set('width','640');img.src=url.pathname+url.search;img.alt='';img.loading='lazy';img.addEventListener('error',()=>img.remove(),{once:true});row.append(img);
        }
      }catch{}
      row.append(details);if(showItemPrices)row.append(node('strong','server-order-price',rub(i.quantity*i.price)));card.append(row);
    });
    card.append(renderFinance(o));
    if(authenticated)card.append(renderCustomerPayment(o,'order'));
    const actions=node('div','order-customer-actions'),copy=node('button','account-signout','Копировать номер'),contact=node('a','account-signout','Связаться по заказу');copy.type='button';
    const feedback=node('span','server-order-meta','');feedback.setAttribute('role','status');
    copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(String(o.number).padStart(6,'0'));feedback.textContent='Номер скопирован';}catch{feedback.textContent='Номер: '+String(o.number).padStart(6,'0');}});
    contact.href='payment-delivery.html#contacts';actions.append(copy,contact,feedback);card.append(actions);
    return card;
  }
  async function loadOrders(more=false){
    if(ordersBusy||loggingOut||dashboard.hidden||completing||!profileLoaded)return;
    if(more&&!nextBefore)return;
    const current=++orderGeneration;ordersBusy=true;ordersMore.hidden=true;ordersRetry.hidden=true;
    ordersStatus.textContent='Загружаем заказы…';if(ordersRefresh)ordersRefresh.disabled=true;
    try{
      const path='/api/account/orders'+(more?'?before='+encodeURIComponent(nextBefore):'');
      const response=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
      if(current!==orderGeneration)return;
      if(response.status===401){showGate('Сессия завершена. Войдите снова.');return;}
      if(!response.ok)throw Error();
      const data=await response.json();
      if(current!==orderGeneration)return;
      if(data.authenticated!==true||!Array.isArray(data.orders)||data.orders.length>20||
         !data.orders.every(validOrder)||!(data.nextBefore===null||typeof data.nextBefore==='string'&&/^[1-9]\d*$/.test(data.nextBefore)))throw Error();
      if(!more)ordersList.replaceChildren();
      data.orders.forEach(o=>{const card=renderOrder(o,true);ordersList.append(card);openReturnedPayment(card,'order',o.number);});
      nextBefore=data.nextBefore;ordersLoaded=true;
      ordersMore.hidden=!nextBefore;
      ordersStatus.textContent=ordersList.children.length?'':'У вас пока нет заказов. Выберите товар в каталоге.';
    }catch{
      if(current===orderGeneration){ordersStatus.textContent='Не удалось загрузить заказы. Повторите попытку.';ordersRetry.hidden=false;}
    }finally{if(current===orderGeneration){ordersBusy=false;if(ordersRefresh)ordersRefresh.disabled=false;}}
  }
  const calculationsList=find('[data-calculations-list]');
  const calculationsStatus=find('[data-calculations-status]');
  const calculationsMore=find('[data-calculations-more]');
  const calculationsRetry=find('[data-calculations-retry]');
  const calculationsRefresh=find('[data-calculations-refresh]');
  let calculationsGeneration=0,calculationsBusy=false,calculationsLoaded=false,calculationsBefore=null,calculationsRetryMore=false;
  function clearCalculations(){
    calculationsGeneration++;calculationsBusy=false;calculationsLoaded=false;calculationsBefore=null;calculationsRetryMore=false;
    if(!calculationsList)return;
    calculationsList.replaceChildren();calculationsMore.hidden=true;calculationsRetry.hidden=true;
    calculationsRefresh.disabled=false;calculationsStatus.textContent='Загружаем заявки…';
  }
  function validCalculation(q){
    return q&&typeof q.number==='string'&&/^[1-9]\d*$/.test(q.number)&&
      ['custom_size','offer'].includes(q.kind)&&typeof q.status==='string'&&typeof q.heraldry==='string'&&
      (q.sku===null||typeof q.sku==='string')&&Number.isFinite(Date.parse(q.createdAt))&&
      [q.width,q.height].every(v=>v===null||(Number.isFinite(v)&&v>0&&v<=10000))&&
      (q.quotedPrice===null||(Number.isSafeInteger(q.quotedPrice)&&q.quotedPrice>0))&&validFinance(q,true)&&q.goods===q.quotedPrice;
  }
  function renderCalculation(q,authenticated=false){
    const card=node('article','server-order-card'),head=node('div','server-order-head'),info=node('div','');
    info.append(node('h3','','Расчётный заказ № '+q.number),node('p','server-order-meta',new Date(q.createdAt).toLocaleDateString('ru-RU')));
    const status=({'На расчёте':'Новая заявка','Предложение отправлено':'Новая заявка','Согласовано':'Подтверждён','Отменено':'Отменён'}[q.status]||q.status);
    const badge=node('span','server-order-status',status);badge.dataset.stage=String(orderStages.indexOf(status));head.append(info,badge);card.append(head,orderProgress({...q,status}));
    const details=node('div','server-order-item'),body=node('div','');
    body.append(node('strong','',q.heraldry),node('p','server-order-meta',[q.kind==='custom_size'?'Индивидуальный размер':'Запрос предложения',q.sku?'Арт. '+q.sku:''].filter(Boolean).join(' · ')));
    const dims=[q.width!==null?'Ширина: '+q.width+' см':'',q.height!==null?'Высота: '+q.height+' см':''].filter(Boolean).join(' · ');
    if(dims)body.append(node('p','server-order-meta',dims));
    details.append(body);card.append(details);
    card.append(renderFinance(q,true));
    if(authenticated)card.append(renderCustomerPayment(q,'calculation'));
    return card;
  }
  async function loadCalculations(more=false){
    if(!calculationsList||calculationsBusy||loggingOut||dashboard.hidden||completing||!profileLoaded||(more&&!calculationsBefore))return;
    const current=++calculationsGeneration;calculationsBusy=true;calculationsRetryMore=more;
    calculationsMore.hidden=true;calculationsRetry.hidden=true;calculationsRefresh.disabled=true;calculationsStatus.textContent='Загружаем заявки…';
    try{
      const response=await fetch('/api/account/calculations'+(more?'?before='+encodeURIComponent(calculationsBefore):''),{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
      if(current!==calculationsGeneration)return;
      if(response.status===401){showGate('Сессия завершена. Войдите снова.');return;}
      if(!response.ok)throw Error();
      const data=await response.json();
      if(current!==calculationsGeneration)return;
      if(data.authenticated!==true||!Array.isArray(data.calculations)||data.calculations.length>20||!data.calculations.every(validCalculation)||
         !(data.nextBefore===null||(typeof data.nextBefore==='string'&&/^[1-9]\d*$/.test(data.nextBefore))))throw Error();
      if(!more)calculationsList.replaceChildren();
      data.calculations.forEach(q=>{const card=renderCalculation(q,true);calculationsList.append(card);openReturnedPayment(card,'calculation',q.number);});
      calculationsBefore=data.nextBefore;calculationsLoaded=true;
      calculationsMore.hidden=!calculationsBefore;
      calculationsStatus.textContent=calculationsList.children.length?'':'У вас пока нет расчётных заказов.';
    }catch{
      if(current===calculationsGeneration){calculationsStatus.textContent='Не удалось загрузить заявки. Повторите попытку.';calculationsRetry.hidden=false;}
    }finally{
      if(current===calculationsGeneration){calculationsBusy=false;calculationsRefresh.disabled=false;}
    }
  }
  calculationsRefresh?.addEventListener('click',()=>loadCalculations());
  calculationsMore?.addEventListener('click',()=>loadCalculations(true));
  calculationsRetry?.addEventListener('click',()=>loadCalculations(calculationsRetryMore));
  ordersRefresh?.addEventListener('click',()=>loadOrders());
  ordersMore.addEventListener('click',()=>loadOrders(true));
  ordersRetry.addEventListener('click',()=>loadOrders(ordersLoaded&&!!nextBefore));
  window.addEventListener('beforeunload', event => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  });
  // Do not retain a visible identity in back/forward cache.
  window.addEventListener('pagehide', () => { generation++; pending = false; resetConsent(); hideAccount(); });
  window.addEventListener('pageshow', event => {
    if(event.persisted)refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !loggingOut && !profileBusy) {
      // Switching to webmail must not discard an active one-time code challenge.
      if(!gate.hidden&&emailForm&&!emailForm.hidden&&(emailChallenge||emailBusy))return;
      if (dirty) { profileStatus('Есть несохранённые изменения. Сохранение снова проверит серверную сессию.'); return; }
      refresh();
    }
  });
  refresh(true);
})();
