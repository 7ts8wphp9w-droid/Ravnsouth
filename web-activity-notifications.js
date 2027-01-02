/* Browser-only, account-bound activity taps. Notification payloads never supply a route. */
window.ravnWebActivity=(()=>{
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 const valid=x=>typeof x==='string'&&uuid.test(x);
 const account=()=>{try{return community.identity()}catch{return null}};
 const active=id=>!!id&&window.ravnMemberReadyAccount===id&&account()===id&&!document.querySelector('#new-password-form');
 let pending=null,processing=false,retry=false,member=null,seen=null,dialog=null,foreground=null,deliveryEpoch=0,audioPrimed=false;
 const sectionNames={feed:'Feed and Stories',story:'Stories',reels:'Reels',arena:'Arena',tag:'Tag Challenge',reel_challenge:'Reel Challenge',people:'People',profile:'Profile',wings:'Wings',wings_response:'Wings'};
 const sections=section=>section==='feed'?['feed','story']:section==='arena'?['arena','tag','reel_challenge']:section==='wings'?['wings','wings_response']:[section];
 const unavailable=()=>toast('This notification is no longer available.');
 function receive(member,activity){
  if(!valid(member)||!valid(activity))return false;
  pending={member,activity,until:Date.now()+300000};void drain();return true;
 }
 function captureHash(){
  const match=location.hash.match(/^#\/notification\/([^/]+)\/([^/]+)$/i);
  if(!match)return false;
  // Erase private identifiers from the address bar before the gateway records a destination.
  history.replaceState(history.state,'','#/repbook');
  receive(match[1],match[2]);return true;
 }
 async function drain(){
  if(!pending||document.hidden||document.querySelector('#new-password-form'))return;
  if(processing){retry=true;return}
  const target=pending;
  if(Date.now()>target.until){pending=null;return}
  const user=account();
  if(!active(user))return; // Wait for actual member restoration, including email/age checks.
  if(user!==target.member){pending=null;return}
  processing=true;
  try{
   const {data}=await community.client.auth.getSession();
   if(!active(user)||data?.session?.user?.id!==user||pending!==target)return;
   if(!await window.ravnBell.refresh()||!active(user)||pending!==target)return;
   const row=window.ravnBell.rows().find(r=>r.serverId===target.activity);
   if(!row){pending=null;unavailable();return}
   if(!await window.loadCommunity({readOnly:true})||!active(user)||pending!==target)return;
   const current=(await community.client.auth.getSession())?.data?.session;
   if(!active(user)||current?.user?.id!==user||pending!==target)return;
   pending=null;
   if(await window.ravnOpenActivityNotification(user,row)){
    if(active(user))await window.ravnBell.markRead([row.serverId]);
   }
  }catch{/* Leave the member's current screen and unread state unchanged on errors. */}
  finally{processing=false;if(retry){retry=false;void drain()}}
 }
 function closeForeground(){if(foreground){foreground.remove();foreground=null}}
 function resetDelivery(){closeForeground();member=null;seen=null;deliveryEpoch++;audioPrimed=false}
 function showForeground(user,rows,current){
  if(!current()||document.hidden||!rows.length)return;
  closeForeground();
  const row=rows[0],b=document.createElement('button');
  b.type='button';b.className='toast ravn-foreground-alert';
  b.textContent=rows.length===1?'New activity in '+(sectionNames[row.section]||'Repbook')+' · Tap to open':rows.length+' new activities · Tap to open latest';
  b.setAttribute('aria-label',b.textContent);b.style.textAlign='left';
  b.addEventListener('click',()=>{if(!current())return;closeForeground();receive(user,row.serverId)},{once:true});
  foreground=b;document.body.appendChild(b);
  setTimeout(()=>{if(foreground===b)closeForeground()},8000);
 }
 async function observe(){
  const user=account();
  if(!active(user)){resetDelivery();return}
  if(user!==member){resetDelivery();member=user}
  const ticket=deliveryEpoch,current=()=>ticket===deliveryEpoch&&member===user&&active(user);
  const rows=window.ravnBell.rows().filter(r=>valid(r.serverId));
  // Establish the first successful authenticated snapshot without replaying
  // historical notifications. OS permission must not gate foreground alerts.
  const fresh=seen?rows.filter(r=>!r.readAt&&!seen.has(r.serverId)):[];
  if(!seen)seen=new Set();
  for(const row of rows)seen.add(row.serverId);
  if(!fresh.length)return;
  const stillUnread=row=>current()&&window.ravnBell.rows().some(x=>x.serverId===row.serverId&&!x.readAt);
  const fallback=[];
  let worker=null;
  try{if(window.ravnDeviceNotificationsEnabled?.())worker=await navigator.serviceWorker?.getRegistration()}catch{}
  if(!current())return;
  for(const row of fresh){
   if(!stillUnread(row))continue;
   if(worker?.active&&window.ravnDeviceNotificationsEnabled?.()){
    try{
     await worker.showNotification('Ravnsouth',{body:'New activity in '+(sectionNames[row.section]||'Repbook')+'. Tap to open.',tag:'ravn-activity-'+row.serverId,data:{member:user,activity:row.serverId}});
     continue;
    }catch{/* Permission or service worker can fail; show the in-page alert. */}
   }
   fallback.push(row);
  }
  if(!current())return;
  showForeground(user,fallback.filter(stillUnread),current);
  if(!document.hidden)try{repbookSounds.bell()}catch{}
 }
 function closeList(){if(dialog){const d=dialog;dialog=null;d.remove();}}
 async function showSection(section,target){
  const user=account();if(!active(user)||!Object.hasOwn(sectionNames,section)||(target&&!valid(target)))return;
  closeList();const d=document.createElement('dialog');dialog=d;d.className='vs-dialog';d.setAttribute('aria-label',sectionNames[section]+' activity');
  const heading=document.createElement('h2');heading.textContent=sectionNames[section]+' activity';
  const close=document.createElement('button');close.type='button';close.className='vs-close';close.textContent='×';close.setAttribute('aria-label','Close');close.onclick=()=>d.close();
  const list=document.createElement('div');list.textContent='Loading activity…';d.append(close,heading,list);document.body.append(d);d.addEventListener('close',()=>{if(dialog===d)closeList()},{once:true});d.showModal();
  await window.ravnBell.refresh();
  if(!active(user)||dialog!==d)return;
  const rows=window.ravnBell.rows().filter(r=>sections(section).includes(r.section)&&(!target||r.targetId===target));
  list.replaceChildren();
  if(!rows.length){const p=document.createElement('p');p.textContent='No recent activity.';list.append(p);return}
  for(const row of rows){
   const p=document.createElement('p'),b=document.createElement('button');b.type='button';b.className='btn-outline';
   b.textContent=row.message.charAt(0).toUpperCase()+row.message.slice(1)+(row.readAt?'':' · New')+(row.time?' · '+new Date(row.time).toLocaleString('en-GB'):'');
   b.addEventListener('click',()=>{if(!active(user))return;closeList();receive(user,row.serverId)});p.append(b);list.append(p);
  }
 }
 // Counters are the only notification entry points: a tap on a number opens that section's activity.
 // A normal tap on the existing icon still opens its existing destination.
 document.addEventListener('click',event=>{
  const badge=event.target.closest('[data-ravn-count]');
  if(!badge||badge.hidden||event.defaultPrevented)return;
  event.preventDefault();event.stopImmediatePropagation();
  void showSection(badge.dataset.ravnCount,badge.dataset.ravnTarget||null);
 },true);
 document.addEventListener('keydown',event=>{
  if(event.key!=='ArrowDown')return;
  const badge=event.target.closest('.ravn-count-host')?.querySelector('[data-ravn-count]:not([hidden])');
  if(!badge)return;event.preventDefault();event.stopImmediatePropagation();void showSection(badge.dataset.ravnCount,badge.dataset.ravnTarget||null);
 },true);
 window.addEventListener('ravn:activity-refreshed',observe);
 window.addEventListener('ravn:member-ready',()=>{resetDelivery();void drain()});
 window.addEventListener('ravn:member-cleared',()=>{closeList();resetDelivery()});
 // The website can play its existing incoming chime after a genuine user
 // gesture; ordinary Safari tabs do not need OS notification permission.
 document.addEventListener('click',()=>{if(!audioPrimed&&active(account())){audioPrimed=true;try{repbookSounds.unlock()}catch{}}},true);
 window.addEventListener('focus',()=>void drain());
 window.addEventListener('pageshow',()=>void drain());
 window.addEventListener('hashchange',()=>{captureHash();void drain()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void drain()});
 navigator.serviceWorker?.addEventListener('message',event=>{
  const source=event.source?.scriptURL;
  if(!source||new URL(source).origin!==location.origin||new URL(source).pathname!=='/repbook-alerts.js')return;
  if(event.data?.type==='ravn-activity-click')receive(event.data.member,event.data.activity);
 });
 // Update an already registered worker; don't request permission or register for users who opted out.
 window.addEventListener('ravn:member-ready',()=>{if(window.ravnDeviceNotificationsEnabled?.())void navigator.serviceWorker?.getRegistration().then(reg=>reg?.update()).catch(()=>{})});
 captureHash();
 return {receive,drain,observe};
})();
