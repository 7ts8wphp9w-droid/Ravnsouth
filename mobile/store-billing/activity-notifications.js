/* Account-bound Android local activity taps. Never trust a notification's route or content. */
window.ravnActivityNotifications=(()=>{
 const plugin=()=>window.Capacitor?.Plugins?.RavnNotifications;
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 let member=null,seen=null,pending=null,flight=false,queued=false;
 function identity(){try{return community.identity()}catch{return null}}
 function active(user){return !!user&&identity()===user&&typeof s!=='undefined'&&s.joined&&!document.querySelector('#new-password-form')}
 // Baseline current records at login or after enabling alerts; no backlog flood.
 function observe(){
  const user=identity();
  if(user!==member){member=user;seen=null}
  if(!active(user)||!window.androidNotifications?.enabled()){seen=null;return}
  const rows=window.ravnBell?.rows?.()||[];
  const latest=new Set(rows.map(row=>row.serverId));
  if(seen){
   for(const row of rows){
    if(!row.readAt&&uuid.test(row.serverId)&&!seen.has(row.serverId)&&row.category!=='wings')
     void Promise.resolve(plugin()?.alert?.({member:user,activity:row.serverId})).catch(()=>{});
   }
  }
  seen=latest;
 }
 async function drain(){
  if(document.hidden||document.querySelector('#new-password-form'))return;
  if(flight){queued=true;return}
  flight=true;
  try{
   const tap=await plugin()?.consumeActivityTap?.();
   if(uuid.test(tap?.member||'')&&uuid.test(tap?.activity||''))pending={member:tap.member,activity:tap.activity,until:Date.now()+300000};
   const target=pending;if(!target)return;
   if(Date.now()>target.until){pending=null;return}
   const user=identity();
   if(!user||!active(user))return;
   const session=(await community.client.auth.getSession())?.data?.session;
   if(!session?.user?.id)return;
   if(target.member!==user||session.user.id!==user){pending=null;return}
   if(!await window.ravnBell.refresh()||!active(user)||pending!==target)return;
   const row=window.ravnBell.rows().find(r=>r.serverId===target.activity);
   if(!row){pending=null;return} // Private, deleted, stale or not visible in authorised activity.
   if(!await window.loadCommunity({readOnly:true})||!active(user)||pending!==target)return;
   const current=(await community.client.auth.getSession())?.data?.session;
   if(current?.user?.id!==user||!active(user)||pending!==target)return;
   pending=null; // Consume once; do not retry a navigation after the user moves.
   if(await window.ravnOpenActivityNotification?.(user,row))
    await window.ravnBell.markRead([row.serverId]);
  }catch{/* No disclosure or navigation if authenticated data is unavailable. */}
  finally{flight=false;if(queued){queued=false;void drain()}}
 }
 function start(){
  try{const sub=plugin()?.addListener?.('activityTap',()=>void drain());sub?.catch?.(()=>{})}catch{}
  void drain();
 }
 // Only successful authenticated activity refreshes can establish the baseline.
 window.addEventListener('ravn:activity-refreshed',observe);
 window.addEventListener('ravn:member-ready',()=>{seen=null;void drain()});
 window.addEventListener('ravn:route',()=>void drain());
 window.addEventListener('pageshow',()=>void drain());
 window.addEventListener('focus',()=>void drain());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void drain()});
 document.addEventListener('DOMContentLoaded',start);
 return {drain,observe};
})();
