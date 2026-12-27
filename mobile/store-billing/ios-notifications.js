/* iOS only: device-wide permission is owned by Apple Settings, not localStorage. */
const iosNotifications=window.iosNotifications=(()=>{
 const cap=()=>window.Capacitor;
 function invoke(method){
   const c=cap(),plugin=c?.Plugins?.RavnNotifications;
   if(typeof plugin?.[method]==='function')return plugin[method]();
   if(c?.getPlatform?.()==='ios'&&typeof c.nativePromise==='function')return c.nativePromise('RavnNotifications',method,{});
   return Promise.reject(Error('Native notification bridge unavailable'));
 }
 const account=()=>{try{return community.identity()||null}catch{return null}};
 let permission='unknown';
 async function refresh(){
   try{permission=(await invoke('status')).permission||'unknown'}catch{permission='unknown'}
   return permission;
 }
 function enabled(){return !!account()&&permission==='granted'}
 async function alert(){
   const member=account();if(!member)return false;
   if(await refresh()!=='granted'||account()!==member)return false;
   try{await invoke('alert');return true}catch{return false}
 }
 window.addEventListener('ravn:route',()=>void refresh());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});
 window.addEventListener('focus',()=>void refresh());
 void refresh();
 return {enabled,alert,refresh};
})();
