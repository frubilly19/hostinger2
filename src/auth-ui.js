let authReturn='account',authSubmitting=false;
function customerAuthPage(mode='login',destination='account'){engineRequest++;authReturn=['account','report','rules','admin'].includes(destination)?destination:'account';const signup=mode==='signup',recover=mode==='recover',password=mode==='password';const title=signup?'Create your Adspilot account':recover?'Reset your password':password?'Choose a new password':'Welcome back to Adspilot';app.innerHTML=`<div class="workspace auth-workspace"><div class="frame auth-frame"><span class="pill">ADPILOT ACCOUNT</span><h1>${title}</h1><p>${signup?'Save your files privately and return to your audit reports.':recover?'We’ll send a password-reset link to your email address.':password?'Use at least 12 characters for your new password.':'Sign in with your email and password.'}</p><form id="auth-form" onsubmit="submitEmailAuth(event,'${mode}')">${password?'':`<label for="auth-email">Email address</label><input id="auth-email" name="email" type="email" autocomplete="email" maxlength="254" required>`}${recover?'':`<label for="auth-password">${password?'New password':'Password'}</label><input id="auth-password" name="password" type="password" autocomplete="${signup||password?'new-password':'current-password'}" minlength="12" maxlength="256" required><p class="micro">At least 12 characters.</p>`}${signup||password?'<label for="auth-confirm">Confirm password</label><input id="auth-confirm" name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="256" required>':''}<div id="auth-status" role="status" aria-live="polite"></div><button id="auth-submit" class="primary" type="submit">${signup?'Create account':recover?'Send reset link':password?'Save new password':'Sign in'}</button></form><div class="auth-links">${mode==='login'?`<button class="outline" onclick="customerAuthPage('signup',authReturn)">Create account</button><button onclick="customerAuthPage('recover',authReturn)">Forgot password?</button>`:`<button class="outline" onclick="customerAuthPage('login',authReturn)">Back to sign in</button>`}<button onclick="home()">Back to homepage</button></div><p class="micro">Your files and reports stay private to your account.</p></div></div>`;window.scrollTo(0,0)}
let authConfirmationEmail='';
function rememberAuthCompletion(){try{if(typeof localStorage!=='undefined')localStorage.setItem('adpilot-auth-complete',String(Date.now()))}catch{}}
async function finishEmailSignIn(destination=authReturn){authReady=true;if(pendingResumePromise)await pendingResumePromise;if(destination==='report')return openReports();if(destination==='rules')return openRuleAdmin();if(destination==='admin')return openAdminPortal();return openCustomerAccount()}
function showSignupConfirmation(email){authConfirmationEmail=email||'';const status=document.querySelector('#auth-status');status.innerHTML=`<div class="auth-confirmation"><h2>Confirm your email to continue</h2><p>We sent a confirmation link to <b>${esc(email||'your email address')}</b>. Open it in this browser. Your saved audit will continue after confirmation.</p><button class="outline" type="button" onclick="continueAfterEmailConfirmation()">I confirmed my email — continue</button><p class="micro">If the email link only confirms your address, sign in once to continue your saved audit.</p></div>`}
async function continueAfterEmailConfirmation(){try{const response=await fetch('/api/report-access',{credentials:'same-origin',cache:'no-store'});if(response.ok)return finishEmailSignIn();const email=authConfirmationEmail;customerAuthPage('login',authReturn);if(email)document.querySelector('#auth-email').value=email;document.querySelector('#auth-status').textContent='After confirming your email, sign in here to continue. Your saved audit is preserved.'}catch(e){document.querySelector('#auth-status').textContent='Your saved audit is preserved. Please try again.'}}
async function submitEmailAuth(event,mode){
 event.preventDefault();if(authSubmitting)return;
 const status=document.querySelector('#auth-status'),button=document.querySelector('#auth-submit'),email=document.querySelector('#auth-email')?.value.trim(),password=document.querySelector('#auth-password')?.value,confirmation=document.querySelector('#auth-confirm')?.value;
 if(confirmation!==undefined&&password!==confirmation){status.textContent='The passwords do not match.';return}
 authSubmitting=true;button.disabled=true;status.textContent='Please wait…';
 let signupDraft=null;
 try{
  const path={login:'login',signup:'signup',recover:'recover',password:'password'}[mode];
  if(mode==='signup'){
   if(readyAuditSetup())await savePendingAudit();
   signupDraft=(await validPendingRecords()).find(r=>r.id===pendingSessionId()&&r.status!=='complete')||null;
   // Bind before Supabase sends the confirmation email, so a new tab can find the draft.
   await bindPendingAudit(email);
  }
  const response=await apiCall('/api/auth/'+path,{...(email?{email}:{}),...(password?{password}:{}),...(mode==='signup'?{returnTo:authReturn,...(signupDraft?{draftId:signupDraft.id}:{})}:{})});
  const pw=document.querySelector('#auth-password'),cf=document.querySelector('#auth-confirm');if(pw)pw.value='';if(cf)cf.value='';
  if(response.signedIn||response.confirmationRequired)await bindPendingAudit(email);
  if(response.signedIn){rememberAuthCompletion();return finishEmailSignIn()}
  if(response.confirmationRequired){showSignupConfirmation(email);return}
  status.textContent=response.message||'Check your email to confirm your account, then sign in.';
 }catch(e){
  // A definite rejected signup should not lock a corrected email out of its guest draft.
  if(mode==='signup'&&signupDraft&&[400,401,422,429].includes(e.status)){
   const current=(await validPendingRecords()).find(r=>r.id===signupDraft.id);
   if(current?.status==='ready'&&current.ownerEmail===email?.toLowerCase())await pendingRecords('put',{...current,ownerEmail:signupDraft.ownerEmail||null});
  }
  status.textContent=e.message;
 }finally{authSubmitting=false;button.disabled=false}
}
async function signOutCustomer(){try{await apiCall('/api/auth/logout',{});authReady=false;currentEngineReport=null;savedBatch=null;accountAudits=[];s=emptyAccount();try{sessionStorage.removeItem('adpilot-pending');sessionStorage.removeItem('adpilot-pending-id')}catch{}activePendingId=null;pendingUploadIds=[];home();toast('You are signed out.')}catch(e){toast(e.message)}}
const emailAuditReport=report;
function showAuditAccessGate(){engineRequest++;authReturn='report';app.innerHTML=`<div class="workspace"><div class="frame empty audit-access-gate"><span class="pill">YOUR AUDIT AND OPTIMISATION RESULTS</span><h1>Sign in or sign up to see your results.</h1><p class="subtitle">Create an account or sign in to view your audit report and optimisation recommendations.</p><p>${accountAudits.length} selected ad${accountAudits.length===1?'':'s'} · Your uploaded data and selections are preserved.</p><div class="cta" style="justify-content:center"><button class="primary" onclick="customerAuthPage('login','report')">Sign in</button><button class="outline" onclick="customerAuthPage('signup','report')">Sign up</button></div><p class="micro">Use your email and password. Your files and reports stay private to your account.</p><button class="outline" onclick="s.step=7;render()">Back to review</button></div></div>`;window.scrollTo(0,0)}
report=async function(){const error=validateAdRules();if(error){s.step=4;render();toast(error);return}if(!accountAudits.length)accountAudits=[structuredClone(s)];try{await savePendingAudit()}catch(e){toast('The audit could not be preserved. '+e.message);return}try{const response=await fetch('/api/report-access',{credentials:'same-origin',cache:'no-store'});if(response.ok)return openReports()}catch{}showAuditAccessGate()};
async function handleAuthCallback(){
 const query=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.slice(1));
 if(!query.has('auth')&&!hash.has('access_token')&&!hash.has('error_description'))return false;
 const destination=['account','report','rules','admin'].includes(query.get('next'))?query.get('next'):'report';
 const draftId=query.get('draft');if(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(draftId||''))rememberPendingId(draftId);
 try{const raw=sessionStorage.getItem('adpilot-pending');if(raw){const pending=JSON.parse(raw);s=pending.s;accountAudits=pending.accountAudits;activeAccount=pending.activeAccount;accountCount=pending.accountCount;accountMode=pending.accountMode}}catch{}
 const access=hash.get('access_token'),refresh=hash.get('refresh_token'),error=hash.get('error_description')||query.get('error_description'),recovery=query.get('auth')==='recovery'||hash.get('type')==='recovery';
 history.replaceState(null,'',location.pathname);
 if(error||!access||!refresh){
  customerAuthPage('login',destination);
  const record=(await validPendingRecords()).find(r=>r.id===pendingSessionId());
  if(record?.ownerEmail)document.querySelector('#auth-email').value=record.ownerEmail;
  document.querySelector('#auth-status').textContent=error?'The email link is invalid or expired. Request a new link. Your saved audit is preserved.':'Your email confirmation may be complete. Sign in to continue your saved audit.';
  return true;
 }
 try{
  await apiCall('/api/auth/session',{access_token:access,refresh_token:refresh});authReady=true;rememberAuthCompletion();
  if(recovery)customerAuthPage('password');
  else if(destination==='rules')await openRuleAdmin();
  else if(destination==='admin')await openAdminPortal();
  else if(!await resumePendingAudit({includeComplete:true,afterAuth:true}))await openCustomerAccount(true);
 }catch(e){customerAuthPage('login',destination);document.querySelector('#auth-status').textContent=e.message}
 return true;
}
let adminFileOffset=0,adminFileQuery='';
async function openAdminPortal(offset=0){try{const access=await fetch('/api/report-access',{credentials:'same-origin',cache:'no-store'});if(!access.ok)return customerAuthPage('login','admin');const rules=await apiCall('/api/rules');if(!rules.isAdmin){app.innerHTML='<div class="workspace frame"><h1>Administrator access required.</h1><p>This portal is restricted to the verified administrator account.</p><button class="outline" onclick="openCustomerAccount()">My account</button></div>';return}const result=await apiCall('/api/admin/files?q='+encodeURIComponent(adminFileQuery)+'&offset='+offset);adminFileOffset=offset;app.innerHTML=`<div class="workspace"><span class="pill">ADMIN PORTAL</span><h1>Uploaded documents</h1><button class="outline" onclick="openOpenAISettings()">OpenAI settings</button><button class="primary" onclick="openHumanReviewAdmin()">Human Review requests</button><p>Browse documents uploaded by all user accounts. These documents remain private to their owners and the administrator.</p><div class="cta"><button class="outline" onclick="openRuleAdmin()">Investigation rules</button><button class="outline" onclick="openCustomerAccount()">My account</button></div><section class="frame"><form onsubmit="event.preventDefault();adminFileQuery=document.querySelector('#admin-file-search').value;openAdminPortal(0)"><label for="admin-file-search">Search by document name or user email</label><div class="cta"><input id="admin-file-search" type="search" value="${esc(adminFileQuery)}" maxlength="100"><button class="primary" type="submit">Search documents</button></div></form><div class="table-scroll"><table><thead><tr><th>Document</th><th>Uploaded by</th><th>Uploaded on</th><th>Size</th><th>Access</th></tr></thead><tbody>${result.files.map(f=>`<tr><td>${esc(f.name)}</td><td>${esc(f.owner_email||'Account not available')}</td><td>${esc(new Date(f.created_at).toLocaleString())}</td><td>${engineNum(f.size/1024)} KB</td><td><a class="outline" href="/api/admin/files/${f.id}">Download</a></td></tr>`).join('')}</tbody></table></div>${result.files.length?'':'<p>No uploaded documents match this search.</p>'}<div class="actions"><button class="outline" onclick="openAdminPortal(${Math.max(0,offset-100)})" ${offset?'':'disabled'}>Previous</button><span>Page ${Math.floor(offset/100)+1}</span><button class="outline" onclick="openAdminPortal(${result.nextOffset||0})" ${result.nextOffset===null?'disabled':''}>Next</button></div></section></div>`;window.scrollTo(0,0)}catch(e){toast(e.message)}}
