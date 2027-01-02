const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const section=src('section-activity.js'),web=src('web-activity-notifications.js');
const A='11111111-1111-4111-8111-111111111111';
const B='22222222-2222-4222-8222-222222222222';
const id=n=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0');
const db=new Map([[A,[]],[B,[]]]);
const row=(n,category,section)=>({id:id(n),category,section,created_at:new Date(1700000000000+n*1000).toISOString(),read_at:null,target_id:id(900+n)});
const deliver=(to,r)=>db.get(to).unshift(r);
const settle=async()=>{for(let i=0;i<60;i++)await Promise.resolve()};
function browser(start,{permission=false,worker=null,fail=false}={}){
 const wEvents=new Map(),dEvents=new Map(),nodes=[],shown=[],opened=[],reads=[],intervals=[];
 let member=start,allowed=permission,reg=worker,sounds=0,unlocks=0,registrationError=fail;
 const on=(map,type,fn)=>{if(!map.has(type))map.set(type,[]);map.get(type).push(fn)};
 const dispatch=(map,type,event={})=>{for(const fn of map.get(type)||[])fn(event)};
 const window={ravnMemberReadyAccount:member,addEventListener:(t,f)=>on(wEvents,t,f),dispatchEvent:e=>dispatch(wEvents,e.type,e),
  ravnDeviceNotificationsEnabled:()=>allowed,loadCommunity:async()=>true,
  ravnOpenActivityNotification:async(user,r)=>{opened.push([user,r.serverId]);return true}};
 const document={hidden:false,querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(t,f)=>on(dEvents,t,f),
  createElement(tag){const handlers={};return {tag,style:{},removed:false,textContent:'',setAttribute(){},addEventListener:(t,f)=>handlers[t]=f,click(){handlers.click?.()},remove(){this.removed=true}}},body:{appendChild(el){nodes.push(el)}}};
 const community={identity:()=>member,client:{auth:{getSession:async()=>({data:{session:{user:{id:member}}}})},rpc:async(name,args)=>{
  if(name==='ravn_member_section_activity'){
   const items=db.get(member).map(r=>({...r})),counts={};for(const r of items)if(!r.read_at)counts[r.section]=(counts[r.section]||0)+1;
   return {data:{items,counts,unread:Object.values(counts).reduce((a,b)=>a+b,0)}};
  }
  if(name==='ravn_member_bell_read'){reads.push(...args.p_ids);for(const r of db.get(member))if(args.p_ids.includes(r.id))r.read_at='2027-01-02T00:00:00Z';return {data:args.p_ids.length}}
  throw Error(name)
 }}};
 const navigator={serviceWorker:{addEventListener(){},getRegistration:async()=>{if(registrationError)throw Error('offline');return reg}}};
 const location={hash:'#/repbook',origin:'https://ravnsouth.test'},history={replaceState(){}};
 const Event=class{constructor(type){this.type=type}};
 const repbookSounds={bell(){sounds++},unlock(){unlocks++}};
 const setInterval=(f,ms)=>{intervals.push({f,ms})},setTimeout=()=>0,toast=()=>{};
 new Function('window','document','location','community','Event','setInterval',section)(window,document,location,community,Event,setInterval);
 new Function('window','document','location','history','community','navigator','repbookSounds','setTimeout','toast',web)(window,document,location,history,community,navigator,repbookSounds,setTimeout,toast);
 const refresh=async()=>{await window.ravnBell.refresh();await settle()};
 const switchTo=async(next)=>{window.ravnMemberReadyAccount=null;window.dispatchEvent({type:'ravn:member-cleared'});member=next;window.ravnMemberReadyAccount=next;window.dispatchEvent({type:'ravn:member-ready'});await settle()};
 return {window,document,refresh,switchTo,opened,reads,shown,intervals,get sounds(){return sounds},get unlocks(){return unlocks},
  get alert(){return nodes.filter(n=>!n.removed).at(-1)},get alerts(){return nodes},
  setPermission(p,w=null){allowed=p;reg=w},gesture(){dispatch(dEvents,'click',{target:{closest:()=>null}})},
  async poll(){intervals[0].f();await settle()},
  async showAgain(){document.hidden=false;dispatch(dEvents,'visibilitychange');await settle()}};
}
(async()=>{
 // Two independent, signed-in web sessions use one synthetic server.
 deliver(B,row(1,'follow','people'));
 const a=browser(A),b=browser(B);
 await a.refresh();await b.refresh();
 assert.equal(b.window.ravnBell.count('people'),1);
 assert.equal(b.alert,undefined,'never replay old unread alerts on login');
 b.gesture();assert.equal(b.unlocks,1);
 // A website-originated action creates a recipient-scoped activity record.
 deliver(B,row(2,'wings','wings'));
 await b.poll();await a.poll();
 assert.equal(b.window.ravnBell.count('wings'),1);
 assert.match(b.alert.textContent,/Wings/);
 assert.equal(a.alert,undefined,'different recipient cannot see the alert');
 assert.equal(b.sounds,1);
 assert.equal(b.intervals[0].ms,8000);
 await b.refresh();assert.equal(b.alerts.length,1,'no duplicate after repeated polling');
 b.alert.click();await settle();
 assert.deepEqual(b.opened,[[B,id(2)]]);assert.deepEqual(b.reads,[id(2)]);
 assert.equal(b.window.ravnBell.count('wings'),0);
 assert.equal(b.window.ravnBell.count('people'),1,'opening Wings leaves People unread');
 // Other notification categories share exactly the same recipient path.
 deliver(B,row(3,'feed','feed'));deliver(B,row(4,'tag_invite','tag'));
 await b.refresh();assert.match(b.alert.textContent,/2 new activities/);
 assert.equal(b.window.ravnBell.count('feed'),1);assert.equal(b.window.ravnBell.count('arena'),1);
 assert.equal(b.sounds,2);
 // Granted OS permission retains the worker path; no redundant in-page banner.
 const os=[];
 b.setPermission(true,{active:true,showNotification:async(t,o)=>os.push([t,o])});
 deliver(B,row(5,'rep','profile'));await b.refresh();
 assert.equal(os.length,1);assert.deepEqual(os[0][1].data,{member:B,activity:id(5)});
 // Missing worker or rejected OS notification must not silently lose alerts.
 b.setPermission(true,{active:true,showNotification:async()=>{throw Error('disabled')}});
 deliver(B,row(6,'comment','feed'));await b.refresh();
 assert.match(b.alert.textContent,/Feed/);
 // Hidden pages are not polled; returning to them immediately catches up.
 b.document.hidden=true;deliver(B,row(7,'reel','reels'));await b.poll();
 assert.equal(b.window.ravnBell.count('reels'),0);
 b.setPermission(false);await b.showAgain();assert.equal(b.window.ravnBell.count('reels'),1);
 assert.match(b.alert.textContent,/Reels/);
 // A sign-out/account switch invalidates old banners and never shows the old user's data.
 const old=b.alert;await b.switchTo(A);
 assert.equal(old.removed,true);assert.equal(b.window.ravnBell.count('reels'),0);
 old.click();await settle();assert.deepEqual(b.opened,[[B,id(2)]]);
 assert.equal(b.alert,undefined);
 console.log('PASS: two independent simulated website sessions, account isolation, foreground alerts without OS permission, counts, exact taps, deduplication, normal OS alerts, worker failure fallback, visibility catchup and account switching.');
})().catch(e=>{console.error(e);process.exitCode=1});
