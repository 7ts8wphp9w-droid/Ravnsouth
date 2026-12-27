"""Prepare the shared authenticated section-activity client on Android only."""
from pathlib import Path
import shutil
base=Path(__file__).resolve().parent
www=base/'www'
def replace(file,old,new):
    p=www/file;s=p.read_text();assert s.count(old)==1,(file,old,s.count(old));p.write_text(s.replace(old,new))
shutil.copyfile(base/'store-billing'/'central-bell.js',www/'central-bell.js')
replace('index.html','<script defer src="./android-notifications.js"></script>','<script defer src="./android-notifications.js"></script><script defer src="./central-bell.js"></script>')
f='vault-social.3ef5f6b6.js'
replace(f,'function activityAlerts(){','function legacyActivityAlerts(){')
replace(f,'function readAlertKeys(){', '''function activityAlerts(){
 const remote=window.ravnBell.rows(), keys=new Set(remote.map(r=>r.key));
 const wingTargets=new Set(remote.filter(r=>r.category==='wings'||r.category==='wings_invite').map(r=>r.targetId));
 const wings=(window.repbookMessenger.bellRows?.()||[]).filter(r=>!wingTargets.has(r.targetId));
 return [...remote,...legacyActivityAlerts().filter(r=>!keys.has(r.key)),...wings].sort((a,b)=>b.time-a.time);
}
function isUnreadAlert(row,read){return row.serverId?!row.readAt:!read.has(row.key)}
function readAlertKeys(){''')
replace(f,'const read=readAlertKeys(),count=activityAlerts().filter(row=>!read.has(row.key)).length;', 'const read=readAlertKeys(),count=window.ravnBell.unread()+activityAlerts().filter(row=>!row.serverId&&isUnreadAlert(row,read)).length;')
replace(f,"${count?'<strong>'+count+'</strong>':''}","${count?'<strong>'+Math.min(count,99)+(count>99?'+':'')+'</strong>':''}")
replace(f,'!previous.has(row.key)&&!read.has(row.key)','!previous.has(row.key)&&isUnreadAlert(row,read)')
replace(f,'function showAlerts(){\n const rows=activityAlerts(),read=readAlertKeys();','''async function showAlerts(){
 const memberId=community.identity();await Promise.race([window.ravnBell.refresh(),new Promise(resolve=>setTimeout(resolve,1500))]);if(community.identity()!==memberId)return;
 const rows=activityAlerts(),read=readAlertKeys();''')
replace(f,"  if(row.matchId)return `<p><button class=\"btn-outline\" data-vs=\"tag-match\"", """  if(row.serverId||row.category==='wings-fallback'){
   const label=(row.actor?member(row.actor).name+' ':'')+row.message+(isUnreadAlert(row,read)?' · New':'');
   if(row.matchId)return `<p><button class="btn-outline" data-vs="tag-match" data-id="${esc(row.matchId)}">${esc(label)}</button></p>`;
   const target=[...data.posts,...data.stories].find(item=>item.id===row.targetId);
   let route=row.category.startsWith('wings')?'/repbook/messenger':row.category==='follow'&&row.actor?'/repbook/member/'+row.actor:row.category==='award'?'/profile':row.category==='expiry'?'/profile':row.category==='challenge'?'/repbook/challenges':row.category==='reel'?'/repbook/reels':'/repbook';
   if(target&&['feed','reel','story','mention','rep','comment','reply','challenge'].includes(row.category))route='/repbook/'+shareSection(target)+'/'+target.id;
   return `<p><a class="btn-outline" href="#${esc(route)}" data-bell-link>${esc(label)}</a></p>`;
  }
  if(row.matchId)return `<p><button class="btn-outline" data-vs="tag-match" """)
replace(f," document.querySelector('[data-vs=\"alerts\"]').outerHTML=alertsButton();", """ alertsDialog.addEventListener('click',event=>{if(event.target.closest('[data-bell-link]'))alertsDialog.close()});
 void window.ravnBell.markRead(rows.filter(r=>r.serverId&&isUnreadAlert(r,read)).map(r=>r.serverId));
 document.querySelectorAll('[data-vs="alerts"]').forEach(el=>{el.outerHTML=alertsButton()});""")
replace(f,'const intro=()=>', '''window.addEventListener('ravn:bell',()=>{try{if(s.joined)document.querySelectorAll('[data-vs="alerts"]').forEach(el=>{el.outerHTML=alertsButton()})}catch{}});
const intro=()=>''')
replace(f,"if(action==='alerts'){showAlerts();return}","if(action==='alerts'){await showAlerts();return}")
replace(f,'const version=++feedVersion,me=community.identity(),live=await community.snapshot({claimHonours:!readOnly});','const version=++feedVersion,me=community.identity(),live=await community.snapshot({claimHonours:!readOnly});void window.ravnBell.refresh();')
m='repbook-messenger.js'
replace(m,"function badge(){document.querySelectorAll('[data-dm-badge]').forEach(el=>{el.textContent=total()>99?'99+':String(total());el.hidden=!total();});}","function badge(){document.querySelectorAll('[data-dm-badge]').forEach(el=>{el.textContent=total()>99?'99+':String(total());el.hidden=!total();});window.dispatchEvent(new Event('ravn:bell'));}")
# The existing Wings inbox remains intact; the header only has the central activity counter.
replace(m,"function navLink(){return '<a class=\"rep-glass dm-navlink\" href=\"#'+route+'\" aria-label=\"Messenger\">'+wing+'<span class=\"dm-badge\" data-dm-badge '+(total()?'':'hidden')+'>'+ (total()>99?'99+':total())+'</span></a>';}","function navLink(){return '<a class=\"rep-glass dm-navlink\" href=\"#'+route+'\" aria-label=\"Messenger\">'+wing+'</a>';}")
replace(m,'window.repbookMessenger={layout,mount,navLink,refreshForPull,sync(){','''function bellRows(){
  let id;try{id=community.identity()}catch{return []}if(id!==me)return [];
  return [...inbox.chats.filter(c=>Number(c.unread)>0).map(c=>({key:'wings-unread/'+c.id+'/'+c.unread,category:'wings-fallback',targetId:c.id,time:0,message:'Wings: '+c.unread+' unread '+(Number(c.unread)===1?'message':'messages')+' in '+label(c)})),...inbox.invites.map(i=>({key:'wings-invite-old/'+i.id,category:'wings-fallback',targetId:i.chat_id||null,time:Date.parse(i.created_at)||0,message:'Wings: a group invitation is waiting'}))];
 }
 window.repbookMessenger={layout,mount,navLink,bellRows,refreshForPull,sync(){''')

