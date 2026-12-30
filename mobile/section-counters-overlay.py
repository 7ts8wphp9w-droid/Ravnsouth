"""Android-only: remove the central bell and place muted unread counts on existing controls."""
from pathlib import Path
import shutil
base=Path(__file__).resolve().parent
www=base/'www'
def replace(file,old,new,count=1):
    p=www/file;s=p.read_text();assert s.count(old)==count,(file,old,s.count(old),count);p.write_text(s.replace(old,new))
def drop_between(file,start,end):
    p=www/file;s=p.read_text();assert s.count(start)==1,(file,start);a=s.index(start);b=s.index(end,a);p.write_text(s[:a]+s[b:])
shutil.copyfile(base/'store-billing'/'section-counts.css',www/'section-counts.css')
replace('index.html','<link rel="stylesheet" href="./android-safe-area.css">','<link rel="stylesheet" href="./android-safe-area.css"><link rel="stylesheet" href="./section-counts.css">')
f='vault-social.3ef5f6b6.js'
# Do not alter the original nav order, icon art, routes, content cards or controls.
drop_between(f,'function alertsButton(){','const deviceKey=')
drop_between(f,'async function showAlerts(){','const intro=()=>')
replace(f,'${alertsButton()}','')
replace(f,"  if(action==='alerts'){await showAlerts();return}\n",'')
replace(f,".map(([url,label,glyph])=>`<a href=\"#${url}\" ${active===url||url==='/repbook'&&active==='/repbook/feed'?'aria-current=\"page\"':''}>${icon(glyph)}<span>${label}</span></a>`).join('')",""" .map(([url,label,glyph])=>{
  const section={'/repbook':'feed','/repbook/reels':'reels','/repbook/challenges':'arena','/repbook/members':'people','/profile':'profile'}[url];
  return `<a href="#${url}" ${section?'class="ravn-count-host" data-ravn-open-section="'+section+'"':''} ${active===url||url==='/repbook'&&active==='/repbook/feed'?'aria-current="page"':''}>${icon(glyph)}<span>${label}</span>${section?window.ravnBell.badge(section):''}</a>`;
 }).join('')""")
# Clear the viewed section only; never clear both challenge types just for entering Arena.
# Capture the already-visible IDs and account before navigation, and acknowledge after route success.
replace(f,'function scheduleExpiry(){',"""document.addEventListener('click',event=>{
 const link=event.target.closest('[data-ravn-open-section]');if(!link||event.defaultPrevented)return;
 const section=link.dataset.ravnOpenSection,expected=link.getAttribute('href').slice(1),member=community.identity();
 const ids=section==='feed'?[...window.ravnBell.idsFor('feed'),...window.ravnBell.idsFor('story')]:window.ravnBell.idsFor(section);
 setTimeout(()=>{if(community.identity()===member&&path()===expected)void window.ravnBell.markRead(ids)},0);
});
function scheduleExpiry(){""")
# Preserve existing story/reel/challenge previews; show only a count on their current tiles.
replace(f,'function previewTile(item,label) {','''function previewTile(item,label) {
 const activitySection=item.arenaMode==='tag'?'tag':item.arenaMode==='reel'?'reel_challenge':item.type==='story'?'story':item.type==='reel'?'reels':'feed';''')
