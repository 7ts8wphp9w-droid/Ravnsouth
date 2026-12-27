/* iOS only: Apple Settings controls permission. APNs token is kept in native memory,
   and sent only to the existing authenticated Ravnsouth Supabase project. */
const iosNotifications=window.iosNotifications=(()=>{
 const cap=()=>window.Capacitor;
 async function invoke(method){
   const c=cap(),plugin=c?.Plugins?.RavnNotifications;
   const limit=promise=>typeof setTimeout==='function'?new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Native bridge timeout')),4000);Promise.resolve(promise).then(v=>{clearTimeout(t);resolve(v)},e=>{clearTimeout(t);reject(e)})}):Promise.resolve(promise);
   if(typeof plugin?.[method]==='function'){
     try{return await limit(plugin[method]())}catch{/* Try the direct native bridge as well. */}
   }
   if(c?.getPlatform?.()==='ios'&&typeof c.nativePromise==='function')return limit(c.nativePromise('RavnNotifications',method,{}));
   throw Error('Native notification bridge unavailable');
 }
 const account=()=>{try{return community.identity()||null}catch{return null}};
 let permission='unknown',running=null,remoteActive=false,lastSync=0,lastAccount=null,retry=null,retryCount=0,generation=0;
 const stages=new Map();let tracedAccount=null;
 function trace(stage){
   const member=account();if(!member)return;
   if(member!==tracedAccount){stages.clear();tracedAccount=member}
   if(typeof community.ownerOverview!=='function'||!community.ownerOverview())return;
   if(Date.now()-(stages.get(stage)||0)<30000)return;stages.set(stage,Date.now());
   try{Promise.resolve(community.client.rpc('ravn_ios_push_diagnostic',{p_stage:stage})).catch(()=>{})}catch{}
 }
 const apnsStages=new Set(['apns_idle','apns_requesting','apns_registered_no_token','apns_failed_entitlement','apns_failed_other','apns_token_ready']);
 function traceNative(native){if(apnsStages.has(native?.registration))trace(native.registration)}
 async function refresh(){try{const native=await invoke('status');permission=native.permission||'unknown';trace(['granted','denied','prompt'].includes(permission)?'bridge_'+permission:'bridge_unknown');traceNative(native)}catch{permission='unknown';trace('bridge_failed')}return permission}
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
   if(!force&&member===lastAccount&&Date.now()-lastSync<30000)return true;
   const ticket=generation;
   const task=(async()=>{
     try{
       trace('sync_started');
       const p=await refresh();
       if(ticket!==generation||account()!==member)return false;
       if(p==='denied'){await unregister();return false}
       if(p!=='granted'){retrySoon();return false}
       const native=await invoke('remoteToken');
       if(ticket!==generation||account()!==member)return false;
       traceNative(native);if(!native?.ready||typeof native.token!=='string'){retrySoon();return false}
       trace('apns_token_ready');
       const session=(await community.client.auth.getSession())?.data?.session;
       if(ticket!==generation||account()!==member)return false;
       if(!session){trace('session_missing');retrySoon();return false}
       if(session.user?.id!==member){trace('session_mismatch');return false;}
       const {data,error}=await community.client.rpc('ravn_ios_push_register',{p_token:native.token});
       if(ticket!==generation||account()!==member)return false;
       if(error){const code=String(error.code||'').toLowerCase();trace(['42501','22023','pgrst202'].includes(code)?'register_'+code:'register_rejected');retrySoon();return false}
       lastAccount=member;lastSync=Date.now();retryCount=0;remoteActive=data?.registered===true&&data?.delivery_active===true;
       trace(data?.registered===true?'register_success':'register_rejected');return data?.registered===true;
     }catch{if(ticket===generation&&account()===member){trace('sync_error');retrySoon()}return false}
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
 // A permission sheet, token callback, or network outage can outlast the initial bounded retries.
 if(typeof setInterval==='function')setInterval(()=>{if(!document.hidden&&account()&&Date.now()-lastSync>30000){retryCount=0;void syncRemote()}},15000);
 void refresh();
 return {enabled,alert,refresh,syncRemote,unregister};
})();

