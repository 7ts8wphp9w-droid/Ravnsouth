"""Android-only private conversation notification routing; no cloud push or web changes."""
from pathlib import Path
base=Path(__file__).resolve().parent
www=base/'www'
def replace(file,old,new):
    p=www/file;s=p.read_text();assert s.count(old)==1,(file,old,s.count(old));p.write_text(s.replace(old,new))
m='repbook-messenger.js'
# Baseline the initial inbox; alert only when new unread messages arrive on an existing signed-in account.
replace(m,'const before=total();const d=await rpc(\'list\');','const before=total(),previous=new Map(inbox.chats.map(c=>[c.id,Number(c.unread||0)]));const d=await rpc(\'list\');')
replace(m,'alertsReady=true;if(root()){',"""if(alertsReady){
 for(const c of inbox.chats){
  if(uid.test(c.id)&&Number(c.unread||0)>(previous.get(c.id)||0)&&(!inRoute()||selected!==c.id||document.hidden))
   void window.androidNotifications?.alertWings(me,c.id);
 }
}alertsReady=true;if(root()){""")
# Never treat a chat ID as a member ID (the existing /messenger/<member> route creates a direct conversation).
# Refresh via the signed-in inbox RPC and only open a chat present in that authorised response.
replace(m,'const avatars=new Map();',"""let notificationTarget=null,notificationOpening=false;
const avatars=new Map();""")
replace(m,'function mount(){if(!root()||!connect())return;void window.ravnBell.markSection(\'wings_response\');',"""async function openNotification(member,chat){
 if(!uid.test(member)||!uid.test(chat)||!connect()||me!==member)return false;
 notificationTarget={member,chat,until:Date.now()+300000};
 if(path()!==route){location.hash='#'+route;return true}
 if(root())void openPendingNotification();
 return true;
}
async function openPendingNotification(){
 const target=notificationTarget;
 if(!target||notificationOpening||!root()||path()!==route||busy)return;
 if(Date.now()>target.until){notificationTarget=null;return}
 if(!connect()||me!==target.member){notificationTarget=null;return}
 notificationOpening=true;
 const generation=epoch,host=root();
 try{
  const session=(await community.client.auth.getSession())?.data?.session;
  if(session?.user?.id!==target.member){if(notificationTarget===target)notificationTarget=null;return}
  if(generation!==epoch||me!==target.member||notificationTarget!==target||root()!==host||path()!==route)return;
  if(loading&&refreshWait)await refreshWait;
  if(generation!==epoch||me!==target.member||notificationTarget!==target||root()!==host||path()!==route)return;
  const next=await rpc('list');
  if(generation!==epoch||me!==target.member||notificationTarget!==target||root()!==host||path()!==route||busy)return;
  if(!Array.isArray(next?.chats)||!next.chats.some(c=>c.id===target.chat)){
    notificationTarget=null;status('This conversation is no longer available.',true);return;
  }
  inbox=next;initialized=true;badge();paintList();notificationTarget=null;
  await open(target.chat);
 }catch{if(generation===epoch&&notificationTarget===target){notificationTarget=null;status('Could not open the conversation. Try again from Wings.',true)}}
 finally{notificationOpening=false;if(notificationTarget&&root()&&path()===route&&(notificationTarget!==target||root()!==host))void openPendingNotification()}
}
function mount(){if(!root()||!connect())return;void window.ravnBell.markSection('wings_response');""")
replace(m,'const member=path().startsWith(route+\'/\')?',"""if(notificationTarget&&path()===route){void openPendingNotification();return}
const member=path().startsWith(route+'/')?""")
replace(m,'{layout,mount,navLink,bellRows,unreadCount,refreshForPull,sync(){','{layout,mount,navLink,bellRows,unreadCount,refreshForPull,openNotification,sync(){')
# An existing session may restore without a navigation event. Notify the native bridge
# only after the Android member entrance has loaded and rendered the authenticated account.
replace('member-entrance.js','if(ticket===generation){pendingUser=null;render();if(account)void (premiumSandbox.enabled()?premiumSandbox:memberBilling).refresh()}',
'''if(ticket===generation){pendingUser=null;render();if(account){if(!recovering)window.dispatchEvent(new Event('ravn:member-ready'));void (premiumSandbox.enabled()?premiumSandbox:memberBilling).refresh()}}''')
# Wings messages have their own conversation-specific notification. Keep other activity alerts unchanged.
f='vault-social.3ef5f6b6.js'
replace(f,"if(!activityAlerts().some(row=>!previous.has(row.key)&&isUnreadAlert(row,read)))return;","if(!activityAlerts().some(row=>row.category!=='wings'&&!row.key.startsWith('wings-unread/')&&!previous.has(row.key)&&isUnreadAlert(row,read)))return;")
print('PASS: Android Wings notification routing applied; no website or iOS changes')