replace(f,'class="vs-story rep-own-story rep-media-stage"','class="vs-story rep-own-story rep-media-stage ravn-count-host"')
replace(f,"${cover}${editor.overlay(item.effects)}<strong>${esc(label)}</strong>","${cover}${editor.overlay(item.effects)}<strong>${esc(label)}</strong>${window.ravnBell.badge(activitySection,item.id)}")
replace(f,' if(!mediaAvailable(item))return;\n const caption=',' if(!mediaAvailable(item))return;\n void window.ravnBell.markTarget(item.id);\n const caption=')
replace(f,'<article class="card"><h3>Tag Challenge</h3>${tagCard(match)}</article>','<article class="card"><h3 class="ravn-match-title">Tag Challenge${window.ravnBell.badge(\'tag\',match.challenge_id)}</h3>${tagCard(match)}</article>')
replace(f,"   if(match)openDialog('<h2>Tag Challenge</h2>'+tagCard(match),'Tag Challenge').querySelectorAll('[data-media]').forEach(loadTile);","   if(match){void window.ravnBell.markTarget(match.challenge_id,'tag');openDialog('<h2>Tag Challenge</h2>'+tagCard(match),'Tag Challenge').querySelectorAll('[data-media]').forEach(loadTile);}")
replace(f,"    composer('reel',null,'tag',id);","    void window.ravnBell.markTarget(id,'tag');composer('reel',null,'tag',id);")
# Existing two Arena upload circles, same order/click behavior/labels.
replace('arena-overview.js','<span class="arena-circle">${icon}</span>','<span class="arena-circle ravn-count-host">${icon}${window.ravnBell.badge(type===\'tag\'?\'tag\':\'reel_challenge\')}</span>')
m='repbook-messenger.js'
replace(m,"function badge(){document.querySelectorAll('[data-dm-badge]').forEach(el=>{el.textContent=total()>99?'99+':String(total());el.hidden=!total();});window.dispatchEvent(new Event('ravn:bell'));}","""function badge(){document.querySelectorAll('[data-dm-badge]').forEach(el=>{const n=inbox.invites.length;el.textContent=n>99?'99+':String(n);el.hidden=!n;el.setAttribute('aria-label',n+' group invitations')});window.dispatchEvent(new Event('ravn:bell'));}
function unreadCount(){let current;try{current=community.identity()}catch{return null}return initialized&&current===me?total():null;}""")
replace(m,"function navLink(){return '<a class=\"rep-glass dm-navlink\" href=\"#'+route+'\" aria-label=\"Messenger\">'+wing+'</a>';}","function navLink(){return '<a class=\"rep-glass dm-navlink ravn-count-host\" href=\"#'+route+'\" aria-label=\"Messenger\">'+wing+window.ravnBell.badge('wings')+'</a>';}")
# Keep the Wings invitations control, but use its group glyph, not a notification bell.
replace(m,"<button class=\"dm-glass dm-alert\" data-dm=\"invites\" aria-label=\"Messenger notifications\">'+icon('bell')+'<span class=\"dm-badge\" data-dm-badge hidden></span>","<button class=\"dm-glass dm-alert ravn-count-host\" data-dm=\"invites\" aria-label=\"Group invitations\">'+icon('people')+'<span class=\"ravn-chat-count\" data-dm-badge hidden></span>")
replace(m,"class=\"dm-chat '+(c.id===selected?","class=\"dm-chat ravn-count-host '+(c.id===selected?")
replace(m,"+faces+'</button>';","+faces+(Number(c.unread)>0?'<span class=\"ravn-chat-count\" aria-hidden=\"true\">'+(Number(c.unread)>99?'99+':Number(c.unread))+'</span>':'')+'</button>';")
# Keep all existing invitation actions; unread messages are now on the conversations themselves.
p=www/m;s=p.read_text();a=s.index("function invites(){");b=s.index("function report(",a);chunk=s[a:b]
head=chunk.index("+(inbox.invites.length?")
chunk="function invites(){dialog('Group invitations','<h3>Group invitations</h3>'"+chunk[head:]
p.write_text(s[:a]+chunk+s[b:])
replace(m,'if(generation===epoch){c.unread=0;badge();paintList();}','if(generation===epoch){c.unread=0;void window.ravnBell.markTarget(id,\'wings\');badge();paintList();}')
replace(m,'function mount(){if(!root()||!connect())return;','function mount(){if(!root()||!connect())return;void window.ravnBell.markSection(\'wings_response\');')
replace(m,'{layout,mount,navLink,bellRows,refreshForPull,sync(){','{layout,mount,navLink,bellRows,unreadCount,refreshForPull,sync(){')
print('PASS: Android section-count overlay applied; original layout retained.')

