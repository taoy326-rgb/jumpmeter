'use strict';
// Local, per-tab sign-in. Keep the legacy browser database untouched for guests.
// This UI lock is not disk encryption or an online identity provider.
const RimAccount=(()=>{
 const sessionKey='rimup.local.session.v1';
 const validName=s=>typeof s==='string'&&/^[\p{L}\p{N}_-]{2,20}$/u.test(s)&&s!=='游客';
 function readSession(){
   try{
     const s=JSON.parse(sessionStorage.getItem(sessionKey));
     if(s&&typeof s.id==='string'&&/^[a-f0-9]{32}$/.test(s.id)&&validName(s.name))return s;
   }catch{}
   return null;
 }
 const user=readSession(),dbName=user?'jumpmeter-local-'+user.id:'jumpmeter';
 const pref=k=>user?k+'-'+user.id:k;
 const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
 async function verifier(password,salt){
   const text=new TextEncoder();
   const k=await crypto.subtle.importKey('raw',text.encode(password),'PBKDF2',false,['deriveBits']);
   const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:text.encode(salt),iterations:600000,hash:'SHA-256'},k,256);
   return hex(new Uint8Array(bits));
 }
 function accounts(key,record){
   return new Promise((resolve,reject)=>{
     const open=indexedDB.open('rimup-local-users-v1',1);
     open.onupgradeneeded=()=>open.result.createObjectStore('users');
     open.onerror=()=>reject(open.error);
     open.onsuccess=()=>{
       const db=open.result;
       try{
         const t=db.transaction('users',record?'readwrite':'readonly'),store=t.objectStore('users');
         const req=record?store.add(record,key):store.get(key);
         t.oncomplete=()=>resolve(req.result);
         t.onabort=()=>reject(t.error);
       }catch(err){reject(err)}finally{db.close()}
     };
   });
 }
 const link=(to,label,primary=false)=>'<button type="button" class="pgBtn '+(primary?'primary':'')+'" data-to="'+to+'">'+label+'</button>';
 function header(){
   if(user)return;
   for(const bar of document.querySelectorAll('.hdr-right,.mBar')){
     const nav=document.createElement('div');nav.className='acNav';
     nav.innerHTML=link('login','登录')+link('register','注册',true);
     bar.insertBefore(nav,bar.querySelector('.pgProfile'));
   }
 }
 function panel(){
   return '<section class="acPanel"><div><small>RIMUP　/　本机账号</small><h3>'+(user?escHtml(user.name):'当前为游客模式')+'</h3><p>'+(user?'已登录此标签页。退出后可继续使用原来的游客档案。':'原有档案保留在游客模式。登录后使用独立的本机记录。')+'</p></div><div class="pgRow">'+(user?'<button class="pgBtn" id="acOut">退出登录</button>':link('login','登录')+link('register','注册',true))+'</div></section>';
 }
 function screen(signup){
   if(user)return panel();
   return '<div class="acLayout"><div class="acCover" aria-hidden="true"><b>RIMUP</b><span>下一跳，刷新自己</span></div>'+
    '<form class="pgPanel acForm" id="acForm" method="post">'+
    '<div class="pgKicker">RIMUP　/　LOCAL ACCOUNT</div><h3>'+(signup?'创建本机账号':'登录本机账号')+'</h3>'+
    '<label>用户名<input id="acUser" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="40" placeholder="'+(signup?'2–20 个字，可用中文、数字、_ 或 -':'输入本机注册的用户名')+'" required></label>'+
    '<label>密码<input id="acPass" type="password" autocomplete="'+(signup?'new':'current')+'-password" minlength="8" maxlength="128" placeholder="'+(signup?'至少 8 位，使用独立密码':'输入密码')+'" required></label>'+
    (signup?'<label>确认密码<input id="acConfirm" type="password" autocomplete="new-password" maxlength="128" required placeholder="再次输入密码"></label>':'')+
    '<div role="alert" id="acError"></div><button id="acSubmit" class="pgBtn primary" type="submit">'+(signup?'注册并登录':'登录')+'</button>'+
    '<div class="acLinks">'+link(signup?'login':'register',signup?'已有账号？登录':'没有账号？注册')+link('home','继续使用游客模式')+'</div>'+
    '<p>仅在当前设备的这个浏览器有效。数据没有加密，不跨设备同步。忘记密码无法找回，清除网站数据会丢失账号和成绩，请定期导出备份。</p></form></div>';
 }
 let busy=false;
 async function switchAccount(data){
   if(!data&&currentFile){
     if(!confirm('切换账号将关闭当前视频，未保存的标记可能丢失。继续吗？'))return false;
     await flushHistorySave();
   }
   if(data)sessionStorage.setItem(sessionKey,JSON.stringify({name:data.name,id:data.id}));
   else sessionStorage.removeItem(sessionKey);
   const u=new URL(location.href);u.hash='';u.searchParams.set('view',data?'me':'home');
   if(!data)u.searchParams.delete('view');
   location.replace(u.href);
   return true;
 }
 function mount(){
   if($('acOut'))$('acOut').onclick=async()=>{
     if(busy||runningJob||transcoding)return;
     busy=true;
     try{await switchAccount(null)}catch{alert('未能退出，请关闭该标签页。')}finally{busy=false}
   };
   const form=$('acForm');if(!form)return;
   form.onsubmit=async e=>{
     e.preventDefault();
     if(busy)return;
     const submit=$('acSubmit'),status=$('acError'),confirmField=$('acConfirm'),pass=$('acPass');
     const name=$('acUser').value.normalize('NFKC').trim(),key=name.toLowerCase();
     const fail=s=>{status.textContent=s};
     if(!validName(name))return fail('用户名需为 2–20 个字，可用字母、汉字、数字、下划线和短横线，不能使用“游客”。');
     if(pass.value.trim().length<8)return fail('密码至少 8 位，不计首尾空格。');
     if(confirmField&&pass.value!==confirmField.value)return fail('两次输入的密码不一致。');
     if(!window.crypto?.subtle||!window.indexedDB)return fail('此浏览器无法创建本机账号。请使用 HTTPS 网站并允许本地存储。');
     if(runningJob||transcoding)return fail('请等待视频处理完成。');
     if(currentFile&&!confirm('切换账号将关闭当前视频，未保存的标记可能丢失。继续吗？'))return;
     const secret=pass.value;busy=true;submit.disabled=true;fail('正在验证…');
     try{
       sessionStorage.setItem(sessionKey+'.test','1');sessionStorage.removeItem(sessionKey+'.test');
       if(currentFile)await flushHistorySave();
       const saved=await accounts(key);
       if(confirmField&&saved)return fail('当前浏览器已有该用户名，请登录或换一个用户名。');
       const salt=saved?.salt||random(),hash=await verifier(secret,salt);
       if(!form.isConnected)return;
       let account=saved;
       if(confirmField){
         account={name,id:random(),salt,hash};
         await accounts(key,account);
       }else if(!saved||hash!==saved.hash){
         pass.value='';return fail('用户名或密码不正确。请确认是在注册时的浏览器中登录。');
       }
       if(form.isConnected)await switchAccount(account);
     }catch(err){fail(err?.name==='ConstraintError'?'用户名已被使用。':'无法使用本机存储，请检查浏览器权限或剩余空间。')}
     finally{busy=false;submit.disabled=false}
   };
 }
 window.addEventListener('pageshow',event=>{
   if(event.persisted&&readSession()?.id!==user?.id)location.reload();
 });
 return {user,dbName,pref,header,panel,screen,mount};
})();
