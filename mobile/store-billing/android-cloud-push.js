/* Android-only FCM coordination. Existing verified-session activity routing is unchanged. */
window.ravnCloudPush=(()=>{
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const plugin=()=>window.Capacitor?.Plugins?.RavnCloudPush;
 const member=()=>{try{return community.identity()}catch{return null}};
 const joined=()=>typeof s!=='undefined'&&s.joined&&!document.querySelector('#new-password-form');
 const opted=()=>!!window.androidNotifications?.enabled();
 let serial=0,running=false,queued=false,bound=null,next=0,registered=null,stopping=false;
 async function clear(server=true){
   serial++;bound=null;next=0;stopping=true;
   const prior=registered;registered=null;
   try{await plugin()?.clear?.()}catch{}
   if(server&&prior&&prior.member===member())try{await community.client.rpc('ravn_android_push_unregister',{p_binding:prior.binding})}catch{}
   stopping=false;
 }
 async function sync(force=false){
   if(!plugin()||stopping)return;
   if(running){queued=true;return}
   if(!joined()||!uuid.test(member()||''))return;
   if(!opted()){if(registered||bound)await clear();return}
   const who=member(),epoch=serial;
   if(!force&&bound===who&&Date.now()<next)return;
   const valid=()=>serial===epoch&&joined()&&member()===who&&opted()&&!stopping;
   running=true;
   try{
     const session=(await community.client.auth.getSession())?.data?.session;
     if(!valid()||session?.user?.id!==who)return;
     const {token}=await plugin().token();
     if(!valid()||typeof token!=='string'||token.length<32||token.length>4096)return;
     const {data,error}=await community.client.rpc('ravn_android_push_register',{p_token:token});
     if(error||!valid()||!uuid.test(data?.binding||''))return;
     registered={member:who,binding:data.binding};
     if(!data.delivery_active){bound=null;await plugin().clear();return}
     if(!Number.isSafeInteger(data.expires_at)||data.expires_at<=Date.now()/1000)return;
     if(!valid())return;
     await plugin().bind({member:who,binding:data.binding,until:data.expires_at});
     if(!valid()){await plugin().clear();return}
     bound=who;next=Date.now()+300000;
   }catch{/* Local alerts remain available if cloud registration fails. */}
   finally{running=false;if(queued){queued=false;void sync()}}
 }
 // Immediately clear the native binding before logout, even if network sign-out fails.
 document.addEventListener('click',e=>{if(e.target.closest('[data-logout]'))void clear()},true);
 window.addEventListener('ravn:member-ready',()=>void sync(true));
 window.addEventListener('focus',()=>void sync(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void sync(true)});
 document.addEventListener('DOMContentLoaded',()=>{
   try{community.client.auth.onAuthStateChange((event,data)=>{
     if(event==='SIGNED_OUT'||(bound&&data?.user?.id!==bound))void clear(false);
     else if(event==='TOKEN_REFRESHED')setTimeout(()=>void sync(true),0);
   })}catch{}
   void sync();
 });
 return {sync,clear,active:()=>!!bound&&bound===member()&&opted()};
})();
