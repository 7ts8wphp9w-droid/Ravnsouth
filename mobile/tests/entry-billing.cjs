const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../www/android-entry.js'),'utf8');
const user={id:'member-a'};
function setup(shared,native) {
 let calls=[], sessionUser=user.id;
 const plugin={entryStatus:async()=>native,entryPurchase:async p=>{calls.push(['buy',p.environment]);},entryRestore:async p=>{calls.push(['restore',p.environment]);}};
 const window={Capacitor:{Plugins:{RavnStoreBilling:plugin}}};
 const community={client:{auth:{getSession:async()=>({data:{session:{user:{id:sessionUser},access_token:'mock'}}})},functions:{invoke:async(_,o)=>{assert.equal(o.body.action,'status');return {data:shared}}}}};
 vm.runInNewContext(source,{window,community});
 return {entry:window.ravnEntry,calls,changeUser:()=>sessionUser='wrong'};
}
test('grandfathered and already paid accounts do not start checkout',async()=>{
 for(const shared of [{access:true,required:true,grandfathered:true},{access:true,required:true,paid:true},{access:true,required:false}]){
  const x=setup(shared,{ready:true,environment:'production',required:true});
  assert.equal((await x.entry.act(user,'purchase')).access,true);assert.deepEqual(x.calls,[]);
 }
});
test('only server-required unpaid production can buy; callback cannot grant by itself',async()=>{
 const shared={access:false,required:true,pending:false};const x=setup(shared,{ready:true,environment:'production',required:true});
 assert.equal((await x.entry.act(user,'purchase')).access,false);
 assert.deepEqual(x.calls,[['buy','production']]);
 shared.pending=true;await x.entry.act(user,'purchase');assert.equal(x.calls.length,1);
 await x.entry.act(user,'restore');assert.equal(x.calls[1][0],'restore');
 shared.access=true;assert.equal((await x.entry.act(user,'status')).access,true);
});
test('missing verifier, mismatched user and pending signals fail closed',async()=>{
 const x=setup({access:false,required:true},{ready:false});await x.entry.act(user,'purchase');assert.deepEqual(x.calls,[]);
 const y=setup({access:false,required:true},{ready:true,environment:'production',required:true,pending:true});await y.entry.act(user,'purchase');assert.deepEqual(y.calls,[]);
 y.changeUser();await assert.rejects(y.entry.act(user,'restore'));assert.deepEqual(y.calls,[]);
});
test('sandbox test cannot replace production entitlement',async()=>{
 const x=setup({access:false,required:true},{ready:true,environment:'sandbox',required:true,access:true});assert.equal((await x.entry.status(user)).access,false);
 const y=setup({access:true,required:false},{ready:true,environment:'sandbox',required:true,access:false});assert.equal((await y.entry.status(user)).access,false);await y.entry.act(user,'purchase');assert.deepEqual(y.calls,[['buy','sandbox']]);
});
