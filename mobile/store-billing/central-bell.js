/* One authenticated notification inbox for every Repbook section; OS alone owns banners. */
window.ravnBell=(()=>{
 const labels={follow:'followed you',feed:'posted in the feed',reel:'posted a new Reel',story:'posted a new Story',mention:'tagged or mentioned you',rep:'gave your content a Rep',comment:'commented on your content',reply:'replied to your comment',tag_invite:'challenged you in Arena — respond before the deadline',tag_response:'responded to your Tag Challenge',tag_result:'Your Tag Challenge result is ready',challenge:'posted an Arena challenge',award:'You earned an Arena reward',expiry:'Your content has expired',wings:'sent you a Wings message',wings_invite:'invited you to a Wings conversation',wings_response:'responded to your Wings invitation'};
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 let owner=null,items=[],unreadTotal=0,flight=null,generation=0;
 const account=()=>{try{return community.identity()}catch{return null}};
 function reset(){const current=account();if(current!==owner){owner=current;items=[];unreadTotal=0;generation++;flight=null}return current}
 function refresh(){const member=reset();if(!member)return Promise.resolve(false);if(flight)return flight;const ticket=generation;
  const req=(async()=>{try{const s=(await community.client.auth.getSession()).data?.session;if(s?.user?.id!==member||ticket!==generation||account()!==member)return false;
   const {data,error}=await community.client.rpc('ravn_member_bell',{p_limit:100});if(error||ticket!==generation||account()!==member||!Array.isArray(data?.items))return false;
   items=data.items.filter(x=>uuid.test(x.id)&&Object.hasOwn(labels,x.category));unreadTotal=Math.max(0,Number(data.unread)||0);window.dispatchEvent(new Event('ravn:bell'));return true;
  }catch{return false}})();flight=req;return req.finally(()=>{if(flight===req)flight=null});
 }
 function rows(){if(!reset())return [];return items.map(x=>({serverId:x.id,key:x.event_key,actor:uuid.test(x.actor||'')&&!['tag_result','award','expiry'].includes(x.category)?x.actor:null,category:x.category,targetId:uuid.test(x.target_id||'')?x.target_id:null,time:Date.parse(x.created_at)||0,message:labels[x.category],readAt:x.read_at,matchId:['tag_invite','tag_response','tag_result'].includes(x.category)&&uuid.test(x.target_id||'')?x.target_id:null}));}
 async function markRead(ids){const member=reset();if(!member||!ids.length)return;const ticket=generation;const safe=ids.filter(x=>uuid.test(x)).slice(0,100);try{const {error}=await community.client.rpc('ravn_member_bell_read',{p_ids:safe});if(error||ticket!==generation||account()!==member)return;const read=new Set(safe);items=items.map(x=>read.has(x.id)?{...x,read_at:new Date().toISOString()}:x);await refresh()}catch{/* Keep unread when request failed. */}}
 function unread(){reset();return unreadTotal}
 window.addEventListener('focus',()=>void refresh());window.addEventListener('ravn:route',()=>void refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});setInterval(()=>{if(!document.hidden)void refresh()},30000);
 return {refresh,rows,markRead,unread};
})();
