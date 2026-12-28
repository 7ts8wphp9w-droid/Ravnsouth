import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {fulfillSignup,signupPrice,signupFee,checkoutTag} from '../supabase/functions/repbook-access/repbook-payment.ts';
const member='11111111-1111-4111-8111-111111111111',attempt='22222222-2222-4222-8222-222222222222';
const meta={ravn_kind:checkoutTag,ravn_member:member,ravn_attempt:attempt};
const fixture=()=>({id:'cs_live_testfixture',livemode:true,mode:'payment',metadata:{...meta},client_reference_id:member,currency:'gbp',amount_total:499,amount_subtotal:499,status:'complete',payment_status:'paid',line_items:{has_more:false,data:[{quantity:1,price:{id:signupPrice,unit_amount:499,currency:'gbp'}}]},payment_intent:{id:'pi_testfixture',livemode:true,status:'succeeded',currency:'gbp',amount_received:499,metadata:{...meta},latest_charge:{id:'ch_testfixture',livemode:true,paid:true,captured:true,amount:499,currency:'gbp',payment_intent:'pi_testfixture',disputed:false,amount_refunded:0}}});
function mock({outcome=null,hold=false,session='cs_live_testfixture'}={}){
 const calls=[];const rpc=async(name,args)=>{
  calls.push({name,args});
  if(name==='ravn_repbook_stripe_attempt')return {id:attempt,member,provider:'stripe',session,outcome};
  if(name==='ravn_stripe_charge_on_hold')return hold;
  return true;
 };return {rpc,calls,results:()=>calls.filter(c=>c.name==='ravn_repbook_stripe_result').map(c=>c.args.p_result)};
}
test('verified exact one-time £4.99 payment grants one receipt; replay is same payment',async()=>{
 const m=mock(),f=fixture(),stamp=new Date().toISOString();assert.equal(await fulfillSignup(f,m.rpc,stamp),'paid');
 assert.equal(await fulfillSignup(f,m.rpc,stamp),'paid');assert.deepEqual(m.results(),['paid','paid']);
 assert.equal(m.calls.filter(x=>x.name==='ravn_repbook_stripe_result')[0].args.p_payment,'pi_testfixture');
});
test('unpaid or processing Checkout does not grant entry',async()=>{
 const m=mock(),f=fixture();f.payment_status='unpaid';f.payment_intent.status='processing';assert.equal(await fulfillSignup(f,m.rpc,new Date().toISOString()),'pending');assert.deepEqual(m.results(),[]);
});
test('wrong price, amount, currency, quantity or unconfirmed charge never grants entry',async()=>{
 for(const change of [f=>f.amount_total=1,f=>f.currency='usd',f=>f.line_items.data[0].price.id='wrong',f=>f.line_items.data[0].quantity=2,f=>f.payment_intent.amount_received=1,f=>f.payment_intent.latest_charge.paid=false,f=>f.payment_intent.metadata.ravn_member=attempt]){
  const m=mock(),f=fixture();change(f);assert.notEqual(await fulfillSignup(f,m.rpc,new Date().toISOString()),'paid');assert.deepEqual(m.results(),[]);
 }
});
test('test mode, mismatched user or session fail closed',async()=>{
 for(const change of [f=>f.livemode=false,f=>f.client_reference_id=attempt,f=>f.id='cs_live_other']){
  const m=mock(),f=fixture();change(f);await assert.rejects(fulfillSignup(f,m.rpc,new Date().toISOString()));assert.deepEqual(m.results(),[]);
 }
});
test('expired and terminal unpaid checkout can retry; open checkout is only resumed',async()=>{
 let f=fixture(),m=mock();f.status='expired';f.payment_status='unpaid';f.payment_intent=null;assert.equal(await fulfillSignup(f,m.rpc,new Date().toISOString()),'cancelled');assert.deepEqual(m.results(),['cancelled']);
 f=fixture();m=mock();f.status='open';f.payment_status='unpaid';f.payment_intent=null;assert.equal(await fulfillSignup(f,m.rpc,new Date().toISOString()),'open');assert.deepEqual(m.results(),[]);
});
test('refund, dispute, fraud hold revoke a previous receipt',async()=>{
 for(const kind of ['refund','dispute','hold']){
  const m=mock({outcome:'paid',hold:kind==='hold'}),f=fixture();if(kind==='refund')f.payment_intent.latest_charge.amount_refunded=499;if(kind==='dispute')f.payment_intent.latest_charge.disputed=true;
  assert.equal(await fulfillSignup(f,m.rpc,new Date().toISOString()),'revoked');assert.deepEqual(m.results(),['revoked']);
 }
});
test('all five live monthly plans: valid active paid invoice only; no wrong-coach entitlement',()=>{
 const source=readFileSync(new URL('../supabase/functions/member-billing/index.ts',import.meta.url),'utf8');
 const plans=source.match(/const plans:[^\n]+/)[0],ids=source.match(/const priceIds:[^\n]+/)[0],paid=source.slice(source.indexOf('function paid('),source.indexOf('Deno.serve'));
 const code=stripTypeScriptTypes(plans+'\n'+ids+'\n'+paid+'\n;globalThis.check=paid;globalThis.plans=plans;globalThis.ids=priceIds;');
 const c={};vm.createContext(c);vm.runInContext(code,c);
 for(const [plan,[name,price]] of Object.entries(c.plans)){
  const now=Math.floor(Date.now()/1000),sub={metadata:{ravn_plan:plan},livemode:true,customer:'cus_fixture',status:'active',pause_collection:null,items:{data:[{quantity:1,price:{id:c.ids[plan],currency:'gbp',unit_amount:price,recurring:{interval:'month',interval_count:1}}}]},latest_invoice:{status:'paid',customer:'cus_fixture',amount_paid:price,charge:{id:'ch_fixture',paid:true,customer:'cus_fixture',disputed:false,amount_refunded:0}},current_period_start:now-100,current_period_end:now+1000};
  assert.equal(c.check(sub,'cus_fixture'),true,name);
  for(const change of [s=>s.status='past_due',s=>s.status='canceled',s=>s.livemode=false,s=>s.latest_invoice.status='open',s=>s.latest_invoice.charge.amount_refunded=1,s=>s.items.data[0].price.id='wrong',s=>s.current_period_end=now-1]){
   const bad=structuredClone(sub);change(bad);assert.equal(c.check(bad,'cus_fixture'),false,name);
  }
  if(plan==='programmes')assert.equal(['jack','both','premium'].includes(plan),false);
  if(plan==='jack')assert.equal(['jill','both','premium'].includes(plan),false);
  if(plan==='jill')assert.equal(['jack','both','premium'].includes(plan),false);
 }
});
test('frontend checkout gate prevents unpaid accounts from initialising community, fail-closes when status unavailable',async()=>{
 const frontend=readFileSync(new URL('../member-entrance.js',import.meta.url),'utf8');
 for(const variant of ['unpaid','unavailable','allowed']){
  const logs=[],listeners={},app={innerHTML:''};let auth,route='/repbook';let pending=[];
  const ctx={console,structuredClone,clearTimeout:()=>{},setTimeout:f=>{pending.push(f);return 1},render:()=>logs.push('previous-render'),recoveryRedirect:false,path:()=>route,navto:p=>{route=p},location:{hash:'#/repbook',origin:'https://ravnsouth.com'},onJournal:()=>false,esc:String,pageBack:()=>'',defaults:{},s:{},save:()=>{},localStorage:{getItem:()=>null,setItem:()=>{}},premiumSandbox:{enabled:()=>false,reset:()=>{}},memberBilling:{reset:()=>{},refresh:()=>{}},syncJournalProgress:async()=>logs.push('journal'),window:{loadCommunity:async()=>logs.push('loadCommunity')},document:{body:{classList:{add(){},remove(){}}},getElementById:()=>app,querySelector:()=>null,addEventListener:(k,f)=>listeners[k]=f},community:{clear(){},prepare:async()=>logs.push('prepare'),recordReferralOpen:async()=>{},client:{auth:{onAuthStateChange:f=>auth=f},functions:{invoke:async()=>variant==='unavailable'?{data:null,error:true}:{data:{access:variant==='allowed',required:true,pending:false},error:null}}}}};
  vm.createContext(ctx);vm.runInContext(frontend,ctx);auth('SIGNED_IN',{user:{id:member,email_confirmed_at:'yes',user_metadata:{age_16_plus_declared:true}}});await pending.shift()();await new Promise(r=>setImmediate(r));
  if(variant==='allowed')assert.ok(logs.includes('loadCommunity'));else{assert.ok(!logs.includes('prepare'));assert.ok(!logs.includes('loadCommunity'));assert.match(app.innerHTML,variant==='unpaid'?/Pay £4\.99 once/:/Unable to verify membership/)}
 }
});

