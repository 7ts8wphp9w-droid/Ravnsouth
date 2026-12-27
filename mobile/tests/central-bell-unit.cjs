const vm=require('node:vm'), fs=require('node:fs'), assert=require('node:assert/strict');
const code=fs.readFileSync('store-billing/central-bell.js','utf8');
const userA='11111111-1111-4111-8111-111111111111',userB='22222222-2222-4222-8222-222222222222',target='44444444-4444-4444-8444-444444444444';
const categories=[['follow','people'],['feed','feed'],['story','story'],['reel','reels'],['tag_invite','tag'],['tag_response','tag'],['tag_result','tag'],['challenge','reel_challenge'],['rep','reel_challenge'],['comment','reels'],['reply','feed'],['mention','story'],['award','profile'],['expiry','profile'],['wings','wings'],['wings_invite','wings'],['wings_response','wings_response']];
let who=userA,session=userA,reads=[],calls=0,inbox=null,rows=categories.map(([category,section],i)=>({id:'55555555-5555-4555-8555-'+String(i+1).padStart(12,'0'),actor:userB,category,section,event_key:'qa/'+i,target_id:i===4?target:'66666666-6666-4666-8666-'+String(i+1).padStart(12,'0'),created_at:new Date().toISOString(),read_at:null}));
let listeners={};const window={addEventListener:(k,f)=>(listeners[k]??=[]).push(f),dispatchEvent(e){for(const f of listeners[e.type]||[])f()},repbookMessenger:{unreadCount:()=>who===userA?inbox:null}};
const ctx=vm.createContext({window,document:{addEventListener(){},querySelectorAll(){return[]},hidden:false},Event:class{constructor(type){this.type=type}},setInterval(){},community:{identity:()=>who,client:{auth:{getSession:async()=>({data:{session:{user:{id:session}}}})},rpc:async(name,args)=>{
 calls++;if(name==='ravn_member_bell_read'){reads.push(...args.p_ids);for(const row of rows)if(args.p_ids.includes(row.id))row.read_at=new Date().toISOString();return {data:args.p_ids.length}}
 assert.equal(name,'ravn_member_section_activity');let counts={};for(const row of rows)if(!row.read_at)counts[row.section]=(counts[row.section]||0)+1;return {data:{items:rows.map(r=>({...r})),counts,unread:Object.values(counts).reduce((a,b)=>a+b,0)}};
}}}});
(async()=>{vm.runInContext(code,ctx);const a=window.ravnBell;assert.equal(await a.refresh(),true);
 assert.equal(a.count('feed'),4);assert.equal(a.count('reels'),2);assert.equal(a.count('people'),1);assert.equal(a.count('arena'),5);assert.equal(a.count('tag'),3);assert.equal(a.count('reel_challenge'),2);assert.equal(a.count('profile'),2);assert.equal(a.count('wings'),3);
 inbox=5;assert.equal(a.count('wings'),6,'real inbox plus invitation response, not duplicate message rows');
 assert.match(a.badge('people'),/data-ravn-count="people" aria-label="1 unread">1/);assert.equal(a.display(105),'99+');
 assert.equal(a.count('tag',target),1);assert.equal(a.rows().find(r=>r.category==='tag_invite').matchId,target);
 await a.markTarget(target,'tag');assert.equal(a.count('tag'),2);assert.equal(a.count('arena'),4);assert.equal(a.count('reel_challenge'),2);assert.equal(reads.length,1);
 await a.markSection('feed');assert.equal(a.count('feed'),2,'story counts stay until viewed');assert.equal(a.count('people'),1);assert.equal(a.count('wings'),6);
 await a.markSection('arena');assert.equal(a.count('tag'),2,'entering Arena must not clear Tag or Reel Challenge counts');
 assert.equal(a.badge('invalid'),'' );assert.equal(a.badge('tag','invalid'),'');
 who=userB;assert.equal(a.rows().length,0);assert.equal(a.count('wings'),0);assert.equal(a.count('arena'),0);const before=calls;assert.equal(await a.refresh(),false);assert.equal(calls,before);
 console.log('PASS: section counts, separate Tag/Reel Challenge, authoritative Wings unread without duplication, scoped read, capped badges, and account isolation.');
 const vault=fs.readFileSync('www/vault-social.3ef5f6b6.js','utf8'),wing=fs.readFileSync('www/repbook-messenger.js','utf8'),arena=fs.readFileSync('www/arena-overview.js','utf8'),style=fs.readFileSync('www/section-counts.css','utf8');
 assert.ok(!vault.includes('data-vs="alerts"')&&!vault.includes('function showAlerts(')&&!vault.includes('function alertsButton('));
 assert.ok(vault.includes("[['/repbook','Feed','gym'],['/repbook/reels','Reels','filmReel'],['/repbook/challenges','Arena','challenge'],['/repbook/journal','Journal','journal'],['/repbook/members','People','people'],['/profile','Profile','profile']]"),'original dock order and glyphs retained');
 assert.ok(arena.includes("circle('reel','Reel Challenge',play)")&&arena.includes("circle('tag','Tag Challenge','@')"));
 assert.ok(arena.includes("window.ravnBell.badge(type==='tag'?'tag':'reel_challenge')"));
 assert.ok(wing.includes("window.ravnBell.badge('wings')")&&wing.includes('function unreadCount()')&&wing.includes('ravn-chat-count'));
 assert.ok(!wing.includes("icon('bell')"));
 assert.ok(style.includes('background:#795f87;color:#f0e0f5'));
 console.log('PASS: original dock and Arena controls retained, muted numbers only, central bell removed, invitation control retained.');
})().catch(e=>{console.error(e);process.exit(1)});

