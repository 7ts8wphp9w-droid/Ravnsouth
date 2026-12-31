"""Android-only: account-verified routing to existing activity destinations."""
from pathlib import Path
import shutil
base = Path(__file__).resolve().parent
www = base / 'www'
def replace(file, old, new):
    p = www/file
    text = p.read_text()
    assert text.count(old) == 1, (file, old, text.count(old))
    p.write_text(text.replace(old, new))

shutil.copyfile(base/'store-billing/activity-notifications.js', www/'activity-notifications.js')
replace('index.html', '<script defer src="./central-bell.js"></script>',
        '<script defer src="./central-bell.js"></script><script defer src="./activity-notifications.js"></script>')
replace('central-bell.js', 'unreadTotal=safeCount(data.unread);signal();return true;',
        "unreadTotal=safeCount(data.unread);signal();window.dispatchEvent(new Event('ravn:activity-refreshed'));return true;")
f = 'vault-social.3ef5f6b6.js'
# No duplicate generic device banners for targeted authenticated activity.
# Existing section counters and Wings conversation-specific local notifications remain.
replace(f, 'if(key===deviceKey()&&enabled())await window.androidNotifications.alert();',
        '/* Device banners are issued by the authenticated activity refresh observer. */')
replace(f, 'function openMediaViewer(item, feedItems=null){',
        'function openMediaViewer(item, feedItems=null, notification=false){')
replace(f, 'void window.ravnBell.markTarget(item.id);',
        'if(!notification)void window.ravnBell.markTarget(item.id);')
replace(f, 'function openDialog(html,label){', '''// Resolve only a fresh server activity row against the signed-in member's
// authorised snapshot. An Android intent provides no route or content.
window.ravnOpenActivityNotification=async (account,row)=>{
 const valid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
 const current=()=>s.joined&&community.identity()===account;
 if(!current()||!valid(row.serverId))return false;
 const go=route=>{if(!current())return false;if(path()===route)render();else navto(route);return current()&&path()===route};
 const target=row.targetId,category=row.category;
 const unavailable=()=>{if(current())toast('This notification is no longer available.');return false};
 if(category==='follow'){
  if(!valid(row.actor)||target!==row.actor||!people.some(person=>person.id===target))return unavailable();
  return go('/repbook/member/'+target);
 }
 if(['tag_invite','tag_response','tag_result'].includes(category)){
  if(!valid(target))return unavailable();
  const match=tagMatches.get(target);
  if(!match||![match.creator_id,match.challenger_id].includes(account))return unavailable();
  if(!go('/repbook/challenges'))return false;
  openDialog('<h2>Tag Challenge</h2>'+tagCard(match),'Tag Challenge').querySelectorAll('[data-media]').forEach(loadTile);
  return true;
 }
 if(category==='award')return go('/repbook/achievements');
 if(category==='expiry'){
  const result=expiryAlerts.find(a=>a.key==='expiry/'+target);
  if(!valid(target)||!result)return unavailable();
  if(!go('/profile'))return false;
  openDialog('<h2>Content expiry</h2><p>'+esc(result.message)+'</p>','Content expiry');return true;
 }
 if(category==='wings'||category==='wings_response'||category==='wings_invite'){
  if(!valid(target))return unavailable();
  const invite=category==='wings_invite'?String(row.key||'').match(/^wing-invite\\/([0-9a-f-]{36})$/i)?.[1]:null;
  if(category==='wings_invite'&&!valid(invite))return unavailable();
  return window.repbookMessenger.openActivityNotification(account,target,invite);
 }
 if(!['feed','reel','story','mention','rep','comment','reply','challenge'].includes(category)||!valid(target))return unavailable();
 const item=[...data.posts,...data.stories].find(x=>x.id===target&&mediaAvailable(x));
 if(!item)return unavailable();
 if(category==='feed'&&item.type!=='post'||category==='story'&&item.type!=='story'||category==='reel'&&(item.type!=='reel'||item.arenaMode)||category==='challenge'&&!item.arenaMode)return unavailable();
 const section=shareSection(item);if(!section)return unavailable();
 const comment=['comment','reply'].includes(category)?String(row.key||'').match(/^(?:comment|reply)\\/([0-9a-f-]{36})$/i)?.[1]:null;
 if(['comment','reply'].includes(category)&&(!valid(comment)||!data.storyComments[target]?.some(c=>c.id===comment)))return unavailable();
 if(!go('/repbook/'+section+'/'+target))return false;
 if(comment){
  const opener=[...document.querySelectorAll('[data-vs="comment"]')].find(el=>el.dataset.id===target);
  if(!opener)return unavailable();
  openCommentSheet(item,opener);
  const selected=[...document.querySelectorAll('.rep-comment-sheet[open] [data-comment-id]')].find(el=>el.dataset.commentId===comment);
  if(!selected)return unavailable();
  selected.tabIndex=-1;selected.focus({preventScroll:true});selected.scrollIntoView({block:'center'});
 }else if(item.type!=='post')openMediaViewer(item,[item],true);
 return true;
};
function openDialog(html,label){''')
# Validate the invitation/conversation against the current authorised inbox before opening.
m = 'repbook-messenger.js'
replace(m, 'function mount(){if(!root()||!connect())return;', '''async function openActivityNotification(account,chat,invite){
 if(!uid.test(account)||!uid.test(chat)||!connect()||me!==account||busy)return false;
 const generation=epoch;
 const current=()=>generation===epoch&&me===account&&community.identity()===account;
 try{
  const session=(await community.client.auth.getSession())?.data?.session;
  if(!current()||session?.user?.id!==account)return false;
  if(loading&&refreshWait)await refreshWait;
  if(!current())return false;
  const next=await rpc('list');
  if(!current()||!Array.isArray(next?.chats)||!Array.isArray(next?.invites))return false;
  if(invite?(!uid.test(invite)||!next.invites.some(i=>i.id===invite&&(!i.chat_id||i.chat_id===chat))):!next.chats.some(c=>c.id===chat))return false;
  if(path()!==route)navto(route);
  if(!current()||!root()||path()!==route)return false;
  inbox=next;initialized=true;badge();paintList();
  if(invite){
   invites();
   const button=[...document.querySelectorAll('[data-dm-dialog] [data-dm="accept"]')].find(b=>b.dataset.id===invite);
   if(!button)return false;
   button.scrollIntoView({block:'center'});button.focus({preventScroll:true});
   return true;
  }
  await open(chat);return current()&&selected===chat;
 }catch{return false}
}
function mount(){if(!root()||!connect())return;''')
replace(m, 'openNotification,sync(){', 'openNotification,openActivityNotification,sync(){')
print('PASS: Android activity tap routing overlay applied; generic device alerts removed')
