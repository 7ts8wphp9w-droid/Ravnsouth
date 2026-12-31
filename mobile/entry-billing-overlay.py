"""Apply entry payment gate only to staged Android assets, preserving existing login and native hotfixes."""
from pathlib import Path
import shutil
base=Path(__file__).resolve().parent
www=base/'www'
def patch(file,old,new):
 p=www/file;s=p.read_text()
 assert s.count(old)==1,(file,old,s.count(old))
 p.write_text(s.replace(old,new))
shutil.copyfile(base/'store-billing/android-entry.js',www/'android-entry.js')
p=www/'index.html'
s=p.read_text()
import re
s,n=re.subn(r'(<script defer src="./member-entrance\.js[^"]*"></script>)',r'<script defer src="./android-entry.js"></script>\1',s)
assert n==1;p.write_text(s)
f='member-entrance.js'
patch(f,'let awaitingConfirmation=null, pendingUser=null, preserveLocal=false;',
 'let awaitingConfirmation=null, pendingUser=null, preserveLocal=false, entryUser=null, entryState=null, entryBusy=false, entryNotice="";')
patch(f,"if(!auth && route!=='/' && /^\\/[a-z0-9/-]+$/i.test(route)){",
 "if(!auth && route!=='/' && route!=='/join-payment' && /^\\/[a-z0-9/-]+$/i.test(route)){")
patch(f,"const welcome=ready&&!issue&&!account&&!awaitingConfirmation&&!auth;","const welcome=ready&&!issue&&!account&&!awaitingConfirmation&&!entryUser&&!auth;")
patch(f,"else if(account)body=",'''else if(entryUser){
      const test=entryState?.environment==='sandbox';
      const available=entryState?.ready===true;
      body=`<section class="gate-form"><h1>Complete your membership</h1><p>Repbook, Arena and Journal access costs £4.99 once. Optional monthly subscriptions are separate. ${test?'Test purchase only: proceed only when Google Play shows a test payment method.':''}</p><p role="status">${esc(entryNotice||(entryState?.pending?'A payment may already be pending. Restore or check access; do not buy again.':available?'Pay once using Google Play.':'Payment verification is unavailable. Do not pay again.'))}</p><button class="gate-primary" type="button" data-entry="purchase" ${!available||entryBusy||entryState?.pending?'disabled':''}>${test?'Test £4.99 access':'Pay £4.99 once'}</button><button class="gate-secondary" type="button" data-entry="restore" ${!available||entryBusy?'disabled':''}>Restore access</button><button class="gate-secondary" type="button" data-entry="status" ${entryBusy?'disabled':''}>Check access</button><a href="#/contact">Contact support</a><button class="gate-secondary" type="button" data-logout>Log out</button></section>`;
    }
    else if(account)body=''')
patch(f,"!auth&&ready&&!issue&&!awaitingConfirmation?","!auth&&ready&&!issue&&!awaitingConfirmation&&!entryUser?")
patch(f,"account=null;awaitingConfirmation=null;ready=false;issue='';","account=null;awaitingConfirmation=null;entryUser=null;entryState=null;entryBusy=false;entryNotice='';ready=false;issue='';")
patch(f,"        const referredChallenge=await community.prepare(user);",'''        if(!user.email_confirmed_at)throw Error('Verify your email to continue.');
        const entry=await window.ravnEntry.status(user);
        if(ticket!==generation)return;
        if(entry.access!==true){
          entryUser=user;entryState=entry;ready=true;pendingUser=null;
          if(!recovering&&path()!=='/join-payment')navto('/join-payment');
          render();return;
        }
        const referredChallenge=await community.prepare(user);''')
patch(f,"['/signup','/login','/verify-email'].includes(path())","['/signup','/login','/verify-email','/join-payment'].includes(path())")
patch(f,"    if(event.target.closest('[data-retry]'))",'''    const entry=event.target.closest('[data-entry]');
    if(entry){
      if(!entryUser||entryBusy)return;
      const user=entryUser,ticket=generation;entryBusy=true;entryNotice='Checking verified access…';render();
      try{
        const next=await window.ravnEntry.act(user,entry.dataset.entry);
        if(ticket!==generation)return;
        if(next.access===true){entryBusy=false;await session(user);return;}
        entryState=next;entryNotice='No confirmed access yet. If a payment was started, restore or contact support before retrying.';
      }catch{if(ticket===generation){entryNotice='Payment not confirmed. Restore or check access before retrying.';try{const checked=await window.ravnEntry.status(user);if(ticket===generation)entryState=checked}catch{if(ticket===generation)entryState={...entryState,pending:true,ready:false}}}}
      finally{if(ticket===generation){entryBusy=false;render()}}
      return;
    }
    if(event.target.closest('[data-retry]'))''')
patch(f,"Create free account","Create account")
patch(f,"Create a free account","Create an account")
p=www/f
s=p.read_text().replace('Sign up free','Create account').replace('Join ravnsouth free to watch','Join ravnsouth to watch')
p.write_text(s)
print('Android entry checkout gate applied without changing website or iOS')
