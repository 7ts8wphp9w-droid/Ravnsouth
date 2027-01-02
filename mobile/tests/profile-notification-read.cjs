const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../www/central-bell.js'),'utf8');
const vault=fs.readFileSync(path.join(__dirname,'../www/vault-social.3ef5f6b6.js'),'utf8');
const PROFILE='11111111-1111-4111-8111-111111111111', FEED='22222222-2222-4222-8222-222222222222', ACCOUNT='33333333-3333-4333-8333-333333333333';
const fixtures=()=>[{id:PROFILE,category:'award',section:'profile',read_at:null,created_at:'2027-01-02T00:00:00Z'},{id:FEED,category:'feed',section:'feed',read_at:null,created_at:'2027-01-02T00:00:00Z'}];
const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
function harness(db,{hash='#/profile',hidden=false,own=true,ready=true,fail=false}={}){
 const handlers=new Map(),reads=[],win={ravnMemberReadyAccount:ready?ACCOUNT:null,addEventListener(type,fn){const a=handlers.get(type)||[];a.push(fn);handlers.set(type,a)},dispatchEvent(e){for(const fn of handlers.get(e.type)||[])fn(e)}};
 const loc={hash},dom={hidden,own,querySelector(s){return s==='main.page [data-own-profile]'&&this.own?{}:null},querySelectorAll(){return []},addEventListener(){}};
 const community={identity:()=>ACCOUNT,client:{auth:{getSession:async()=>({data:{session:{user:{id:ACCOUNT}}}})},rpc:async(name,args)=>{
  if(name==='ravn_member_section_activity'){const counts={};for(const x of db)if(!x.read_at)counts[x.section]=(counts[x.section]||0)+1;return {data:{items:db.map(x=>({...x})),counts,unread:Object.values(counts).reduce((a,b)=>a+b,0)}}}
  if(name==='ravn_member_bell_read'){reads.push([...args.p_ids]);if(fail)return {error:{message:'offline'}};for(const x of db)if(args.p_ids.includes(x.id))x.read_at='2027-01-02T01:00:00Z';return {data:args.p_ids.length}}
  throw Error(name)
 }}};
 new Function('window','document','location','community','Event','setInterval',source)(win,dom,loc,community,class{constructor(type){this.type=type}},()=>0);
 return {win,dom,loc,reads,api:win.ravnBell};
}
(async()=>{
 new Function(source);new Function(vault);
 assert(vault.includes("data-own-profile")&&vault.includes("ravn:profile-viewed"));
 let db=fixtures(),h=harness(db);
 await h.api.refresh();await settle();
 assert.deepEqual(h.reads,[[PROFILE]]);assert.equal(h.api.count('profile'),0);assert.equal(h.api.count('feed'),1);
 let reload=harness(db);await reload.api.refresh();await settle();assert.equal(reload.api.count('profile'),0);assert.deepEqual(reload.reads,[]);
 for(const options of [{hash:'#/repbook'},{hash:'#/repbook/member/'+ACCOUNT},{own:false},{hidden:true},{ready:false}]){
  let x=harness(fixtures(),options);await x.api.refresh();await settle();assert.deepEqual(x.reads,[]);
 }
 let nav=harness(fixtures(),{hash:'#/repbook'});await nav.api.refresh();nav.loc.hash='#/profile';nav.win.dispatchEvent({type:'ravn:profile-viewed'});await settle();assert.deepEqual(nav.reads,[[PROFILE]]);assert.equal(nav.api.count('profile'),0);
 let failure=harness(fixtures(),{fail:true});await failure.api.refresh();await settle();assert.equal(failure.api.count('profile'),1);assert.equal(failure.api.count('feed'),1);assert.deepEqual(failure.reads,[[PROFILE]]);
 console.log('Profile notification: authenticated own-view read, reload persistence, isolation, navigation and failed read passed.');
})().catch(e=>{console.error(e);process.exitCode=1});