test('repbook checkout endpoint creates one session with stable idempotency and never recharges verified account',async()=>{
 let handler;const token='synthetic-local-fixture-token';const db='https://db.test';let state={access:false,required:true,paid:false},linked=null,attemptCreated=false,posted=0;
 const env={SUPABASE_URL:db,SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture',STRIPE_LIVE_SECRET_KEY:'sk_live_fixture'};
 const actualFetch=globalThis.fetch,actualDeno=globalThis.Deno;
 globalThis.Deno={env:{get:k=>env[k]},serve:f=>handler=f};
 globalThis.fetch=async(url,options={})=>{
  const u=new URL(url);const body=typeof options.body==='string'?JSON.parse(options.body):options.body;
  const json=(data,status=200)=>Response.json(data,{status});
  if(u.host==='db.test'&&u.pathname==='/auth/v1/user'){assert.equal(options.headers.Authorization,'Bearer '+token);return json({id:member,email:'fixture@example.invalid',created_at:'2026-12-28T12:00:00Z',email_confirmed_at:'2026-12-28T12:00:00Z'});}
  if(u.host==='db.test'){
   const name=u.pathname.split('/').pop();
   if(name==='ravn_repbook_access_status')return json(state);
   if(name==='ravn_repbook_stripe_attempt')return json(attemptCreated?{id:attempt,member,provider:'stripe',opened_at:new Date().toISOString(),session:linked,closed:false}:{});
   if(name==='ravn_repbook_reserve_checkout'){attemptCreated=true;return json({state:'reserved',provider:'stripe',attempt_id:attempt});}
   if(name==='ravn_repbook_stripe_link'){linked=body.p_session;return json(true);}
   throw Error(name);
  }
  if(u.pathname==='/v1/prices/'+signupPrice)return json({livemode:true,active:true,type:'one_time',currency:'gbp',unit_amount:499});
  if(u.pathname==='/v1/checkout/sessions'&&options.method==='POST'){
   posted++;assert.equal(options.headers['Idempotency-Key'],'ravn-repbook-'+attempt);
   assert.equal(body.get('mode'),'payment');assert.equal(body.get('line_items[0][price]'),signupPrice);assert.equal(body.get('line_items[0][quantity]'),'1');assert.equal(body.get('metadata[ravn_member]'),member);assert.equal(body.get('payment_intent_data[metadata][ravn_attempt]'),attempt);
   return json({id:'cs_live_testfixture',livemode:true,mode:'payment',url:'https://checkout.stripe.com/fixture'});
  }
  if(u.pathname==='/v1/checkout/sessions/cs_live_testfixture'){const f=fixture();f.status='open';f.payment_status='unpaid';f.payment_intent=null;f.url='https://checkout.stripe.com/fixture';return json(f);}
  throw Error('Unexpected mocked request: '+url);
 };
 try{
  await import('../supabase/functions/repbook-access/index.ts');
  const req=(action,origin='https://ravnsouth.com')=>new Request('https://db.test/functions/v1/repbook-access',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action})});
  const first=await handler(req('checkout'));assert.equal(first.status,200);assert.equal((await first.json()).url,'https://checkout.stripe.com/fixture');assert.equal(posted,1);
  const second=await handler(req('checkout'));assert.equal((await second.json()).url,'https://checkout.stripe.com/fixture');assert.equal(posted,1);
  const invalidOrigin=await handler(req('checkout','capacitor://localhost'));assert.equal(invalidOrigin.status,403);
  state={access:true,required:true,paid:true};const paid=await handler(req('checkout'));assert.equal((await paid.json()).access,true);assert.equal(posted,1);
  state={access:true,required:false,paid:false};const inactive=await handler(req('status'));assert.equal((await inactive.json()).required,false);assert.equal(posted,1);
 }finally{globalThis.fetch=actualFetch;globalThis.Deno=actualDeno;}
});
