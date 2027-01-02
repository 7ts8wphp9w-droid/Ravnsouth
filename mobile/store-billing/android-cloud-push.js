/* Android-only FCM coordination. All native mutations are ordered; auth callbacks do not await RPCs. */
window.ravnCloudPush=(()=>{
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const plugin=()=>window.Capacitor?.Plugins?.RavnCloudPush;
 const member=()=>{try{return community.identity()}catch{return null}};
 const joined=()=>typeof s!=='undefined'&&s.joined&&!document.querySelector('#new-password-form');
 const opted=()=>!!window.androidNotifications?.enabled();
 let serial=0,running=false,queued=false,bound=null,next=0,registered=null,clearing=0,suspended=false,logoutPending=null;
 let queue=Promise.resolve();
 const native=(method,args)=>{
   const step=queue.then(()=>plugin()?.[method]?.(args));
   queue=step.catch(()=>{});
   return step;
 };
 async function revoke(prior){
   if(!prior||prior.member!==member())return;
   try{await community.client.rpc('ravn_android_push_unregister',{p_binding:prior.binding})}catch{}
 }
 async function clear(server=true){
   serial++;bound=null;next=0;clearing++;
   const prior=registered;registered=null;
   try{await native('clear')}catch{}
   try{if(server)await revoke(prior)}finally{clearing--;if(!clearing&&queued&&!running&&!suspended){queued=false;void sync(true)}}
 }
 async function sync(force=false){
   if(!plugin()||suspended||!joined()||!uuid.test(member()||''))return;
   if(running||clearing){queued=true;return}
   if(!opted()){await clear();return}
   const who=member(),epoch=serial;
   const valid=()=>serial===epoch&&joined()&&member()===who&&opted()&&!clearing&&!suspended;
   running=true;
   try{
     const session=(await community.client.auth.getSession())?.data?.session;
     if(!valid()||session?.user?.id!==who)return;
     const status=await native('status',{member:who});
     if(!valid())return;
     if(!status?.bound){bound=null;next=0}
     if(!force&&bound===who&&Date.now()<next)return;
     // Remove any previously persisted binding for a different account or a freshly revoked permission.
     if(bound&&bound!==who){bound=null;await native('clear');if(!valid())return}
     const {token}=await native('token')||{};
     if(!valid()||typeof token!=='string'||token.length<32||token.length>4096)return;
     const {data,error}=await community.client.rpc('ravn_android_push_register',{p_token:token});
     if(error||!uuid.test(data?.binding||''))return;
     const candidate={member:who,binding:data.binding};
     // A successful server write may return after logout/opt-out. Never bind it locally.
     if(!valid()){await revoke(candidate);return}
     registered=candidate;
     if(!data.delivery_active||!Number.isSafeInteger(data.expires_at)||data.expires_at<=Date.now()/1000){bound=null;await native('clear');return}
     await native('bind',{member:who,binding:data.binding,until:data.expires_at});
     if(!valid()){await native('clear');await revoke(candidate);return}
     bound=who;next=Date.now()+300000;
   }catch{/* Local alerts remain available if cloud registration fails. */}
   finally{running=false;if(queued&&!clearing&&!suspended){queued=false;void sync(true)}}
 }
 document.addEventListener('click',e=>{if(e.target.closest('[data-logout]')){logoutPending=member();suspended=true;void clear()}},true);
 window.addEventListener('ravn:member-ready',()=>void sync(true));
 window.addEventListener('focus',()=>void sync(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void sync(true)});
 document.addEventListener('DOMContentLoaded',()=>{
   try{community.client.auth.onAuthStateChange((event,data)=>{
     const who=data?.user?.id;
     if(event==='SIGNED_OUT'){suspended=true;logoutPending=null;void clear(false);return}
     if((bound&&who!==bound)||(registered&&who!==registered.member)){void clear(false)}
     if(event==='SIGNED_IN'&&who&&who!==logoutPending){suspended=false;logoutPending=null;setTimeout(()=>void sync(true),0)}
     else if(event==='TOKEN_REFRESHED')setTimeout(()=>void sync(true),0);
   })}catch{}
   void sync();
 });
 return {sync,clear,active:()=>!!bound&&bound===member()&&opted()&&!suspended};
})();
