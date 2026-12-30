/* Staged Android Wings code in Chromium, with a fake signed-in inbox and native bridge.
   No live members, messages, device tokens, or payments. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../www');
const source=name=>fs.readFileSync(path.join(root,name),'utf8');
const mock=String.raw`
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const DIRECT='33333333-3333-4333-8333-333333333333',GROUP='44444444-4444-4444-8444-444444444444',MISSING='55555555-5555-4555-8555-555555555555';
let account=null; const s={joined:false};
let tap=null,tapListener=null,signal=null,authListener=null;
const calls={history:[],direct:0,alerts:[],reads:[]};
let inbox={chats:[
 {id:DIRECT,group:false,title:'Direct conversation',members:[{id:A,name:'A'},{id:B,name:'B'}],unread:0},
 {id:GROUP,group:true,title:'Group conversation',members:[{id:A,name:'A'},{id:B,name:'B'}],unread:0}
],invites:[]};
const esc=String;
const path=()=>location.hash.slice(1)||'/home';
const toast=()=>{};
const community={identity(){if(!account)throw Error('Not signed in');return account},
 client:{auth:{getSession:async()=>({data:{session:account?{user:{id:account}}:null}}),onAuthStateChange(cb){authListener=cb;return {data:{subscription:{unsubscribe(){}}}}}},
 rpc:async(name,{op,args})=>{
  if(name!=='repbook_messenger')throw Error('Unexpected RPC');
  if(op==='list')return {data:structuredClone(inbox)};
  if(op==='history'){calls.history.push(args.chat);return {data:[{id:1,sender_id:B,body:'Private test message',created_at:'2026-12-30T12:00:00Z'}]}}
  if(op==='read'){calls.reads.push(args.chat);return {data:true}}
  if(op==='direct'){calls.direct++;throw Error('A notification must never create a direct chat')}
  throw Error('Unexpected operation '+op);
 },
 channel(){return {on(...args){signal=args.at(-1);return this},subscribe(cb){queueMicrotask(()=>cb('SUBSCRIBED'));return this}}},
 removeChannel(){}},signed:async()=>''};
window.ravnBell={markTarget:async()=>{},markSection:async()=>{},badge:()=>''};
window.ravnEmoji={entries:[],bindDraft(){},renderMessage(value,escape){return escape(value)},art(){return ''}};
window.Capacitor={Plugins:{RavnNotifications:{
 status:async()=>({permission:'granted'}),
 consumeWingsTap:async()=>{const result=tap||{};tap=null;return result},
 addListener:async(name,cb)=>{if(name==='wingsTap')tapListener=cb;return {remove(){}}},
 alert:async payload=>{calls.alerts.push(payload)}
}}};
window.test={A,B,DIRECT,GROUP,MISSING,calls,inbox,signIn(id){account=id;s.joined=true;authListener?.('SIGNED_IN',{user:{id}});window.repbookMessenger.sync();window.dispatchEvent(new Event('ravn:member-ready'))},signOut(){account=null;s.joined=false;authListener?.('SIGNED_OUT',null)},tap(member,chat){tap={member,chat};tapListener?.()},message(chat){inbox.chats.find(x=>x.id===chat).unread++;signal?.()},signal(){signal?.()}};
function render(){document.getElementById('app').innerHTML=path()==='/repbook/messenger'?window.repbookMessenger.layout(''):'<p>Home</p>';if(path()==='/repbook/messenger')window.repbookMessenger.mount();window.dispatchEvent(new Event('ravn:route'))}
window.addEventListener('hashchange',render);
`;
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('https://wings.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><main id="app"></main>'}));
  await page.goto('https://wings.test/');
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addScriptTag({content:mock});
  await page.addScriptTag({content:source('android-notifications.js')});
  await page.addScriptTag({content:source('repbook-messenger.js')});
  assert.deepEqual(errors,[],'Staged scripts must initialize successfully');
  assert.equal(await page.evaluate(()=>typeof window.repbookMessenger?.sync),'function');
  await page.evaluate(()=>{render();document.dispatchEvent(new Event('DOMContentLoaded'))});
  // Cold start: signed-out tap is held until the same member is authenticated.
  await page.evaluate(()=>test.tap(test.A,test.DIRECT));
  await page.waitForTimeout(70);
  assert.equal(await page.evaluate(()=>test.calls.history.length),0);
  await page.evaluate(()=>test.signIn(test.A));
  await page.waitForFunction(()=>location.hash==='#/repbook/messenger'&&document.querySelector('.dm-chat-title strong')?.textContent==='Direct conversation');
  await page.waitForFunction(()=>test.calls.history.includes(test.DIRECT));
  assert.equal(await page.evaluate(()=>test.calls.direct),0);
  // Warm tap switches to a group chat, without navigating to a member route.
  await page.evaluate(()=>test.tap(test.A,test.GROUP));
  await page.waitForFunction(()=>document.querySelector('.dm-chat-title strong')?.textContent==='Group conversation');
  await page.waitForFunction(()=>test.calls.history.includes(test.GROUP));
  assert.equal(await page.evaluate(()=>test.calls.direct),0);
  // Duplicate and malicious/cross-account targets cannot trigger history requests.
  const prev=await page.evaluate(()=>test.calls.history.length);
  await page.evaluate(()=>test.tap(test.B,test.DIRECT));
  await page.waitForTimeout(80);
  assert.equal(await page.evaluate(()=>test.calls.history.length),prev);
  await page.evaluate(()=>test.tap(test.A,'https://example.test/'));
  await page.waitForTimeout(80);
  assert.equal(await page.evaluate(()=>test.calls.history.length),prev);
  await page.evaluate(()=>test.tap(test.A,test.MISSING));
  await page.waitForFunction(()=>document.querySelector('[data-dm-status]')?.textContent.includes('no longer available'));
  assert.equal(await page.evaluate(()=>test.calls.history.includes(test.MISSING)),false);
  // Actual inbox signal: a new message in each chat generates its own alert;
  // repeating the same inbox state doesn't duplicate alerts.
  await page.evaluate(()=>{localStorage.setItem('repbook-device/'+test.A,'on');location.hash='#/home'});
  await page.waitForFunction(()=>location.hash==='#/home'&&!document.querySelector('[data-dm-root]'));
  await page.evaluate(()=>test.message(test.DIRECT));
  await page.waitForFunction(()=>test.calls.alerts.some(x=>x?.chat===test.DIRECT&&x.member===test.A));
  await page.evaluate(()=>test.message(test.GROUP));
  await page.waitForFunction(()=>test.calls.alerts.some(x=>x?.chat===test.GROUP&&x.member===test.A));
  await page.evaluate(()=>test.signal());
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>test.calls.alerts.length),2);
  // An old notification must not open a conversation under another signed-in member.
  await page.evaluate(()=>{test.signOut();test.tap(test.A,test.DIRECT)});
  await page.waitForTimeout(70);
  const beforeSwitch=await page.evaluate(()=>test.calls.history.length);
  await page.evaluate(()=>test.signIn(test.B));
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(()=>test.calls.history.length),beforeSwitch);
  assert.equal(await page.evaluate(()=>location.hash),'#/home');
  assert.deepEqual(errors,[]);
  console.log('PASS: staged Wings warm/cold native taps, group and direct chat selection, account and membership checks, invalid/stale taps, per-conversation local alerts and duplicate suppression.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
