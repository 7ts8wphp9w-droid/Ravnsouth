import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const source=readFileSync(new URL('../www/repbook-messenger.js',import.meta.url),'utf8');
const a='f1111111-1111-4111-8111-111111111111',
 b='f2222222-2222-4222-8222-222222222222',
 c='f3333333-3333-4333-8333-333333333333',
 first='f4444444-4444-4444-8444-444444444444',
 second='f5555555-5555-4555-8555-555555555555',
 group='f6666666-6666-4666-8666-666666666666';
const p=(id,name)=>({id,name});
const row=(id,member)=>({id,title:'',group:false,members:[p(a,'You'),member],unread:0});
const original=row(first,p(b,'First member')),other=row(second,p(c,'Second member'));
const groupRow={id:group,title:'Group',group:true,members:[p(a,'You'),p(b,'First member')]};
const records={chats:[original,groupRow],messages:{[first]:['Original message'],[second]:['Separate message']},calls:[]};
const header={innerHTML:''},form={hidden:false,reset(){},elements:{body:{}},querySelector(){return {}}},emojis={},history={scrollTop:0},status={};
const root={querySelector(selector){return {'[data-dm-thread-head]':header,'[data-dm-form]':form,'[data-dm-emojis]':emojis,'[data-dm-history]':history,'[data-dm-status]':status}[selector]}};
let click,dlg,title,body;
const stub=(t,html)=>{
 title=t;body=html;
 const input={value:'',addEventListener(){}},results={innerHTML:''};
 dlg={open:true,isConnected:true,inert:false,results,addEventListener(){},querySelector(s){return s==='input'?input:results},close(){this.open=false;this.isConnected=false}};
 return dlg;
};
const context={setInterval(){},setTimeout,clearTimeout,records,a,first,groupRow,stub,root,window:{addEventListener(){},ravnBell:{markTarget(){},badge(){return ''}},ravnEmoji:{entries:[]}},document:{hidden:true,addEventListener(n,cb){if(n==='click')click=cb},querySelector(s){return s==='[data-dm-root]'?root:undefined}},community:{client:{auth:{onAuthStateChange(){}},async rpc(_,req){
 records.calls.push(req);
 if(req.op==='search')return {data:[p(b,'First member'),p(c,'Second member')]};
 if(req.op==='direct'){
  const id=req.args.member===b?first:second;
  if(!records.chats.some(x=>x.id===id))records.chats.push(other);
  return {data:{id}};
 }
 throw Error('Unexpected RPC: '+req.op);
}}}};
const setup="me=a;inbox={chats:records.chats,invites:[]};selected=first;dialog=stub;paintList=()=>{};paintThread=()=>paintHeader();refresh=async()=>{inbox.chats=records.chats};fetchMessages=async()=>{messages=records.messages[selected]||[]};window.test={paintHeader,open,selected:()=>selected,messages:()=>messages,groupPicker};window.repbookMessenger=";
vm.runInNewContext(source.replace('window.repbookMessenger=',setup),context);
const api=context.window.test;
const tap=async(action,id='',box=null)=>click({preventDefault(){},target:{closest:()=>({dataset:{dm:action,id},closest:()=>box})}});
assert(context.window.repbookMessenger.layout('').includes('aria-label="New private chat"'));
api.paintHeader();
assert(header.innerHTML.includes('New chat'));
assert(!header.innerHTML.includes('Add members'));
await tap('invite');
assert.equal(dlg,undefined,'private chat cannot enter a group invitation picker');
await tap('new');
assert.equal(title,'New private chat');
assert(!body.includes('new-group'));
await new Promise(resolve=>setImmediate(resolve));
assert(dlg.results.innerHTML.includes('Message Second member'));
await tap('choose-member',c,dlg);
assert.equal(api.selected(),second);
assert.deepEqual([...api.messages()],['Separate message']);
assert.equal(records.chats.length,3);
await api.open(first);
assert.deepEqual([...api.messages()],['Original message']);
await tap('new');
await tap('choose-member',b,dlg);
assert.equal(api.selected(),first);
assert.equal(records.chats.length,3,'existing direct chat is reused');
assert(!records.calls.some(x=>x.op.includes('group')||x.op.includes('invite')));
await api.open(group);
assert(header.innerHTML.includes('Add members'));
assert(!header.innerHTML.includes('Start a new private chat'));
console.log('PASS: private-chat action and picker, independent conversations, reopening existing chat, and group-only invite control (mock RPC).');
