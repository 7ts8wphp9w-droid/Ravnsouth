import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../www');
const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
try {
const page=await browser.newPage({viewport:{width:1100,height:850}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const a='f1111111-1111-4111-8111-111111111111',b='f2222222-2222-4222-8222-222222222222',c='f3333333-3333-4333-8333-333333333333',chat='f4444444-4444-4444-8444-444444444444', second='f5555555-5555-4555-8555-555555555555', group='f6666666-6666-4666-8666-666666666666';
await page.goto('about:blank');
await page.setContent('<body class="dm-active"><main id="test"></main></body>');
await page.addStyleTag({content:readFileSync(path.join(dir,'repbook-messenger.css'),'utf8')});
await page.evaluate(({a,b,c,chat,second,group})=>{
 const p=(id,name)=>({id,name,read:0,joined:0});
 window.path=()=>'/repbook/messenger';window.navto=()=>{};window.toast=()=>{};window.repbookSounds={sent:()=>()=>{}};window.ravnBell={badge:()=>'',markTarget:async()=>true,markSection:async()=>true,refresh:async()=>true};if(!crypto.randomUUID)crypto.randomUUID=()=>('00000000-0000-4000-8000-'+String(state.ops.length).padStart(12,'0'));
 const state={chats:[{id:chat,group:false,title:'',members:[p(a,'You'),p(b,'Training Partner')],last:{body:'Hello',at:'2026-12-18T06:00:00Z',sender:b},unread:1,blocked:false}],invites:[],messages:[{id:1,sender_id:b,body:'Hello <img src=x onerror=alert(1)>',created_at:'2026-12-18T06:00:00Z'}],secondMessages:[],ops:[]};
 window.state=state;window.community={identity:()=>a,signed:async()=>'',ownerOverview:()=>null,client:{auth:{onAuthStateChange(){}},removeChannel(){},channel(){return {on(){return this},subscribe(fn){fn('SUBSCRIBED');return this}}},rpc:async(_,{op,args})=>{
 state.ops.push(op);let data={};
 if(op==='list')data={chats:state.chats,invites:state.invites};
 if(op==='history')data=args.chat===chat?state.messages:args.chat===second?state.secondMessages:[];
 if(op==='read'){const row=state.chats.find(x=>x.id===args.chat);if(row)row.unread=0;}
 if(op==='search')data=[p(b,'Training Partner'),p(c,'New Member')].filter(p=>p.name.toLowerCase().includes((args.query||'').toLowerCase()));
 if(op==='send'){const rows=args.chat===chat?state.messages:state.secondMessages;rows.push({id:rows.length+1,sender_id:a,body:args.body,created_at:'2026-12-18T06:01:00Z'});state.chats.find(x=>x.id===args.chat).last={body:args.body};}
 if(op==='direct'){const id=args.member===b?chat:second;if(!state.chats.some(x=>x.id===id))state.chats.push({id,group:false,title:'',members:[p(a,'You'),p(c,'New Member')],unread:0,blocked:false});data={id};}
 if(op==='create_group'){state.chats.push({id:group,group:true,title:args.title,members:[p(a,'You')],unread:0,blocked:false});data={id:group};}
 if(op==='invite_many')data={id:args.chat};
 if(op==='blocked')data=[];
 if(op==='block')state.chats[0].blocked=true;
 return {data:structuredClone(data),error:null};
 }}};
},{a,b,c,chat,second,group});
await page.addScriptTag({content:readFileSync(path.join(dir,'ravn-neon-emojis.js'),'utf8')});
await page.addScriptTag({content:readFileSync(path.join(dir,'repbook-messenger.js'),'utf8')});
await page.evaluate(()=>{document.querySelector('#test').innerHTML=window.repbookMessenger.layout('<nav class="rep-dock">Feed · Reels · Arena · Journal · People · Profile</nav>');window.repbookMessenger.mount()});
await page.getByRole('button',{name:/Training Partner/}).click();
await page.getByText('Hello <img src=x onerror=alert(1)>',{exact:true}).waitFor();
assert.equal(await page.locator('.dm-bubble img').count(),0);
await page.getByRole('textbox',{name:'Message',exact:true}).fill('Test private message');
await page.getByRole('button',{name:'Send message'}).click();
await page.getByText('Test private message',{exact:true}).last().waitFor();
assert(await page.evaluate(()=>state.ops.includes('read')&&state.ops.includes('send')));
// Start a new one-to-one chat while retaining the first thread; repeat the
// search to reopen, rather than duplicate, an existing conversation.
await page.setViewportSize({width:390,height:844});
assert.equal(await page.getByRole('button',{name:'Add members',exact:true}).count(),0);
await page.getByRole('button',{name:'Start a new private chat'}).click();
await page.getByRole('heading',{name:'New private chat'}).waitFor();
assert.equal(await page.locator('dialog [data-dm="new-group"]').count(),0);
await page.getByRole('searchbox',{name:'Search members'}).fill('New Member');
await page.getByRole('button',{name:'Message New Member',exact:true}).click();
await page.locator('.dm-chat-title strong').getByText('New Member',{exact:true}).waitFor();
await page.getByRole('textbox',{name:'Message',exact:true}).fill('Second private message');
await page.getByRole('button',{name:'Send message'}).click();
await page.getByText('Second private message',{exact:true}).waitFor();
assert.equal(await page.locator('[data-dm-list] [data-dm="open"]').count(),2);
assert(await page.evaluate(()=>state.ops.filter(op=>op==='direct').length===1&&!state.ops.some(op=>['create_group','invite_many','invite'].includes(op))));
await page.getByRole('button',{name:'Training Partner',exact:true}).click();
await page.getByText('Test private message',{exact:true}).waitFor();
assert.equal(await page.getByText('Second private message',{exact:true}).count(),0);
await page.getByRole('button',{name:'New private chat',exact:true}).click();
await page.getByRole('button',{name:'Message New Member',exact:true}).click();
await page.getByText('Second private message',{exact:true}).waitFor();
assert.equal(await page.locator('[data-dm-list] [data-dm="open"]').count(),2);
// Explicit group creation and group-only add members remain available.
await page.getByRole('button',{name:'Create group',exact:true}).click();
await page.getByRole('textbox',{name:'Group name'}).fill('Gym group');
const groupPartner=page.locator('dialog [data-person="'+b+'"]');
assert.match(await groupPartner.innerText(),/Training Partner/);
await groupPartner.click();
await page.getByRole('button',{name:'Create group (1)',exact:true}).click();
await page.locator('.dm-chat-title strong').getByText('Gym group',{exact:true}).waitFor();
await page.getByRole('button',{name:'Add members',exact:true}).click();
const inviteMember=page.locator('dialog [data-person="'+c+'"]');
assert.match(await inviteMember.innerText(),/New Member/);
await inviteMember.click();
await page.getByRole('button',{name:'Invite members (1)',exact:true}).click();
await page.getByText('Invited members must accept before joining.',{exact:true}).waitFor();
assert(await page.evaluate(()=>state.ops.includes('create_group')&&state.ops.includes('invite_many')));
await page.getByRole('button',{name:'Training Partner',exact:true}).click();
await page.getByText('Test private message',{exact:true}).waitFor();
await page.getByRole('button',{name:'Report message'}).first().click();
await page.getByRole('textbox',{name:'Reason'}).fill('Synthetic report');
await page.getByRole('button',{name:'Submit report'}).click();
await page.getByText('Report sent privately',{exact:false}).waitFor();
assert(await page.evaluate(()=>state.ops.includes('report')));
await page.setViewportSize({width:390,height:844});
assert(await page.locator('.dm-sidebar').isVisible());
assert(await page.locator('.dm-thread').isVisible());
const positions=await page.evaluate(()=>{const l=document.querySelector('.dm-sidebar').getBoundingClientRect(),r=document.querySelector('.dm-thread').getBoundingClientRect();return {left:l.right,right:r.left,top:l.top,threadTop:r.top};});
assert(positions.left<=positions.right&&Math.abs(positions.top-positions.threadTop)<1);
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
await page.getByRole('button',{name:'Conversation options'}).click();
page.once('dialog',d=>d.accept());
await page.getByRole('button',{name:'Block',exact:true}).click();
await page.getByText('Member blocked.',{exact:true}).waitFor();
assert(!(await page.locator('.dm-compose').isVisible()));
assert.deepEqual(errors,[]);
console.log('PASS: desktop/mobile Messenger UI, escaped message content, two isolated private chats, no duplicates, independent group creation and invitation, composer, read request, report, block, responsive navigation; mock API.');
}finally{await browser.close();}
