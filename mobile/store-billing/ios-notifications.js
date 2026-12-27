/* iOS only: Apple Settings controls permission. APNs token is kept in native memory,
   and sent only to the existing authenticated Ravnsouth Supabase project. */
const iosNotifications=window.iosNotifications=(()=>{
 const cap=()=>window.Capacitor;
 function invoke(method){
   const c=cap(),plugin=c?.Plugins?.RavnNotifications;
   if(typeof plugin?.[method]==='function')return plugin[method]();
   if(c?.getPlatform?.()==='ios'&&typeof c.nativePromise==='function')return c.nativePromise('RavnNotifications',method,{});
   return Promise.reject(Error('Native notification bridge unavailable'));
 }
 const account=()=>{try{return community.identity()||null}catch{return null}};
 let permission='unknown',running=null,remoteActive=false,lastSync=0,lastAccount=null,retry=null,retryCount=0,generation=0;
 async function refresh(){try{permission=(await invoke('status')).permission||'unknown'}catch{permission='unknown'}return permission}
 function enabled(){return !!account()&&permission==='granted'}
 async function unregister(){
   generation++;remoteActive=false;lastSync=0;lastAccount=null;retryCount=0;
   if(retry&&typeof clearTimeout==='function'){clearTimeout(retry);retry=null}
   if(!account())return false;
   try{
     const rpc=community.client.rpc('ravn_ios_push_unregister');
     if(typeof setTimeout==='function')await Promise.race([rpc,new Promise(resolve=>setTimeout(resolve,1500))]);else await rpc;
     return true;
   }catch{return false}
 }
 function retrySoon(){
   if(retry||retryCount>=8||typeof setTimeout!=='function')return;
   retryCount++;
   retry=setTimeout(()=>{retry=null;void syncRemote()},3500);
 }
 async function syncRemote(force=false){
   const member=account();
   if(!member){remoteActive=false;return false}
   if(running)return running;
   if(force)retryCount=0;
   if(!force&&member===lastAccount&&Date.now()-lastSync<30000)return remoteActive;
   const ticket=generation;
   const task=(async()=>{
     try{
       const p=await refresh();
       if(ticket!==generation||account()!==member)return false;
       if(p==='denied'){await unregister();return false}
       if(p!=='granted'){retrySoon();return false}
       const native=await invoke('remoteToken');
       if(ticket!==generation||account()!==member)return false;
       if(!native?.ready||typeof native.token!=='string'){retrySoon();return false}
       const session=(await community.client.auth.getSession())?.data?.session;
       if(ticket!==generation||account()!==member)return false;
       if(!session){retrySoon();return false}
       if(session.user?.id!==member)return false;
       const {data,error}=await community.client.rpc('ravn_ios_push_register',{p_token:native.token});
       if(ticket!==generation||account()!==member)return false;
       if(error){retrySoon();return false}
       lastAccount=member;lastSync=Date.now();retryCount=0;remoteActive=data?.registered===true&&data?.delivery_active===true;
       return data?.registered===true;
     }catch{if(ticket===generation&&account()===member)retrySoon();return false}
   })();
   running=task;
   try{return await task}finally{if(running===task)running=null}
 }
 async function alert(){
   const member=account();if(!member)return false;
   if(await refresh()!=='granted'||account()!==member)return false;
   // Once production remote delivery is enabled, avoid a duplicate local banner.
   if(remoteActive&&lastAccount===member)return false;
   try{await invoke('alert');return true}catch{return false}
 }
 window.addEventListener('ravn:route',()=>void syncRemote());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void syncRemote(true)});
 window.addEventListener('focus',()=>void syncRemote(true));
 void refresh();
 return {enabled,alert,refresh,syncRemote,unregister};
})();
