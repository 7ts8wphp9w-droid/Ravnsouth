const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../store-billing/android-cloud-push.js'),'utf8');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',binding='33333333-3333-4333-8333-333333333333';
const response=(active=true)=>({data:{binding,delivery_active:active,expires_at:Math.floor(Date.now()/1000)+3000}});
const tick=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {resolve,promise}}
function setup({registration=async()=>response(),initialNative=null}={}){
 const calls=[],events={},domEvents={};let authCb,who=A,opted=true,nativeMember=initialNative;
 const run={window:{addEventListener:(n,f)=>events[n]=f,androidNotifications:{enabled:()=>opted},Capacitor:{Plugins:{RavnCloudPush:{
   status:async({member})=>{calls.push(['status',member]);if(nativeMember!==member)nativeMember=null;return {bound:nativeMember===member}},
   token:async()=>{calls.push(['token']);return {token:'a'.repeat(40)}},
   bind:async(val)=>{calls.push(['bind',val.member]);nativeMember=val.member},
   clear:async()=>{calls.push(['clear']);nativeMember=null}
 }}}},document:{addEventListener:(n,f)=>domEvents[n]=f,querySelector:()=>null,hidden:false},setTimeout,Date,s:{joined:true},community:{identity:()=>who,client:{auth:{getSession:async()=>({data:{session:who?{user:{id:who}}:null}}),onAuthStateChange:f=>{authCb=f}},rpc:async(name,params)=>{calls.push([name,params.p_binding||null]);return name.endsWith('register')&&!name.endsWith('unregister')?registration():{data:true}}}}};
 vm.runInNewContext(source,run);
 return {cloud:run.window.ravnCloudPush,calls,events,domEvents,get nativeMember(){return nativeMember},rotate:()=>{nativeMember=null},switchTo:id=>{who=id},optOut:()=>{opted=false},signOut:()=>{who=null;authCb('SIGNED_OUT',null)},signIn:id=>{who=id;authCb('SIGNED_IN',{user:{id}})}};
}
const regCount=c=>c.filter(([n])=>n==='ravn_android_push_register').length;
test('verified opt-in binds and avoids redundant renewal with a valid native state',async()=>{const h=setup();await h.cloud.sync();assert.equal(h.nativeMember,A);assert.equal(h.cloud.active(),true);await h.cloud.sync();assert.equal(regCount(h.calls),1)});
test('native token rotation is detected despite cached JS registration',async()=>{const h=setup();await h.cloud.sync();h.rotate();await h.cloud.sync();assert.equal(regCount(h.calls),2);assert.equal(h.nativeMember,A)});
test('server delivery disabled leaves the native binding clear and local fallback enabled',async()=>{const h=setup({registration:async()=>response(false),initialNative:A});await h.cloud.sync();assert.equal(h.nativeMember,null);assert.equal(h.cloud.active(),false)});
test('logout while registration is pending never binds stale account and revokes returned binding',async()=>{const pending=deferred(),h=setup({registration:()=>pending.promise});const work=h.cloud.sync();await tick();h.domEvents.click({target:{closest:()=>true}});pending.resolve(response());await work;await tick();assert.equal(h.nativeMember,null);assert.equal(h.calls.filter(([n])=>n==='bind').length,0);assert.ok(h.calls.some(([n,b])=>n==='ravn_android_push_unregister'&&b===binding));await h.cloud.sync(true);assert.equal(regCount(h.calls),1)});
test('opt-out during registration never binds and clears native state',async()=>{const pending=deferred(),h=setup({registration:()=>pending.promise});const work=h.cloud.sync();await tick();h.optOut();await h.cloud.clear();pending.resolve(response());await work;assert.equal(h.nativeMember,null);assert.equal(h.cloud.active(),false);assert.equal(h.calls.filter(([n])=>n==='bind').length,0)});
test('cold-start account switch rejects a previous member binding before obtaining token',async()=>{const h=setup({initialNative:B});await h.cloud.sync();assert.deepEqual(h.calls[0],['status',A]);assert.equal(h.nativeMember,A)});
test('auth sign-out clears without calling server inside auth callback; fresh login can bind new member',async()=>{const h=setup();h.domEvents.DOMContentLoaded();await tick();assert.equal(h.nativeMember,A);h.signOut();await tick();assert.equal(h.nativeMember,null);h.signIn(B);await new Promise(r=>setTimeout(r,20));assert.equal(h.nativeMember,B)});
test('cold-start opted out clears stale persisted binding without registration',async()=>{const h=setup({initialNative:B});h.optOut();await h.cloud.sync();assert.equal(h.nativeMember,null);assert.equal(regCount(h.calls),0)});
