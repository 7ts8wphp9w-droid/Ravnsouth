"""Apply the four verified Jan 2 website hotfixes to the tested build-22 payload.

Use only the relevant functions from the immutable approved website revision.
Keep Android's billing/native notification/routing/expiry overlays separate.
"""
from pathlib import Path
import subprocess

base=Path(__file__).resolve().parent
www=base/'www'
approved='1709c5c22bd86fc50440d90df5cee451c6c6c6f0'

def web(name):
    return subprocess.check_output(['git','-C',str(base.parent),'show',f'{approved}:{name}'],text=True)

def mutate(name, fn):
    p=www/name
    p.write_text(fn(p.read_text()))

def replace(s,old,new):
    assert s.count(old)==1,(old[:120],s.count(old))
    return s.replace(old,new)

def between(s,start,end):
    assert s.count(start)==1,(start,s.count(start))
    a=s.index(start);b=s.index(end,a+len(start));return s[a:b]

def line(s,start):
    assert s.count(start)==1,(start,s.count(start))
    a=s.index(start);return s[a:s.index('\n',a)]

def use(s,src,start,end):
    return replace(s,between(s,start,end),between(src,start,end))

def use_line(s,src,start):
    return replace(s,line(s,start),line(src,start))

# People suggestions use the same RLS-filtered visible profiles and follow graph.
def people_and_profile(s):
    src=web('vault-social.3ef5f6b6.js')
    s=use_line(s,src,' people=live.profiles.filter(')
    s=replace(s,'function directoryResults(){',between(src,'// Suggestions reuse the signed-in member','function directoryResults(){')+'function directoryResults(){')
    s=replace(s,'return `<ul class="rep-people-list" aria-label="Members">','return `${directorySuggestions()}<ul class="rep-people-list" aria-label="Members">')
    s=replace(s,'<div class="vs-profile-head card">','<div class="vs-profile-head card"${own?\' data-own-profile\':\'\'}>')
    s=replace(s," const section=link.dataset.ravnOpenSection,expected=link.getAttribute('href').slice(1),member=community.identity();"," const section=link.dataset.ravnOpenSection,expected=link.getAttribute('href').slice(1),member=community.identity();\n if(section==='profile')return; // Own rendered Profile is acknowledged after the authenticated refresh.")
    s=replace(s," if(shared)document.title='ravnsouth · Shared '+shared.type;\n hydrate();\n};"," if(shared)document.title='ravnsouth · Shared '+shared.type;\n hydrate();\n if(p==='/profile'&&document.querySelector('main.page [data-own-profile]'))window.dispatchEvent(new Event('ravn:profile-viewed'));\n};")
    return s
mutate('vault-social.3ef5f6b6.js',people_and_profile)
marker='/* People recommendations: reuse the existing glass profile pills. */'
css=web('repbook.1809c2f0.css')
assert css.count(marker)==1
mutate('repbook.1809c2f0.css',lambda s:s.rstrip()+'\n\n'+css[css.index(marker):].rstrip()+'\n')

# Keep the existing native bridge and unread event; enable acknowledgement only
# for the ready, session-verified account viewing its own rendered profile.
def member_ready(s):
    s=replace(s," account=null;awaitingConfirmation=null;ready=false;issue='';community.clear();"," window.ravnMemberReadyAccount=null;account=null;awaitingConfirmation=null;ready=false;issue='';community.clear();")
    s=replace(s,"if(ticket===generation){pendingUser=null;render();if(account){if(!recovering)window.dispatchEvent(new Event('ravn:member-ready'));","if(ticket===generation){pendingUser=null;window.ravnMemberReadyAccount=account&&!recovering?account.id:null;render();if(account){if(!recovering)window.dispatchEvent(new Event('ravn:member-ready'));")
    return s
mutate('member-entrance.js',member_ready)
def profile_ack(s):
    src=web('section-activity.js')
    s=replace(s,'readVersion=0;','readVersion=0,profileReadFlight=null;')
    s=replace(s,'async function markRead(ids){','async function markRead(ids,guard=()=>true){')
    s=replace(s,"   const {error}=await community.client.rpc('ravn_member_bell_read',{p_ids:safe});","   const session=(await community.client.auth.getSession())?.data?.session;\n   if(session?.user?.id!==member||ticket!==generation||account()!==member||!guard())return false;\n   const {error}=await community.client.rpc('ravn_member_bell_read',{p_ids:safe});")
    block=between(src,' // Only acknowledge the authenticated member',' function unread(){')
    block=replace(block,'void markRead(ids).finally','void markRead(ids,()=>profileVisible(member)).finally')
    s=replace(s,' function unread(){',block+' function unread(){')
    # Native auth may restore while already on the profile; refresh after member readiness.
    s=replace(s," window.addEventListener('focus',()=>void refresh());"," window.addEventListener('ravn:member-ready',()=>void refresh());window.addEventListener('focus',()=>void refresh());")
    return s
mutate('central-bell.js',profile_ack)

# Use only the web UI/selection functions; leave Android openNotification,
# openActivityNotification, refreshForPull, bellRows, native notification alert,
# auth and history handling intact.
def wings(s):
    src=web('repbook-messenger.js')
    for start in ('const glyph=','function layout(dock)','function paintHeader()','function paintThread({older=false}={}'):
        s=use_line(s,src,start)
    s=use(s,src,'function groupPicker(chat=null){','function invites(){')
    s=replace(s,"else if(action==='invite')groupPicker(active());","else if(action==='invite'){const chat=active();if(chat?.group&&!chat.blocked)groupPicker(chat);}")
    s=use(s,src,"else if(action==='choose-member')","else if(action==='accept'")
    return s
mutate('repbook-messenger.js',wings)

def cache(s):
    for old,new in (
      ('repbook.1809c2f0.css?v=tag-member-glass2','repbook.1809c2f0.css?v=android23-people'),
      ('vault-social.3ef5f6b6.js?v=1.0.10-tag-member-glass2','vault-social.3ef5f6b6.js?v=android23-profile-people'),
      ('repbook-messenger.js?v=0.2.4-beta','repbook-messenger.js?v=android23-private-chat'),
      ('src="./central-bell.js"','src="./central-bell.js?v=android23-profile'),
    ):
        s=replace(s,old,new)
    return s
mutate('index.html',cache)
print('PASS: Jan 2 website People, Profile read, distinct invitation and new private-chat hotfixes staged for Android only from '+approved)
