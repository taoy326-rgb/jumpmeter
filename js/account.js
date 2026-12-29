'use strict';
// This is a browser-local gate. Local records are not encrypted or synced.
const RimAccount=(()=>{
 const sessionKey='rimup.local.session.v2';
 const allowed=s=>typeof s==='string'&&/^[\p{L}\p{N}_-]{2,20}$/u.test(s)&&s!=='游客';
 const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
 const bytes=s=>new TextEncoder().encode(s);
 const digest=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(token))));
 let user=null;
 async function verifier(password,salt){
   const k=await crypto.subtle.importKey('raw',bytes(password),'PBKDF2',false,['deriveBits']);
   const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(salt),iterations:600000,hash:'SHA-256'},k,256);
   return hex(new Uint8Array(bits));
 }
 function store(table,op,key,value){
   return new Promise((resolve,reject)=>{
     const open=indexedDB.open('rimup-local-users-v1',2);
     open.onupgradeneeded=()=>{
       for(const name of ['users','sessions'])if(!open.result.objectStoreNames.contains(name))open.result.createObjectStore(name);
     };
     open.onerror=()=>reject(open.error);
     open.onsuccess=()=>{
       const db=open.result;
       try{
         const t=db.transaction(table,op==='get'?'readonly':'readwrite'),st=t.objectStore(table);
         const req=op==='add'?st.add(value,key):st[op](key);
         if(table==='sessions'&&op==='add'){
           const scan=st.openCursor();
           scan.onsuccess=()=>{const c=scan.result;if(c){if(c.value.until<=Date.now())c.delete();c.continue()}};
         }
         t.oncomplete=()=>resolve(req.result);
         t.onabort=()=>reject(t.error);
       }catch(err){reject(err)}finally{db.close()}
     };
   });
 }
 async function resume(){
   const token=sessionStorage.getItem(sessionKey);
   if(!token||!/^[0-9a-f]{64}$/.test(token))return null;
   const session=await store('sessions','get',await digest(token));
   if(!(session?.until>Date.now())||!allowed(session.name))return null;
   const saved=await store('users','get',session.name.toLowerCase());
   if(!saved||saved.id!==session.id||saved.name!==session.name)return null;
   return session;
 }
 function panel(){
   return '<section class="acPanel"><div><small>RIMUP　/　本机账号</small><h3>'+escHtml(user.name)+'</h3><p>已登录此标签页。退出后需要重新登录。</p></div><button class="pgBtn" id="acOut">退出登录</button></section>';
 }
 function mount(){
   const out=document.getElementById('acOut');
   if(!out)return;
   out.onclick=async()=>{
     if(runningJob||transcoding||out.disabled)return;
     if(currentFile&&!confirm('退出将关闭当前视频，未保存的标记可能丢失。继续吗？'))return;
     out.disabled=true;
     try{
       if(currentFile)await flushHistorySave();
       const token=sessionStorage.getItem(sessionKey);
       sessionStorage.removeItem(sessionKey);
       if(token)await store('sessions','delete',await digest(token));
     }finally{
       const u=new URL(location.href);u.hash='';u.searchParams.delete('view');
       location.replace(u.href);
     }
   };
 }
 function gate(){
   document.title='登录 / 注册 · RIMUP 跃场';
   const root=document.createElement('div');root.id='acGate';
   root.innerHTML=`<div class="acBox">
    <div class="acHero"><div class="acLogo"><img src="css/rim.svg" alt="">RIMUP</div>
    <div class="acSlogan">下一跳，<br><strong>刷新自己。</strong></div></div>
    <form id="acForm" method="post">
    <small>RIMUP　/　跃场</small><h1>欢迎来到跃场</h1>
    <p id="acHint" aria-live="polite">已有账号直接登录，首次使用请创建本机账号。</p>
    <label>用户名<input id="acUser" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" placeholder="2–20 个字，可用中文、数字、_ 或 -" required></label>
    <label>密码<input id="acPass" type="password" autocomplete="current-password" minlength="8" maxlength="128" placeholder="至少 8 位，请使用独立密码" required></label>
    <label id="acRepeat" hidden>确认密码<input id="acConfirm" type="password" autocomplete="new-password" maxlength="128" placeholder="再次输入密码" disabled></label>
    <div role="alert" id="acError"></div><button id="acSubmit" type="submit">登录 / 注册</button>
    <p class="acNote">账号仅在当前浏览器有效，不跨设备同步。本机数据未加密，密码无法找回。清除网站数据前请导出备份。</p>
    </form></div>`;
   document.body.append(root);
   const by=id=>document.getElementById(id);
   const form=by('acForm'),hint=by('acHint'),submit=by('acSubmit'),status=by('acError'),nameField=by('acUser'),pass=by('acPass'),repeat=by('acRepeat'),confirm=by('acConfirm');
   const firstHint=hint.textContent;
   let pending='';
   function mode(key){
     pending=key;repeat.hidden=confirm.disabled=!key;confirm.required=!!key;confirm.value='';
     pass.autocomplete=key?'new-password':'current-password';
     hint.textContent=key?'该用户名在本机尚未注册。请核对用户名并确认密码。':firstHint;
     submit.textContent=key?'确认注册并登录':'登录 / 注册';
   }
   nameField.oninput=()=>{if(pending)mode('');status.textContent=''};
   form.onsubmit=async e=>{
     e.preventDefault();
     if(submit.disabled)return;
     const name=nameField.value.normalize('NFKC').trim(),key=name.toLowerCase(),secret=pass.value;
     const fail=s=>{status.textContent=s};
     if(!allowed(name))return fail('请输入 2–20 个字，可用汉字、字母、数字、_ 或 -，不能使用“游客”。');
     if(secret.trim().length<8)return fail('密码至少 8 位，不计首尾空格。');
     if(pending&&pending!==key){mode('');return fail('用户名已变更，请重新提交。')}
     if(pending&&secret!==confirm.value)return fail('两次密码不一致，请重新确认。');
     if(!window.crypto?.subtle||!window.indexedDB)return fail('请使用 HTTPS 网站并允许本机存储。');
     status.textContent='';submit.disabled=nameField.readOnly=pass.readOnly=confirm.readOnly=true;
     try{
       sessionStorage.setItem(sessionKey+'.test','1');sessionStorage.removeItem(sessionKey+'.test');
       let saved=await store('users','get',key);
       if(!saved&&!pending){mode(key);confirm.focus();return}
       if(saved&&pending){mode('');return fail('该用户名已注册，请登录。')}
       const salt=saved?.salt||random(),hash=await verifier(secret,salt);
       if(!saved){
         saved={name,id:random(),salt,hash};
         await store('users','add',key,saved);
       }else if(saved.hash!==hash){pass.value='';return fail('密码不正确，请重试。')}
       const token=random()+random();
       await store('sessions','add',await digest(token),{name:saved.name,id:saved.id,until:Date.now()+86400000});
       sessionStorage.setItem(sessionKey,token);
       sessionStorage.removeItem('rimup.local.session.v1');
       const u=new URL(location.href);
       if(['register','login'].includes(u.searchParams.get('view')))u.searchParams.delete('view');
       if(u.href!==location.href)history.replaceState(null,'',u.href);
       location.reload();
     }catch(err){
       if(err.name==='ConstraintError')mode('');
       fail(err.name==='ConstraintError'?'用户名已注册，请重新登录。':'无法使用本机存储，请检查浏览器权限和可用空间。');
     }finally{submit.disabled=nameField.readOnly=pass.readOnly=confirm.readOnly=false}
   };
 }
 async function start(){
   try{user=await resume()}catch{}
   if(!user){
     gate();
     if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
     return;
   }
   const shell=document.getElementById('acShell');
   const scripts=[...shell.content.querySelectorAll('script')];
   scripts.forEach(s=>s.remove());
   shell.replaceWith(shell.content);
   // Only trusted, static application scripts are mounted after local authentication.
   const loading=[];
   for(const original of scripts.filter(s=>s.hasAttribute('src'))){
     const script=document.createElement('script');script.async=false;script.src=original.getAttribute('src');
     loading.push(new Promise((ok,fail)=>{script.onload=ok;script.onerror=fail}));
     document.body.append(script);
   }
   try{await Promise.all(loading)}catch{document.body.textContent='加载失败，请联网后刷新重试。';return}
   for(const original of scripts.filter(s=>!s.hasAttribute('src'))){
     const script=document.createElement('script');script.textContent=original.textContent;document.body.append(script);
   }
   if(window.roster)await window.roster.init();
 }
 window.addEventListener('pagehide',()=>{document.documentElement.style.visibility='hidden'});
 window.addEventListener('pageshow',async e=>{
   if(!e.persisted)return;
   let restored=null;
   try{restored=await resume()}catch{}
   if((user&&restored?.id!==user.id)||(!user&&restored))location.reload();
   else document.documentElement.style.visibility='';
 });
 return {get user(){return user},get dbName(){return 'jumpmeter-local-'+user.id},pref:k=>k+'-'+user.id,panel,mount,start};
})();
RimAccount.start();
