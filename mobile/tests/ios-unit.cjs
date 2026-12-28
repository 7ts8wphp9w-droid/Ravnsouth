/* Fast, offline tests; use no production network or real customer records. */
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'../www');
const code=name=>fs.readFileSync(path.join(root,name),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
const plans=['jack','jill','both','programmes','premium'];
async function billing(){
 let route='/home',status=true,payment='cancelled',managed=false,account='mock-account',sessionAccount=account,failNativeStatus=false,catalogueProducts=true;let syncCount=0,manageCount=0,calls=[],handlers={},events={},renders=0;
 const store={
  catalogue:async()=>({environment:'sandbox',purchasesEnabled:status,products:(catalogueProducts?plans:[]).map(p=>({id:'com.ravnsouth.'+p+'.monthly',localizedPrice:p==='premium'?'£19.99':'£4.99'}))}),
  status:async()=>{if(failNativeStatus)throw Error('offline');return {ready:status,managed}},syncExisting:async()=>{syncCount++;return {verifiedCount:0}},manage:async()=>{manageCount++},purchase:async p=>{calls.push(p.productId);return {status:payment,environment:'sandbox'}},
  restore:async()=>{calls.push('restore');managed=true;return {verifiedCount:1}}
 };
 const ctx=vm.createContext({window:{Capacitor:{Plugins:{RavnStoreBilling:store}},addEventListener:(k,h)=>events[k]=h},document:{addEventListener:(k,h)=>handlers[k]=h,querySelector:()=>null},community:{identity:()=>account,client:{auth:{getSession:async()=>({data:{session:{user:{id:sessionAccount},access_token:'mock'}}})},functions:{invoke:async()=>({data:{ready:true}})}}},premiumSandbox:{enabled:()=>false},path:()=>route,render(){renders++},monthlyPlans:plans.map(p=>[p,p]),esc:String,console});
 vm.runInContext(code('member-billing.js'),ctx);
 const api=vm.runInContext('memberBilling',ctx);
 route='/membership';events['ravn:route']();await flush();await flush();
 assert.equal(api.displayPrice('premium'),'£19.99');
 assert.equal(syncCount,1,'signed-in catalogue checks silently reconcile Apple transactions');
 assert.doesNotMatch(api.panel(),/data-member-payment|Restore Purchases|Refresh membership/i);
 assert.match(api.accountPanel(),/data-member-payment="manage"/);
 assert.match(api.accountPanel(),/data-member-payment="restore"/);
 const press=(action,plan)=>handlers.click({target:{closest:()=>({dataset:{memberPayment:action,plan},disabled:false})},preventDefault(){}});
 for(const p of plans){assert.doesNotMatch(api.buy(p),/disabled/);await press('purchase',p)}
 assert.deepEqual(calls,plans.map(x=>'com.ravnsouth.'+x+'.monthly'));
 payment='pending';await press('purchase','premium');
 for(const p of plans)assert.match(api.buy(p),/disabled/);
 await press('purchase','jack');assert.equal(calls.length,6);
 await press('restore');assert.equal(calls.length,6,'restore is not available from membership');
 route='/settings';await api.refresh();await press('manage');assert.equal(manageCount,1);
 await press('restore');assert.equal(calls.at(-1),'restore');
 route='/membership';await api.refresh();
 for(const p of plans)assert.match(api.buy(p),/disabled/);
 status=false;managed=false;await api.refresh();assert.match(api.buy('premium'),/disabled/);await press('purchase','premium');assert.equal(calls.length,7);
 status=true;failNativeStatus=true;await api.refresh();
 assert.equal(api.displayPrice('premium'),'£19.99','genuine store price survives verification failure');
 assert.match(api.buy('premium'),/disabled/);
 failNativeStatus=false;catalogueProducts=false;await api.refresh();
 assert.equal(api.displayPrice('premium'),'Store price unavailable');assert.match(api.buy('premium'),/disabled/);
 catalogueProducts=true;await api.refresh();sessionAccount='different-account';await press('purchase','premium');assert.equal(calls.length,7);
 const beforeRender=renders;const beforeCalls=calls.length,beforeSync=syncCount;
 route='/home';assert.equal(await api.refresh({manual:true}),true);
 assert.equal(renders,beforeRender,'manual status check must not repaint independently');
 assert.equal(calls.length,beforeCalls,'manual status check must not purchase or restore');
 assert.equal(syncCount,beforeSync,'manual status check must not reconcile transactions');
 assert.match(code('app.js'),/card\(memberBilling\.accountPanel\(\)\)/);
 assert.doesNotMatch(code('app.js').match(/function membership\(\)[\s\S]*?\n}/)[0],/href="#\/coach\//);
 console.log('PASS: all 5 StoreKit plan IDs, Premium price presentation, SPA route event, pending/restore, fail-closed and mismatched member.');
}
async function auth(){
 for(const callback of [true,false]){
  let route='/login',handlers={},authEvent,prepareCount=0,saves=[],markup='',mockForm,storage='{"goals":["retain me"]}';
  const user={id:'test-member',user_metadata:{age_16_plus_declared:true}},ses={user};
  const button={disabled:false};const status={textContent:''};
  mockForm={id:'gateway-form',reportValidity:()=>true,querySelector:q=>q.includes('status')?status:button,elements:{email:{value:'mock@example.test'},password:{value:'Test1234'}}};
  const app={set innerHTML(v){markup=v}};
  const ctx=vm.createContext({location:{get hash(){return '#'+route},origin:'capacitor://localhost'},document:{getElementById:()=>app,body:{classList:{remove(){},add(){}}},querySelector:()=>null,addEventListener:(k,h)=>handlers[k]=h},
    path:()=>route,render(){},pageBack:()=>'',onJournal:()=>false,navto(p){route=p},esc:String,defaults:{goals:[],logs:[]},s:{},save(){},recoveryRedirect:false,
    localStorage:{getItem:()=>storage,setItem:(k,v)=>saves.push([k,JSON.parse(v)])},community:{clear(){},prepare:async()=>{prepareCount++;await flush()},recordReferralOpen:async()=>{},client:{auth:{onAuthStateChange(f){authEvent=f;f('INITIAL_SESSION',null)},signInWithPassword:async()=>{if(callback){authEvent('SIGNED_IN',ses);authEvent('TOKEN_REFRESHED',ses)}return {data:{session:ses}}}}}},
    window:{loadCommunity:async()=>{}},syncJournalProgress:async()=>{},memberBilling:{reset(){},refresh(){}},premiumSandbox:{reset(){},enabled:()=>false},setTimeout,clearTimeout,structuredClone,console});
  vm.runInContext(code('member-entrance.js'),ctx);
  await new Promise(r=>setTimeout(r,5));await handlers.submit({target:mockForm,preventDefault(){}});
  await new Promise(r=>setTimeout(r,15));
  assert.equal(prepareCount,1);assert.equal(route,'/repbook');assert.deepEqual(saves[0][1].goals,['retain me']);assert.equal(saves[0][0],'ravn-member-test-member');
 }
 assert.equal((code('member-entrance.js').match(/https:\/\/ravnsouth\.com\//g)||[]).length,3);
 assert.match(code('live-community.js'),/ravn_owner_overview'\)\)\.catch\(\(\)=>null\)/);
 console.log('PASS: existing login with/without callback, duplicate auth events, member cache preserved, all three secure web email redirects.');
}
async function notify(){
 let perm='prompt',member='member-a',alerts=0,events={},pending=null;
 const apiBridge={
  status:async()=>{if(pending)await pending;return {permission:perm}},
  alert:async()=>{alerts++}
 };
 const cap={Plugins:{RavnNotifications:apiBridge},getPlatform:()=>'ios',
   nativePromise:async(name,method)=>{assert.equal(name,'RavnNotifications');return apiBridge[method]()}};
 const ctx=vm.createContext({document:{addEventListener:(name,fn)=>events[name]=fn},window:{Capacitor:cap,addEventListener:(name,fn)=>events[name]=fn},community:{identity:()=>member}});
 vm.runInContext(code('ios-notifications.js'),ctx);const api=ctx.window.iosNotifications;await flush();
 assert.equal(api.enabled(),false);assert.equal(await api.alert(),false);assert.equal(alerts,0);
 // The OS owns the permission, including changes while outside the app.
 perm='granted';events.focus();await flush();assert.equal(api.enabled(),true);
 assert.equal(await api.alert(),true);assert.equal(alerts,1);
 member='member-b';assert.equal(api.enabled(),true,'system permission is device-wide');
 perm='denied';assert.equal(await api.alert(),false);assert.equal(alerts,1);
 perm='granted';delete cap.Plugins.RavnNotifications;assert.equal(await api.alert(),true);assert.equal(alerts,2);
 member=null;assert.equal(await api.alert(),false);
 member='member-b';let resume;pending=new Promise(r=>resume=r);const stale=api.alert();member='member-a';resume();pending=null;assert.equal(await stale,false);
 assert.equal(alerts,2);assert.equal(api.panel,undefined);
 // No scene/focus event is required after the delayed system prompt: a bounded retry will register.
 let retryCallback=null, timerSeq=0;
 ctx.setTimeout=(cb)=>{retryCallback=cb;return ++timerSeq};
 ctx.clearTimeout=()=>{retryCallback=null};
 perm='prompt';
 assert.equal(await api.syncRemote(true),false);
 assert.equal(typeof retryCallback,'function','system authorization pending gets a retry');
 const afterPrompt=retryCallback;
 perm='granted';

 // Only a native token bound to this exact authenticated session can register.
 let registrations=0,unregistrations=0,sessionMember=member;
 apiBridge.remoteToken=async()=>({ready:true,token:'aa'.repeat(32)});
 ctx.community.client={auth:{getSession:async()=>({data:{session:{user:{id:sessionMember}}}})},rpc:async(name,args)=>{
   if(name==='ravn_ios_push_register'){assert.equal(args.p_token,'aa'.repeat(32));registrations++;return {data:{registered:true,delivery_active:true}}}
   if(name==='ravn_ios_push_unregister'){unregistrations++;return {data:true}}
   throw Error('Unexpected RPC');
 }};
 afterPrompt();await flush();assert.equal(registrations,1,'retry sends token after system authorization');
 assert.equal(await api.syncRemote(true),true);assert.equal(registrations,2);
 assert.equal(await api.alert(),false,'no duplicate local banner in live APNs mode');
 sessionMember='other-account';assert.equal(await api.syncRemote(true),false);assert.equal(registrations,2);
 assert.equal(await api.unregister(),true);assert.equal(unregistrations,1);
 console.log('PASS: APNs token is associated only with the matching authenticated session; local duplicate suppressed, logout unregisters.');
 assert.doesNotMatch(code('app.js'),/iosNotifications\.panel\(/);
 assert.doesNotMatch(code('vault-social.3ef5f6b6.js'),/data-device-toggle|data-ios-notification-settings|data-device-status/);
 console.log('PASS: system-only notifications, denial, signed-out and account-race guards, direct native bridge fallback, no settings UI.');
}

async function pullRefresh(){
 let route='/home',identity='member-a',account={joined:true,goals:['retain']},scroll=0,online=true,draft=false,renderCount=0,reads=0,statusReads=0,fail=false,wait=null;
 const handlers={},events={},label={textContent:''};
 const indicator={dataset:{},setAttribute(){},querySelector:()=>label};
 const body={append(){},classList:{contains:()=>false}};
 class Element{constructor(){this.parentElement=body;this.scrollTop=0}closest(){return null}matches(){return false}}
 const target=new Element(),app={};
 const doc={createElement:()=>indicator,body,querySelector:()=>null,activeElement:{matches:()=>draft},querySelectorAll:()=>[],scrollingElement:{scrollTop:0},getElementById:()=>app,addEventListener:(k,h)=>handlers[k]=h};
 const ctx=vm.createContext({document:doc,window:{get scrollY(){return scroll},addEventListener:(k,h)=>events[k]=h,repbookMessenger:{isRoute:()=>false},loadCommunity:async options=>{assert.equal(options.readOnly,true);reads++;if(wait)await wait;return true}},community:{identity:()=>identity},get s(){return account},path:()=>route,location:{get hash(){return '#'+route}},navigator:{get onLine(){return online}},memberBilling:{refresh:async options=>{assert.equal(options.manual,true);statusReads++;return !fail}},syncJournalProgress:async()=>{},onJournal:()=>false,render:()=>renderCount++,getComputedStyle:()=>({overflowY:'visible'}),Element,setTimeout:()=>1,clearTimeout(){},console});
 vm.runInContext(code('ios-pull-refresh.js'),ctx);
 const api=ctx.window.ravnPullToRefresh;
 function touch(kind,x,y,n=1){const t={identifier:1,clientX:x,clientY:y};handlers[kind]({target,touches:kind==='touchend'?[]:Array(n).fill(t),cancelable:true,preventDefault(){}})}
 function pull(dx=0,dy=100){touch('touchstart',0,0);touch('touchmove',dx,dy);touch('touchend',dx,dy)}
 pull(100,20);pull(0,30);await flush();assert.equal(reads,0);
 scroll=150;pull();await flush();assert.equal(reads,0);scroll=0;
 touch('touchstart',0,0);touch('touchmove',0,100,2);touch('touchend',0,100);await flush();assert.equal(reads,0);
 draft=true;pull();await flush();assert.equal(reads,0);assert.match(label.textContent,/editing/);draft=false;
 online=false;pull();await flush();assert.equal(reads,0);assert.match(label.textContent,/No connection/);online=true;
 pull();await flush();assert.equal(reads,1);assert.equal(statusReads,1);assert.equal(renderCount,1);assert.match(label.textContent,/Refreshed/);
 assert.deepEqual(account.goals,['retain']);
 let release;wait=new Promise(r=>release=r);
 const first=api.refresh();assert.equal(await api.refresh(),false);route='/nutrition';release();assert.equal(await first,false);assert.equal(renderCount,1);wait=null;
 route='/coach/jack';assert.equal(await api.refresh(),true);assert.equal(renderCount,1,'coach chat must not repaint');
 route='/home';fail=true;assert.equal(await api.refresh(),false);assert.equal(renderCount,1);assert.match(label.textContent,/Could not refresh/);
 console.log('PASS: deliberate iOS pull, scroll/short/horizontal/multitouch rejection, offline and draft guard, single flight, route race, preserved coaching chat, read-only calls and failure handling.');
}

(async()=>{await billing();await auth();await notify();await pullRefresh();
 assert.match(code('release.js'),/1\.0\.10/);
 assert.match(code('app.js'),/class="btn home-journal-cta" href="#\/journal"/);
 assert.match(code('app.js'),/class="ios-coach-back" href="#\/ai-coaching"/);
 assert.match(code('index.html'),/viewport-fit=cover/);
 assert.match(code('ios-safe-area.css'),/safe-area-inset-top/);
 console.log('PASS: exact 1.0.10 release, Journal CTA, coach back target, safe area declarations. Native/physical device visual checks remain required.');
})().catch(e=>{console.error(e);process.exit(1)});
