const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),source=n=>fs.readFileSync(path.join(root,n),'utf8');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const user=id(1),other=id(2),event=id(3),missing=id(4),next=id(5);
const tick=()=>new Promise(r=>setImmediate(r));
test('browser tap binds to restored member, consumes once, and clears only exact activity',async()=>{
 let signed=null,session=null,read=[],routed=[],rows=[{serverId:event,section:'feed',readAt:null}],notices=[];
 const events={},devents={},loc={hash:'#/notification/'+user+'/'+event,origin:'https://ravnsouth.com'};
 const win={ravnMemberReadyAccount:null,addEventListener:(k,f)=>{const old=events[k];events[k]=()=>{old?.();f()}},
  ravnBell:{refresh:async()=>true,rows:()=>rows,markRead:async ids=>read.push(...ids)},
  loadCommunity:async()=>true,ravnOpenActivityNotification:async(u,row)=>{routed.push([u,row.serverId]);return true},ravnDeviceNotificationsEnabled:()=>true};
 const ctx={window:win,location:loc,history:{replaceState:(_s,_u,h)=>{loc.hash=h}},navigator:{serviceWorker:{addEventListener:()=>{},getRegistration:async()=>({active:true,showNotification:async(...args)=>notices.push(args)})}},document:{hidden:false,querySelector:()=>null,addEventListener:(k,f)=>devents[k]=f},community:{identity:()=>signed,client:{auth:{getSession:async()=>({data:{session:session?{user:{id:session}}:null}})}}},toast:()=>{},Date,Promise,URL};
 vm.runInNewContext(source('web-activity-notifications.js'),ctx);
 assert.equal(loc.hash,'#/repbook');await tick();assert.equal(read.length,0);
 signed=session=user;win.ravnMemberReadyAccount=user;events['ravn:member-ready']();await tick();await tick();
 assert.deepEqual(read,[event]);assert.deepEqual(routed,[[user,event]]);
 await win.ravnWebActivity.drain();assert.equal(read.length,1);
 win.ravnWebActivity.receive(other,event);await tick();assert.equal(read.length,1);
 win.ravnWebActivity.receive(user,missing);await tick();assert.equal(read.length,1);
 session=other;win.ravnWebActivity.receive(user,event);await tick();assert.equal(read.length,1);
 session=user;win.ravnWebActivity.receive(user,event);await tick();assert.equal(read.length,2);
 await win.ravnWebActivity.observe();assert.equal(notices.length,0);
 rows=[...rows,{serverId:next,section:'wings',readAt:null}];await win.ravnWebActivity.observe();assert.equal(notices.length,1);
 assert.equal(notices[0][1].data.member,user);assert.equal(notices[0][1].data.activity,next);
 signed=session=other;win.ravnMemberReadyAccount=other;await win.ravnWebActivity.observe();assert.equal(notices.length,1);
});
test('worker only opens fixed same-origin notification route or posts account-bound IDs',async()=>{
 let listeners={},opened=[],sent=[],focused=0,existing=null;
 const self={location:{origin:'https://ravnsouth.com'},addEventListener:(key,fn)=>listeners[key]=fn,clients:{matchAll:async()=>existing?[existing]:[],openWindow:async p=>opened.push(p),claim:async()=>{}},skipWaiting:async()=>{}};
 vm.runInNewContext(source('repbook-alerts.js'),{self,URL});
 async function tap(data){let promise;listeners.notificationclick({notification:{data,close(){}},waitUntil:p=>promise=p});await promise}
 await tap({member:user,activity:event,route:'https://example.com'});assert.equal(opened.pop(),'/#/notification/'+user+'/'+event);
 existing={url:'https://ravnsouth.com/#/profile',focus:async()=>focused++,postMessage:m=>sent.push(m)};
 await tap({member:user,activity:event});assert.equal(focused,1);assert.equal(sent[0].member,user);assert.equal(sent[0].activity,event);
 await tap({member:'https://example.com',activity:event});assert.equal(opened.pop(),'/#/repbook');
});
test('verified account gate never loads a paid access check, and exposes notification readiness after account load',()=>{
 const gateway=source('member-entrance.js');
 assert.match(gateway,/Create free account/);
 assert.match(gateway,/age_16_plus_declared/);assert.match(gateway,/membershipAgreement/);assert.match(gateway,/email_not_confirmed/);
 assert.match(gateway,/await window\.loadCommunity\(\);[\s\S]*?account=user;[\s\S]*?window\.ravnMemberReadyAccount=account\.id/);
 assert.match(gateway,/window\.ravnMemberReadyAccount=null;community\.clear\(\)/);
 assert.doesNotMatch(gateway,/£4\.99|sign.?up fee/i);
});
