(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const state = { connected:false, writes:false, currency:'IRT', customer:null, balance:null, page:1, query:'', hasMore:false, draft:null, preview:null, mapping:null, previewBusy:false, importBusy:false, customerBusy:false, creditBusy:false };
  let companyBusy = false;
  let pending = null, searchVersion = 0, detailVersion = 0, searchController = null;
  let active = 0;
  const busy = new Map();
  try { pending = JSON.parse(sessionStorage.getItem('afrand.faraz.pendingWallet') || 'null'); } catch { /* storage unavailable */ }
  if (pending && (!pending.payload || !pending.customer || !/^[a-f0-9]{32}$/.test(pending.payload.request_id))) pending = null;
  const unit = currency => currency === 'IRR' ? 'ریال' : 'تومان';
  const money = (amount,currency=state.currency) => `${Number(amount).toLocaleString('fa-IR')} ${unit(currency)}`;
  const name = customer => customer ? [customer.first_name,customer.last_name].filter(Boolean).join(' ') || customer.name || 'مشتری' : '';
  function message(text,kind='info') { const box=$('#view-import').hidden?$('#global-message'):$('#import-feedback'); box.textContent=text; box.className=`message ${kind}`; box.hidden=false; if(kind==='error') { box.tabIndex=-1; box.focus(); } }
  function progress(controls) {
    active++; $('#request-progress').hidden=false;
    controls.filter(Boolean).forEach(control => { busy.set(control,(busy.get(control)||0)+1); control.classList.add('is-loading'); control.setAttribute('aria-busy','true'); });
    return () => { active--; $('#request-progress').hidden=active===0; controls.filter(Boolean).forEach(control=> { const count=busy.get(control)-1; if(count) busy.set(control,count); else { busy.delete(control); control.classList.remove('is-loading'); control.removeAttribute('aria-busy'); } }); };
  }
  async function api(url,options={},controls=[]) {
    const controller=new AbortController(); const external=options.signal;
    const abort=()=>controller.abort(); external?.addEventListener('abort',abort,{once:true}); if(external?.aborted) controller.abort();
    let timedOut=false;
    const timer=setTimeout(()=>{ timedOut=true; controller.abort(); }, options.method ? 40000 : 12000);
    const done=progress(controls);
    try {
      const response=await fetch(url,{...options,signal:controller.signal});
      const data=await response.json();
      if(!response.ok) { if(response.status===401 && data.category==='authentication') location.assign('/login'); const error=new Error(data.error||'درخواست انجام نشد.'); error.status=response.status; error.state=data.state; throw error; }
      return data;
    } catch(error) {
      if(error.name==='AbortError' && external?.aborted && !timedOut) throw error;
      if(error.status) throw error;
      const reason=timedOut?'مهلت دریافت پاسخ تمام شد.':'ارتباط یا دریافت پاسخ کامل نشد.';
      if(url==='/api/customers' && options.method==='POST') throw new Error(`${reason} نتیجهٔ ساخت مشتری نامشخص است؛ ممکن است حساب ساخته شده باشد. ابتدا همان موبایل را جست‌وجو کنید؛ ثبت خودکار تکرار نشد.`);
      if(url.startsWith('/api/wallet/') || url==='/api/import/commit') throw new Error(`${reason} نتیجهٔ واریز قبلی را بررسی کنید؛ واریز تازه تکرار نکنید.`);
      if(options.method==='PUT') throw new Error(`${reason} نتیجهٔ تغییر شرکت نامشخص است؛ مشتری را دوباره انتخاب کنید و شرکت ثبت‌شده را بررسی کنید.`);
      throw new Error(`${reason} خواندن اطلاعات انجام نشد؛ اتصال را بررسی کنید و دوباره تلاش کنید.`);
    } finally { clearTimeout(timer); external?.removeEventListener('abort',abort); done(); }
  }
  const post=(url,data,controls)=>api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},controls);
  function confirmAction(title,description,action) {
    const dialog=$('#confirm-dialog'); if(dialog.open) return Promise.resolve(false);
    $('#confirm-title').textContent=title; $('#confirm-description').textContent=description; $('#confirm-accept').textContent=action; dialog.returnValue='';
    return new Promise(resolve=>{ dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'),{once:true}); dialog.showModal(); });
  }
  function refresh() {
    $('#save-company').disabled=!state.writes||!state.customer||companyBusy||state.importBusy||Boolean(pending);
    $('#save-customer-button').disabled=!state.writes||state.customerBusy||Boolean(pending);
    $('#submit-credit').disabled=!state.writes||!state.customer||state.balance===null||state.customerBusy||state.creditBusy||Boolean(pending);
    $('#commit-import').disabled=!state.writes||!state.draft||state.previewBusy||state.importBusy||Boolean(pending);
    $('#manual-controls').inert=Boolean(pending)||state.importBusy||state.customerBusy;
    $('#import-form').inert=state.importBusy||state.previewBusy||Boolean(pending);
    $('#mapping-form').inert=state.importBusy||state.previewBusy||Boolean(pending);
    $('#edit-mapping').disabled=state.importBusy;
    $('#import-cashback-percent').disabled=state.importBusy||state.previewBusy||Boolean(pending);
    $('#amount-mode').disabled=state.importBusy||state.previewBusy||Boolean(pending);
    $('#fixed-amount').disabled=state.importBusy||state.previewBusy||Boolean(pending);
    $('#preview-file').disabled=state.importBusy||state.previewBusy||Boolean(pending);
    $('#pending-credit').hidden=!pending;
    $('#retry-credit').disabled=!state.writes||state.creditBusy;
  }
  async function loadStatus() {
    const button=$('#refresh-connection'); if(button.disabled) return; button.disabled=true;
    state.connected=false; state.writes=false; refresh();
    const badge=$('#connection-state'); badge.textContent='در حال بررسی اتصال…'; badge.className='connection';
    try {
      const data=await api('/api/status',{},[button]); state.connected=data.connected; state.writes=data.writes_enabled; state.currency=data.currency;
      badge.textContent=state.writes?'کیف پول متصل · واریز فعال':'کیف پول متصل · فقط خواندنی'; badge.className='connection ok';
      $$('.currency-label').forEach(label=>label.textContent=unit(state.currency));
    } catch(error) { badge.textContent='اتصال کیف پول ناموفق'; badge.className='connection bad'; message(error.message,'error'); }
    finally { button.disabled=false; refresh(); }
  }
  $('#refresh-connection').addEventListener('click',loadStatus);
  function renderCustomers(customers,append=false) {
    const box=$('#customer-results'); if(!append) box.replaceChildren();
    if(!customers.length && !append) { box.textContent='مشتری پیدا نشد؛ می‌توانید مشتری جدید بسازید.'; return; }
    customers.forEach(customer=>{ const row=document.createElement('div'); row.className='result-option'; const info=document.createElement('div'); const title=document.createElement('b'); title.textContent=name(customer); const phone=document.createElement('small'); phone.textContent=`${customer.phone||`شناسهٔ وردپرس: ${customer.id}`} · شرکت: ${customer.company||'ثبت نشده'}`; info.append(title,phone); const button=document.createElement('button'); button.type='button'; button.className='btn btn-secondary'; button.textContent='انتخاب'; button.addEventListener('click',()=>selectCustomer(customer)); row.append(info,button); box.append(row); });
  }
  $('#customer-search-form').addEventListener('submit',async event=>{
    event.preventDefault(); searchController?.abort(); searchController=new AbortController(); const controller=searchController; const version=++searchVersion;
    const q=$('#customer-query').value.trim(); if(q.length<2) return message('نام یا موبایل مشتری را وارد کنید.','error');
    const button=event.currentTarget.querySelector('button'); $('#customer-results').textContent='در حال جست‌وجو…'; $('#load-more-customers').hidden=true; $('#global-message').hidden=true;
    try { const data=await api(`/api/customers?q=${encodeURIComponent(q)}`,{signal:controller.signal},[button]); if(version!==searchVersion) return; state.query=q; state.page=data.page; state.hasMore=data.has_more; renderCustomers(data.customers); $('#load-more-customers').hidden=!state.hasMore; }
    catch(error) { if(version===searchVersion && error.name!=='AbortError') { $('#customer-results').textContent='جست‌وجو انجام نشد؛ دوباره تلاش کنید.'; message(error.message,'error'); } }
  });
  $('#load-more-customers').addEventListener('click',async()=>{
    const button=$('#load-more-customers'); if(button.disabled||!state.hasMore) return; button.disabled=true; const version=searchVersion;
    try { const data=await api(`/api/customers?q=${encodeURIComponent(state.query)}&page=${state.page+1}`,{},[button]); if(version!==searchVersion) return; state.page=data.page; state.hasMore=data.has_more; renderCustomers(data.customers,true); button.hidden=!state.hasMore; }
    catch(error) { message(error.message,'error'); } finally { button.disabled=false; }
  });
  async function selectCustomer(customer,confirmation='') {
    if(pending||state.importBusy) return;
    if(!confirmation) $('#global-message').hidden=true;
    state.customer=customer; state.balance=null; $('#company-form').hidden=true; const version=++detailVersion;
    $('#credit-customer').textContent=`واریز برای ${name(customer)} · ${customer.phone||`شناسهٔ ${customer.id}`}`;
    $('#new-customer-panel').hidden=true; $('#credit-card').hidden=false; $('#credit-result').hidden=true;
    const box=$('#selected-customer'); box.replaceChildren(); const title=document.createElement('h2'); title.textContent=name(customer); const phone=document.createElement('p'); phone.className='customer-contact'; phone.textContent=customer.phone||`شناسهٔ ${customer.id}`; box.append(title,phone);
    $('#wallet-balance').textContent='در حال دریافت…'; $('#balance-caption').textContent='موجودی از وردپرس خوانده می‌شود.'; $('#wallet-history').hidden=true; refresh();
    try { const data=await api(`/api/customers/${customer.id}`,{},[$('#wallet-balance')]); if(version!==detailVersion) return false; state.customer=data.customer; $('#company-form').hidden=false; $('#customer-company').value=data.customer.company||''; state.balance=data.wallet.balance; $('#wallet-balance').textContent=money(data.wallet.balance,data.wallet.currency); if(data.wallet.history_error) $('#wallet-transactions').textContent='خواندن سابقه انجام نشد؛ مشتری را دوباره انتخاب کنید.'; else renderTransactions(data.wallet.transactions); $('#wallet-history').hidden=false; if(confirmation) message(confirmation,'success'); return true; }
    catch(error) { if(version===detailVersion) { state.balance=null; $('#wallet-balance').textContent='—'; $('#balance-caption').textContent='موجودی دریافت نشد؛ مشتری را دوباره انتخاب کنید.'; message(`${confirmation?confirmation+' ':''}اطلاعات کیف پول دریافت نشد؛ برای تلاش دوباره دکمهٔ «انتخاب» همین مشتری را بزنید. ${error.message}`,'error'); } return false; }
    finally { refresh(); }
  }
  $('#company-form').addEventListener('submit',async event=>{
    event.preventDefault(); if(!state.writes||!state.customer||companyBusy||state.importBusy||pending) return;
    const customer=state.customer, company=$('#customer-company').value.trim();
    if(!await confirmAction('ویرایش شرکت',`شرکت «${name(customer)}» از «${customer.company||'خالی'}» به «${company||'خالی'}» تغییر کند؟`,'ثبت تغییر شرکت')) return;
    companyBusy=true; refresh();
    try { const data=await api(`/api/customers/${customer.id}/company`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({company,expected_company:customer.company||'',confirm:true})},[$('#save-company')]); if(state.customer?.id===customer.id) { state.customer=data.customer; $('#customer-company').value=data.customer.company||''; } message('شرکت در اطلاعات صورتحساب مشتری ذخیره شد.','success'); }
    catch(error) { message(error.message,'error'); }
    finally { companyBusy=false; refresh(); }
  });
  function renderTransactions(rows) {
    const box=$('#wallet-transactions'); box.replaceChildren(); if(!rows.length) { box.textContent='هنوز تراکنشی ثبت نشده است.'; return; }
    rows.forEach(row=>{
      const item=document.createElement('div'); item.className='wallet-transaction';
      const amount=document.createElement('b'); amount.className=row.type;
      amount.textContent=`${row.type==='credit'?'＋ واریز':'− برداشت'} ${money(row.amount,row.currency)}`;
      const info=document.createElement('small'); info.textContent=`تراکنش ${row.transaction_id} · ${row.date}`;
      const note=document.createElement('small'); note.textContent=(row.details||'').replace(/\s*\[AFRAND:[a-f0-9]{64}\]/g,'');
      item.append(amount,info,note);
      if(row.used_amount!==undefined) {
        const usage=document.createElement('small');
        usage.textContent='مصرف‌شده: '+money(row.used_amount,row.currency)
          +(row.status ? ' · وضعیت: '+({active:'فعال',expired:'منقضی',used:'مصرف‌شده'}[row.status]||row.status) : '')
          +(row.expires_at ? ' · انقضا: '+row.expires_at : '');
        item.append(usage);
      }
      box.append(item);
    });
  }
  $('#show-new-customer').addEventListener('click',()=>{ $('#new-customer-panel').hidden=false; $('#new-customer-form [name=first_name]').focus(); });
  $('#cancel-new-customer').addEventListener('click',()=>$('#new-customer-panel').hidden=true);
  $('#new-customer-form').addEventListener('submit',async event=>{
    event.preventDefault(); if(!state.writes||state.customerBusy||pending) return;
    const customer=Object.fromEntries(new FormData(event.currentTarget));
    if(!await confirmAction('ثبت مشتری',`حساب «${name(customer)}» با موبایل ${customer.phone} در وردپرس ثبت یا انتخاب می‌شود. ایمیل لازم نیست.`, 'ثبت مشتری')) return;
    state.customerBusy=true; refresh();
    try { const result=await post('/api/customers',{...customer,confirm:true},[$('#save-customer-button')]); renderCustomers([result.customer]); const confirmation=result.replayed?'حساب موجود انتخاب شد؛ مشتری تکراری ساخته نشد.':'مشتری در وردپرس ساخته شد.'; message(confirmation,'success'); $('#new-customer-form').reset(); await selectCustomer(result.customer,confirmation); }
    catch(error) { message(error.message, 'error'); }
    finally { state.customerBusy=false; refresh(); }
  });
  function formatAmountText(text) {
    const value=String(text).replace(/[۰-۹٠-٩]/g,digit=>'۰۱۲۳۴۵۶۷۸۹'.includes(digit)?'۰۱۲۳۴۵۶۷۸۹'.indexOf(digit):'٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).replaceAll('٬',',');
    // Keep invalid signs/decimals visible so validation cannot change their meaning.
    if(!/^[\d,]*$/.test(value)) return value;
    return value.replaceAll(',','').replace(/\B(?=(\d{3})+(?!\d))/g,',');
  }
  function formatAmountInput(input) {
    const start=input.selectionStart, end=input.selectionEnd, direction=input.selectionDirection;
    const original=input.value, formatted=formatAmountText(original);
    if(original===formatted) return;
    const position=offset=>{
      const digits=original.slice(0,offset).replace(/[,٬]/g,'').length;
      if(!digits) return 0;
      let count=0;
      for(let i=0;i<formatted.length;i++) if(formatted[i]!==',' && ++count===digits) return i+1;
      return formatted.length;
    };
    input.value=formatted;
    if(start!==null) input.setSelectionRange(position(start),position(end),direction);
  }
  ['credit-amount','fixed-amount'].forEach(id=>{
    const input=$('#'+id);
    input.addEventListener('input',event=>{ if(!event.isComposing) formatAmountInput(input); });
    input.addEventListener('compositionend',()=>{ formatAmountInput(input); input.dispatchEvent(new Event('input',{bubbles:true})); });
    input.addEventListener('beforeinput',event=>{
      const cursor=input.selectionStart;
      if(event.isComposing||cursor!==input.selectionEnd) return;
      // A separator should not trap Backspace/Delete at the same position.
      if(event.inputType==='deleteContentBackward' && input.value[cursor-1]===',') input.setSelectionRange(Math.max(0,cursor-2),cursor);
      if(event.inputType==='deleteContentForward' && input.value[cursor]===',') input.setSelectionRange(cursor,Math.min(input.value.length,cursor+2));
    });
  });
  function parseAmount(text) {
    let value=text.replace(/[۰-۹٠-٩]/g,digit=>'۰۱۲۳۴۵۶۷۸۹'.includes(digit)?'۰۱۲۳۴۵۶۷۸۹'.indexOf(digit):'٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).trim().replaceAll('٬',',');
    if(value.includes(',')) { if(!/^\d{1,3}(,\d{3})+$/.test(value)) throw new Error('مبلغ را با جداکنندهٔ صحیح وارد کنید؛ مثلاً ۱۰۰٬۰۰۰.'); value=value.replaceAll(',',''); }
    if(!/^\d+$/.test(value)||Number(value)<=0||Number(value)>100000000) throw new Error('مبلغ باید عدد صحیح مثبت و حداکثر ۱۰۰ میلیون باشد.');
    return String(Number(value));
  }
  function parseExpiry(text) {
    const value=String(text||'').replace(/[۰-۹٠-٩]/g,digit=>'۰۱۲۳۴۵۶۷۸۹'.includes(digit)?'۰۱۲۳۴۵۶۷۸۹'.indexOf(digit):'٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).trim();
    if(!value) return 0;
    if(!/^\d+$/.test(value)) throw new Error('انقضای شارژ باید تعداد روز، بدون اعشار باشد؛ خالی یعنی بدون انقضا.');
    const days=Number(value);
    if(days>3650) throw new Error('انقضای شارژ حداکثر ۳۶۵۰ روز است.');
    return days;
  }
  function expiryLabel(days) { return days?`${Number(days).toLocaleString('fa-IR')} روز`:'بدون انقضا'; }
  function parsePercent(text) {
    const value=String(text).replace(/[۰-۹٠-٩]/g,digit=>'۰۱۲۳۴۵۶۷۸۹'.includes(digit)?'۰۱۲۳۴۵۶۷۸۹'.indexOf(digit):'٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).trim().replaceAll('٫','.');
    if(!/^\d{1,3}(\.\d{1,2})?$/.test(value)||Number(value)<=0||Number(value)>100) throw new Error('درصد کش‌بک باید بیشتر از صفر و حداکثر ۱۰۰، با حداکثر دو رقم اعشار باشد.');
    return String(Number(value));
  }
  function cashbackValues() {
    const purchase=parseAmount($('#credit-amount').value),percent=parsePercent($('#cashback-percent').value);
    const basisPoints=Math.round(Number(percent)*100);
    const amount=Math.floor(Number(purchase)*basisPoints/10000);
    if(amount<1) throw new Error('کش‌بک این خرید کمتر از یک واحد پول است؛ مبلغ خرید یا درصد را افزایش دهید.');
    return {purchase,percent,amount};
  }
  function updateCashback() {
    try { const v=cashbackValues(); $('#cashback-summary').textContent=`خرید ${money(v.purchase)} × ${v.percent}٪ = ${money(v.amount)} کش‌بک واریزی`; }
    catch(error) { $('#cashback-summary').textContent=$('#credit-amount').value?error.message:'مبلغ خرید را وارد کنید تا کش‌بک محاسبه شود.'; }
  }
  ['credit-amount','cashback-percent'].forEach(id=>$('#'+id).addEventListener('input',updateCashback));
  $('#credit-form').addEventListener('submit',async event=>{
    event.preventDefault(); if(!state.writes||!state.customer||state.balance===null||state.customerBusy||pending||state.creditBusy) return;
    let values,expiry; try { values=cashbackValues(); expiry=parseExpiry($('#credit-expiry').value); } catch(error) { return message(error.message,'error'); }
    const customer=state.customer;
    const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
    const payload={request_id:requestId,customer_id:customer.id,purchase_amount:values.purchase,cashback_percent:values.percent,currency:state.currency,note:$('#credit-note').value.trim(),confirm:true};
    if(expiry) payload.expiry_days=expiry;
    if(!await confirmAction('تأیید مبلغ خرید کاربر',`مبلغ خرید: ${money(values.purchase)}؛ کش‌بک: ${values.percent}٪؛ فقط ${money(values.amount)} به کیف پول «${name(customer)}» با موبایل ${customer.phone||'ثبت‌نشده'} واریز می‌شود. انقضای شارژ: ${expiryLabel(expiry)}.${payload.note?` عنوان تراکنش: ${payload.note}`:''}`, 'تأیید و ثبت مبلغ خرید')) return;
    pending={payload,customer};
    if (!savePending()) { pending=null; refresh(); return message('ذخیرهٔ شناسهٔ واریز در مرورگر ممکن نیست. دسترسی ذخیره‌سازی مرورگر را فعال کنید و دوباره تلاش کنید؛ مبلغ واریز نشد.','error'); }
    await sendCredit(false);
  });
  function savePending() { try { if(pending) sessionStorage.setItem('afrand.faraz.pendingWallet',JSON.stringify(pending)); else sessionStorage.removeItem('afrand.faraz.pendingWallet'); } catch { refresh(); return false; } refresh(); return true; }
  async function sendCredit(recover=true) {
    if(!pending||state.creditBusy||!state.writes) return;
    state.creditBusy=true; refresh(); $('#global-message').hidden=true;
    try {
      let result;
      if(recover) { try { result=await api(`/api/wallet/operations/${pending.payload.request_id}`,{},[$('#retry-credit')]); } catch(error) { if(error.status!==404) throw error; } }
      if(!result) result=await post('/api/wallet/credits',pending.payload,[$('#submit-credit'),$('#retry-credit')]);
      const customer=pending.customer; const requestedExpiry=Number(pending.payload.expiry_days||0); pending=null; savePending();
      const box=$('#credit-result'); box.replaceChildren(); const text=document.createElement('p'); const expiryDays=Number(result.expiry_days??requestedExpiry); text.textContent=`${money(result.amount,result.currency)} ${result.replayed?'مبلغ خرید قبلاً ثبت شده است؛ دوباره واریز نشد':'کش‌بک خرید به کیف پول واریز شد'}. انقضای شارژ: ${expiryLabel(expiryDays)}. شناسهٔ تراکنش وردپرس: ${result.transaction_id}`; box.append(text);
      $('#credit-form').reset(); updateCashback(); await selectCustomer(customer); box.hidden=false;
    } catch(error) { if(error.state==='rejected'||error.status===400) { pending=null; savePending(); } message(error.message,'error'); }
    finally { state.creditBusy=false; refresh(); }
  }
  $('#retry-credit').addEventListener('click',()=>sendCredit(true));
  $$('.tab').forEach((tab,index)=>{ tab.addEventListener('click',()=>{ $$('.tab').forEach(item=>{ const selected=item===tab; item.classList.toggle('active',selected); item.setAttribute('aria-selected',String(selected)); item.tabIndex=selected?0:-1; }); $$('.view').forEach(view=>{ const selected=view.id===`view-${tab.dataset.view}`; view.classList.toggle('active',selected); view.hidden=!selected; }); }); tab.addEventListener('keydown',event=>{ if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return; event.preventDefault(); const tabs=$$('.tab'); const next=event.key==='Home'?0:event.key==='End'?1:1-index; tabs[next].click(); tabs[next].focus(); }); });
  $('#excel-file').addEventListener('change',()=>{ $('#selected-file-name').textContent=$('#excel-file').files[0]?.name||'هنوز فایلی انتخاب نشده'; updateImportMode(); });
  $('#import-cashback-percent').addEventListener('input',updateImportMode);
  $('#import-currency').addEventListener('change',updateImportMode);
  $('#import-form').addEventListener('submit',event=>{ event.preventDefault(); previewFile(); });
  function showImportMode() {
    const fixed=$('#amount-mode').value==='fixed';
    $('#fixed-amount-field').hidden=!fixed;
    $('#import-currency-field').hidden=fixed;
    const percent=$('#import-cashback-percent'); percent.hidden=fixed; percent.required=!fixed;
    document.querySelector('label[for="import-cashback-percent"]').hidden=fixed;
    percent.nextElementSibling.hidden=fixed;
    $('#fixed-amount').required=fixed;
    $('#import-mode-help').textContent=fixed?'کل مبلغ تعیین‌شده به کیف پول هر مشتری معتبر اضافه می‌شود؛ مبلغ خرید فایل و درصد کش‌بک استفاده نمی‌شوند.':'درصدی از مبلغ خرید هر ردیف به کیف پول همان مشتری واریز می‌شود.';
    $('#import-columns-help').textContent=fixed?'فقط نام، موبایل و شرکت کافی است؛ مبلغ شارژ را در فرم تعیین کنید.':'مبلغ خرید را در ستون چهارم و شماره سند اجباری را در ستون پنجم بنویسید.';
    $('#purchase-column').hidden=fixed;
    $('#reference-column').hidden=fixed;
    $('#reference-help').hidden=fixed;
    $('#fixed-import-help').hidden=!fixed;
    $('#import-template-link').href='/template.xlsx?amount_mode='+(fixed?'fixed':'excel');
    $('#import-sample-link').href='/demo.xlsx?amount_mode='+(fixed?'fixed':'excel');
  }
  function restoreImportOptions(preview) {
    $('#amount-mode').value=preview.amount_mode==='fixed'?'fixed':'excel';
    $('#fixed-amount').value=preview.amount_mode==='fixed'?formatAmountText(preview.fixed_amount):'';
    $('#import-cashback-percent').value=preview.amount_mode==='fixed'?'5':preview.cashback_percent;
    $('#import-currency').value=preview.source_currency||preview.currency;
    $('#import-expiry').value=preview.expiry_days?String(preview.expiry_days):'';
    showImportMode();
  }
  function updateImportMode() {
    showImportMode();
    state.draft=null; state.preview=null; state.mapping=null; $('#import-preview').hidden=true; $('#column-mapping').hidden=true; $('#import-result').hidden=true; $('#import-feedback').hidden=true; refresh();
  }
  $('#amount-mode').addEventListener('change',updateImportMode);
  $('#fixed-amount').addEventListener('input',updateImportMode);
  $('#import-expiry').addEventListener('input',updateImportMode);
  async function previewFile(mapping,header) {
    if(state.previewBusy||state.importBusy||pending) return;
    const file=$('#excel-file').files[0]; if(!file) return message('فایل اکسل را انتخاب کنید.','error');
    let percent=0,expiry=0; try { if($('#amount-mode').value==='fixed') parseAmount($('#fixed-amount').value); else percent=parsePercent($('#import-cashback-percent').value); expiry=parseExpiry($('#import-expiry').value); } catch(error) { return message(error.message,'error'); }
    $('#import-feedback').hidden=true; $('#global-message').hidden=true;
    state.previewBusy=true; state.draft=null; state.preview=null; $('#import-preview').hidden=true; $('#excel-file').disabled=true; refresh();
    const form=new FormData(); form.append('file',file); form.append('cashback_percent',percent); form.append('amount_mode',$('#amount-mode').value); form.append('fixed_amount',$('#amount-mode').value==='fixed'?parseAmount($('#fixed-amount').value):''); if(expiry) form.append('expiry_days',String(expiry)); if(mapping) { form.append('mapping',JSON.stringify(mapping)); form.append('header_row',String(header)); }
    if($('#amount-mode').value==='excel') form.append('source_currency',$('#import-currency').value);
    try { const data=await api('/api/import/preview',{method:'POST',body:form},[$('#preview-file'),$('#mapping-form button')]); state.mapping=data; $('#edit-mapping').hidden=false; savedImports(); $('#import-result').hidden=true; if(data.mapping_required) { renderMapping(data); return; } state.preview=data; state.draft=data.valid_count?data.draft_id:null; $('#column-mapping').hidden=true; $('#only-errors').checked=false; renderPreview(); $('#preview-file-name').textContent=file.name; $('#import-preview').hidden=false; }
    catch(error) { message(error.message,'error'); }
    finally { state.previewBusy=false; $('#excel-file').disabled=false; refresh(); }
  }
  function renderMapping(data) {
    $('#column-mapping').hidden=false; const select=$('#header-row'); select.replaceChildren(); select.append(new Option('بدون هدر',0)); data.header_candidates.forEach(row=>{ const option=new Option(`ردیف ${row.row}: ${row.values.filter(Boolean).slice(0,4).join(' / ')}`,row.row); select.append(option); }); select.value=String(data.header_row); mappingFields(data.headers,data.mapping);
  }
  function mappingFields(headers,mapping={}) { const box=$('#mapping-fields'); box.replaceChildren(); state.mapping.fields.forEach(field=>{ const label=document.createElement('label'); label.textContent=field.label+(field.required?' *':' (اختیاری)'); const select=document.createElement('select'); select.className='control'; select.name=field.key; select.required=field.required; select.append(new Option('انتخاب ستون…','')); headers.forEach((title,index)=>select.append(new Option(`${index+1}. ${title||'بدون عنوان'}`,index))); select.value=mapping[field.key]===undefined?'':String(mapping[field.key]); label.append(select); box.append(label); }); }
  $('#header-row').addEventListener('change',()=>mappingFields(($('#header-row').value==='0'?['customer_name','phone','company','amount']:state.mapping.header_candidates.find(row=>String(row.row)===$('#header-row').value).values)));
  $('#mapping-form').addEventListener('submit',event=>{ event.preventDefault(); const mapping={}; for(const [key,value] of new FormData(event.currentTarget)) if(value!=='') mapping[key]=Number(value); if(new Set(Object.values(mapping)).size!==Object.values(mapping).length) return message('هر ستون را فقط به یک مورد اختصاص دهید.','error'); previewFile(mapping,Number($('#header-row').value)); });
  $('#edit-mapping').addEventListener('click',()=>{ state.draft=null; $('#import-preview').hidden=true; renderMapping(state.mapping); refresh(); });
  $('#only-errors').addEventListener('change',renderPreview);
  async function savedImports() {
    try { const data=await api('/api/imports'); const box=$('#saved-imports'); box.replaceChildren();
      data.imports.forEach(item=>{ const button=document.createElement('button'); button.className='btn btn-secondary'; button.type='button'; button.textContent=`${item.created_at} · ${item.draft_id.slice(0,8)} · ${item.confirmed?'اجرا تأیید شده':'پیش‌نمایش'}`;
        button.addEventListener('click',async()=>{ if(state.importBusy||state.previewBusy||pending) return; state.previewBusy=true; refresh(); try { const saved=await api(`/api/import/${item.draft_id}`); state.preview=saved.preview; state.draft=saved.preview.valid_count?item.draft_id:null; state.mapping=null; $('#column-mapping').hidden=true; $('#import-result').hidden=true; $('#edit-mapping').hidden=true; $('#only-errors').checked=false; $('#preview-file-name').textContent=`فایل ذخیره‌شده ${item.draft_id.slice(0,8)}`; restoreImportOptions(saved.preview); renderPreview(); $('#import-preview').hidden=false; message(`${saved.results.length} نتیجه ذخیره شده؛ ${saved.done?'همه سندهای معتبر پردازش شده‌اند؛ بررسی مجدد واریز اضافه نمی‌سازد.':'ادامه با تأیید شما انجام می‌شود.'}`); } catch(error) { message(error.message,'error'); } finally { state.previewBusy=false; refresh(); } }); box.append(button); });
    } catch(error) { message(error.message,'error'); }
  }
  $('#refresh-imports').addEventListener('click',savedImports);
  async function commitDraft(draft,total) {
    const saved=await api(`/api/import/${draft}`);
    let offset=saved.next_offset;
    while(offset<total) {
      $('#commit-import').textContent=`در حال بررسی ${Math.min(offset+1,total).toLocaleString('fa-IR')} از ${total.toLocaleString('fa-IR')}…`;
      const batch=await post('/api/import/commit',{draft_id:draft,offset,confirm:true},[$('#commit-import')]);
      if(batch.done) break;
      if(!Number.isInteger(batch.next_offset)||batch.next_offset<=offset) throw new Error('پیشرفت فایل دریافت نشد؛ نتیجه فایل ذخیره‌شده را دوباره بررسی کنید.');
      offset=batch.next_offset;
    }
    const final=await api(`/api/import/${draft}`), results=final.results;
    return {results,created:results.filter(row=>row.transaction_id&&!row.replayed).length,replayed:results.filter(row=>row.transaction_id&&row.replayed).length,needs_review:results.filter(row=>!row.transaction_id).length};
  }
  function renderPreview() {
    const data=state.preview; if(!data) return;
    const fixed=data.amount_mode==='fixed';
    const skipped=data.skipped_rows||[];
    $('#import-confirm-total').textContent=`جمع واریز ${data.valid_count.toLocaleString('fa-IR')} ردیف معتبر: ${money(data.total,data.currency)}`;
    const summary=$('#preview-summary'); summary.replaceChildren(); (fixed ? [[`${data.valid_count} واریز معتبر`,'ok'],[`${data.invalid_count} ردیف نامعتبر`,'bad'],[`شارژ مستقیم: ${money(data.total,data.currency)}`,'ok'],[`انقضای شارژ: ${expiryLabel(data.expiry_days)}`,'ok']] : [[`${data.valid_count.toLocaleString('fa-IR')} واریز معتبر`,'ok'],[`${data.invalid_count.toLocaleString('fa-IR')} ردیف نیازمند اصلاح`,'bad'],[`جمع خرید: ${money(data.purchase_total,data.currency)}`,'ok'],[`${data.cashback_percent}٪ کش‌بک؛ جمع واریز: ${money(data.total,data.currency)}`,'ok'],[`انقضای شارژ: ${expiryLabel(data.expiry_days)}`,'ok']]).forEach(([text,kind])=>{ const chip=document.createElement('span'); chip.className=`summary-chip ${kind}`; chip.textContent=text; summary.append(chip); });
    if(skipped.length) { const chip=document.createElement('span'); chip.className='summary-chip'; chip.textContent=`${skipped.length.toLocaleString('fa-IR')} ردیف با موبایل تکراری؛ بدون واریز اضافه`; summary.append(chip); }
    const body=$('#preview-rows'); body.replaceChildren(); [...data.valid_rows,...data.invalid_rows,...skipped].sort((a,b)=>a.row_number-b.row_number).filter(row=>!$('#only-errors').checked||row.errors.length||row.skip_reason).forEach(row=>{ const tr=document.createElement('tr'); [row.row_number,[row.reference,row.date].filter(Boolean).join(' / '),`${row.customer_name} · ${row.phone}`,row.company||'—',row.customer_id?(row.existing_company||'ثبت نشده'):'مشتری جدید',row.purchase_amount?money(row.purchase_amount,row.currency):'—',row.amount_mode==='fixed'?'شارژ مستقیم':row.cashback_percent?`${row.cashback_percent}٪`:'—',row.amount?money(row.amount,row.currency):'—',row.note||'—',row.skip_reason||(row.errors.length?row.errors.join('، '):[row.customer_action,row.company_notice].filter(Boolean).join(' · '))].forEach(text=>{ const cell=document.createElement('td'); cell.textContent=String(text??''); tr.append(cell); }); body.append(tr); });
  }
  $('#commit-import').addEventListener('click',async()=>{
    if(!state.draft||!state.writes||state.importBusy||pending) return;
    const data=state.preview, draft=state.draft;
    const expiryText=` انقضای هر شارژ: ${expiryLabel(data.expiry_days)}.`;
    if(!await confirmAction('تأیید واریزهای اکسل',(data.amount_mode==='fixed' ? `شارژ مستقیم ${data.valid_count} نفر؛ هر نفر ${money(data.fixed_amount,data.currency)}؛ جمع ${money(data.total,data.currency)}. کش‌بک محاسبه نمی‌شود.${expiryText}` : `${data.valid_count.toLocaleString('fa-IR')} خرید با جمع ${money(data.purchase_total,data.currency)} و کش‌بک ${data.cashback_percent}٪؛ فقط جمع ${money(data.total,data.currency)} ثبت می‌شود.${expiryText} مشتریان جدید ساخته می‌شوند؛ ردیف‌های خطادار واریز نمی‌شوند.`), 'ثبت واریزهای معتبر')) return;
    if(state.draft!==draft||!state.writes||state.importBusy||pending) return;
    state.importBusy=true; refresh();
    try { const result=await commitDraft(draft,data.valid_count); const box=$('#import-result'); box.replaceChildren(); const summary=document.createElement('p'); summary.textContent=`واریز تازه: ${result.created} · قبلاً واریز شده: ${result.replayed} · نیازمند بررسی: ${result.needs_review}`; box.append(summary); result.results.forEach(row=>{ const item=document.createElement('p'); item.textContent=`سند ${row.reference}: ${row.error||`تراکنش ${row.transaction_id} · ${row.replayed?'بدون واریز دوباره':'واریز شد'}`}`; box.append(item); }); [...data.invalid_rows,...(data.skipped_rows||[]).map(row=>({...row,errors:[row.skip_reason]}))].forEach(row=>{ const item=document.createElement('p'); item.textContent=`ردیف ${row.row_number} · واریز نشد: ${row.errors.join('، ')}`; box.append(item); }); box.hidden=false; box.className=`card result-box ${result.needs_review?'':'success'}`; if(!result.needs_review) { state.draft=null; $('#import-preview').hidden=true; } }
    catch(error) { message(`${error.message} برای ادامهٔ همین نوبت از «ادامهٔ فایل‌های قبلی» استفاده کنید؛ نتیجهٔ ردیف‌های قبلی بررسی می‌شود تا واریز اضافه انجام نشود.`,'error'); }
    finally { savedImports(); state.importBusy=false; $('#commit-import').textContent='تأیید واریزهای معتبر'; refresh(); }
  });
  refresh(); loadStatus(); savedImports();
})();
