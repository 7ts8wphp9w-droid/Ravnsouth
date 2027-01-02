/* Private authenticated activity records, presented only on existing section controls. */
window.ravnBell=(()=>{
 const labels={follow:'followed you',feed:'posted in the feed',reel:'posted a new Reel',story:'posted a new Story',mention:'tagged or mentioned you',rep:'gave your content a Rep',comment:'commented on your content',reply:'replied to your comment',tag_invite:'challenged you in Arena — respond before the deadline',tag_response:'responded to your Tag Challenge',tag_result:'Your Tag Challenge result is ready',challenge:'posted an Arena challenge',award:'You earned an Arena reward',expiry:'Your content has expired',wings:'sent you a Wings message',wings_invite:'invited you to a Wings conversation',wings_response:'responded to your Wings invitation'};
 const sections=['feed','story','reels','tag','reel_challenge','arena','people','profile','wings','wings_response'];
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const safeCount=v=>Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Math.floor(Number(v)||0)));
 let owner=null,items=[],totals={},unreadTotal=0,flight=null,generation=0,readVersion=0,profileReadFlight=null;
 const account=()=>{try{return community.identity()}catch{return null}};
 const sectionValid=k=>sections.includes(k);
 function reset(){const id=account(),current=window.ravnMemberReadyAccount===id?id:null;if(current!==owner){owner=current;items=[];totals={};unreadTotal=0;generation++;readVersion++;flight=null}return current}
 const signal=()=>window.dispatchEvent(new Event('ravn:bell'));
 function refresh(){const member=reset();if(!member||window.ravnMemberReadyAccount!==member)return Promise.resolve(false);if(flight)return flight;const ticket=generation,revision=readVersion;
  const req=(async()=>{try{const s=(await community.client.auth.getSession()).data?.session;if(s?.user?.id!==member||ticket!==generation||account()!==member)return false;
   const {data,error}=await community.client.rpc('ravn_member_section_activity',{p_limit:100});
   if(error||ticket!==generation||revision!==readVersion||account()!==member||!Array.isArray(data?.items))return false;
   items=data.items.filter(x=>uuid.test(x.id)&&Object.hasOwn(labels,x.category)&&sectionValid(x.section));
   totals=Object.fromEntries(sections.map(k=>[k,safeCount(data.counts?.[k])]));
   unreadTotal=safeCount(data.unread);signal();window.dispatchEvent(new Event('ravn:activity-refreshed'));return true;
  }catch{return false}})();flight=req;return req.finally(()=>{if(flight===req)flight=null});
 }
 function rows(){if(!reset())return [];return items.map(x=>({serverId:x.id,key:x.event_key,actor:uuid.test(x.actor||'')&&!['tag_result','award','expiry'].includes(x.category)?x.actor:null,category:x.category,section:x.section,targetId:uuid.test(x.target_id||'')?x.target_id:null,time:Date.parse(x.created_at)||0,message:labels[x.category],readAt:x.read_at,matchId:['tag_invite','tag_response','tag_result'].includes(x.category)&&uuid.test(x.target_id||'')?x.target_id:null}));}
 function count(section,target=null){
  if(!reset()||!sectionValid(section))return 0;
  if(target)return items.filter(x=>!x.read_at&&x.section===section&&x.target_id===target).length;
  if(section==='feed')return safeCount(totals.feed)+safeCount(totals.story);
  if(section==='arena')return safeCount(totals.arena)+safeCount(totals.tag)+safeCount(totals.reel_challenge);
  if(section==='wings'){
   const inbox=window.repbookMessenger?.unreadCount?.();
   return (inbox===null||inbox===undefined?safeCount(totals.wings):safeCount(inbox))+safeCount(totals.wings_response);
  }
  return safeCount(totals[section]);
 }
 const display=n=>n>99?'99+':String(n);
 function badge(section,target=null){
  if(!sectionValid(section)||(target&&!uuid.test(target)))return '';
  const n=count(section,target);
  return '<span class="ravn-section-count" data-ravn-count="'+section+'"'+(target?' data-ravn-target="'+target+'"':'')+' aria-label="'+n+' unread"'+(n?'':' hidden')+'>'+display(n)+'</span>';
 }
 function paint(){reset();document.querySelectorAll('[data-ravn-count]').forEach(el=>{
  const n=count(el.dataset.ravnCount,el.dataset.ravnTarget||null);el.textContent=display(n);el.hidden=!n;
  el.setAttribute('aria-label',n+' unread');
  const host=el.closest('.ravn-count-host');if(host){if(n){host.setAttribute('aria-keyshortcuts','ArrowDown');el.title='Open activity ('+n+' unread)'}else host.removeAttribute('aria-keyshortcuts')}
 });}
 async function markRead(ids){
  const member=reset();if(!member||!ids.length)return false;const ticket=generation;
  const safe=[...new Set(ids)].filter(x=>uuid.test(x)&&items.some(r=>r.id===x&&!r.read_at)).slice(0,100);if(!safe.length)return false;
  try{
   const {error}=await community.client.rpc('ravn_member_bell_read',{p_ids:safe});if(error||ticket!==generation||account()!==member)return false;
   const read=new Set(safe);readVersion++;
   items=items.map(x=>{if(!read.has(x.id)||x.read_at)return x;totals[x.section]=Math.max(0,safeCount(totals[x.section])-1);unreadTotal=Math.max(0,unreadTotal-1);return {...x,read_at:new Date().toISOString()}});
   signal(); const pending=flight;if(pending)await pending;if(ticket===generation)await refresh();return true;
  }catch{return false}
 }
 const idsFor=(section,target=null)=>rows().filter(x=>x.section===section&&!x.readAt&&(!target||x.targetId===target)).map(x=>x.serverId);
 function markSection(section){return sectionValid(section)?markRead(idsFor(section)):Promise.resolve(false)}
 function markTarget(target,section=null){if(!uuid.test(target))return Promise.resolve(false);return markRead(rows().filter(x=>!x.readAt&&x.targetId===target&&(!section||x.section===section)).map(x=>x.serverId))}
 // Only acknowledge the authenticated member's own, rendered Profile. Never clear
 // unrelated sections, other member profiles, hidden tabs or recovery/login screens.
 function profileVisible(member){
  return !!member&&window.ravnMemberReadyAccount===member&&account()===member&&
   !document.hidden&&location.hash.split('?')[0].replace(/\/$/,'')==='#/profile'&&
   !!document.querySelector('main.page [data-own-profile]')&&!document.querySelector('#new-password-form');
 }
 function acknowledgeProfile(){
  const member=reset(),ticket=generation;
  if(!profileVisible(member)||profileReadFlight?.ticket===ticket)return;
  const ids=idsFor('profile');if(!ids.length)return;
  const request={ticket};profileReadFlight=request;
  // The existing authenticated read RPC persists only these IDs. A failed read
  // leaves the badge visible; the next successful activity refresh can retry.
  void markRead(ids).finally(()=>{if(profileReadFlight===request)profileReadFlight=null});
 }
 window.addEventListener('ravn:activity-refreshed',acknowledgeProfile);
 window.addEventListener('ravn:profile-viewed',()=>{if(profileVisible(reset()))void refresh()});
 function unread(){reset();return unreadTotal}
 window.addEventListener('ravn:bell',paint);
 window.addEventListener('ravn:member-ready',()=>void refresh());window.addEventListener('ravn:member-cleared',()=>{reset();paint()});window.addEventListener('focus',()=>void refresh());window.addEventListener('pageshow',()=>{if(!document.hidden)void refresh()});window.addEventListener('online',()=>{if(!document.hidden)void refresh()});window.addEventListener('ravn:route',()=>{paint();void refresh()});document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});setInterval(()=>{if(!document.hidden)void refresh()},8000);
 return {refresh,rows,markRead,unread,count,badge,paint,markSection,markTarget,idsFor,display};
})();

