/* Exact Android activity routing tests, using the real staged handler and fake authorised data. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const www=path.join(__dirname,'../www');
const key=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [me,actor,post,story,reel,challenge,comment,chat,invite,event,missing]=Array.from({length:11},(_,i)=>key(i+1));
const base={serverId:event,actor,targetId:post,category:'feed',key:'feed/'+post,readAt:null};
async function routes(){
 let signed=me,route='/home',opened=[],calls=[],focused=null,commentOpened=false;
 const node={dataset:{commentId:comment},focus:()=>focused=comment,scrollIntoView:()=>{}};
 const opener={dataset:{id:post}};
 const data={posts:[{id:post,type:'post'},{id:reel,type:'reel'},{id:challenge,type:'reel',arenaMode:'tag'}],stories:[{id:story,type:'story'}],storyComments:{[post]:[{id:comment}]}};
 const w={repbookMessenger:{openActivityNotification:async(...args)=>{calls.push(args);return true}}};
 const ctx=vm.createContext({window:w,s:{joined:true},community:{identity:()=>signed},people:[{id:actor}],data,
  tagMatches:new Map([[challenge,{creator_id:me,challenger_id:actor}]]),expiryAlerts:[{key:'expiry/'+post,message:'Expired post'}],
  mediaAvailable:()=>true,shareSection:x=>x.arenaMode?'challenges':({post:'posts',reel:'reels',story:'stories'})[x.type],
  path:()=>route,navto:p=>{route=p},render:()=>{},toast:()=>{},esc:String,tagCard:()=>'<p>verified match</p>',loadTile:()=>{},
  openDialog:(html,label)=>{opened.push(label);return {querySelectorAll:()=>[]}},
  openMediaViewer:(x,items,flag)=>{opened.push([x.id,flag])},
  openCommentSheet:(x,b)=>{commentOpened=x.id===post&&b===opener},
  document:{querySelectorAll:sel=>sel.startsWith('.rep-comment-sheet')?(commentOpened?[node]:[]):[opener]}
 });
 let src=fs.readFileSync(path.join(www,'vault-social.3ef5f6b6.js'),'utf8');
 let a=src.indexOf('window.ravnOpenActivityNotification=async'),b=src.indexOf('function openDialog(html,label){',a);
 assert(a>=0&&b>a);vm.runInContext(src.slice(a,b),ctx);const open=w.ravnOpenActivityNotification;
 const row=(category,targetId,key='')=>({...base,category,targetId,key});
 assert(await open(me,base));assert.equal(route,'/repbook/posts/'+post);
 assert(await open(me,row('story',story)));assert.equal(route,'/repbook/stories/'+story);assert.deepEqual(opened.pop(),[story,true]);
 assert(await open(me,row('reel',reel)));assert.equal(route,'/repbook/reels/'+reel);
 assert(await open(me,row('challenge',challenge)));assert.equal(route,'/repbook/challenges/'+challenge);
 assert(await open(me,row('rep',post)));assert.equal(route,'/repbook/posts/'+post);
 assert(await open(me,row('mention',story)));
 assert(await open(me,row('comment',post,'comment/'+comment)));assert.equal(focused,comment);
 focused=null;assert(await open(me,row('reply',post,'reply/'+comment)));assert.equal(focused,comment);
 for(const category of ['tag_invite','tag_response','tag_result']){assert(await open(me,row(category,challenge)));assert.equal(route,'/repbook/challenges');assert.equal(opened.pop(),'Tag Challenge')}
 assert(await open(me,row('follow',actor)));assert.equal(route,'/repbook/member/'+actor);
 assert(await open(me,row('award',null)));assert.equal(route,'/repbook/achievements');
 assert(await open(me,row('expiry',post)));assert.equal(route,'/profile');assert.equal(opened.pop(),'Content expiry');
 assert(await open(me,row('wings',chat)));assert.deepEqual(calls.pop(),[me,chat,null]);
 assert(await open(me,row('wings_response',chat)));assert.deepEqual(calls.pop(),[me,chat,null]);
 assert(await open(me,row('wings_invite',chat,'wing-invite/'+invite)));assert.deepEqual(calls.pop(),[me,chat,invite]);
 const prior=route;
 for(const bad of [row('follow',missing),row('feed',missing),row('comment',post,'comment/'+missing),row('tag_invite',missing),row('wings_invite',chat,'malformed'),row('reel',post),row('unknown',post),{...base,serverId:'invalid'}])assert.equal(await open(me,bad),false);
 assert.equal(route,prior);signed=actor;assert.equal(await open(me,base),false);
 console.log('PASS: specific feed, reel, story, challenge, comment/reply, follow, award, expiry and Wings routing; missing/foreign targets rejected');
}
async function nativeTap(){
 let signed=me,session=me,tap=null,rows=[base],read=[],routed=[],alerts=[],refresh=true,allowed=true,loaded=true;
 const plugin={consumeActivityTap:async()=>{const t=tap;tap=null;return t},alert:async body=>alerts.push(body)};
 const win={Capacitor:{Plugins:{RavnNotifications:plugin}},addEventListener:()=>{},androidNotifications:{enabled:()=>allowed},
  ravnBell:{refresh:async()=>refresh,rows:()=>rows,markRead:async ids=>read.push(...ids)},
  loadCommunity:async()=>loaded,ravnOpenActivityNotification:async(user,row)=>{routed.push([user,row.serverId]);return true}};
 const ctx=vm.createContext({window:win,community:{identity:()=>signed,client:{auth:{getSession:async()=>({data:{session:{user:{id:session}}}})}}},s:{joined:true},
 document:{hidden:false,querySelector:()=>null,addEventListener:()=>{}},Date,Promise});
 vm.runInContext(fs.readFileSync(path.join(www,'activity-notifications.js'),'utf8'),ctx);const api=win.ravnActivityNotifications;
 tap={member:actor,activity:event};await api.drain();assert.equal(read.length,0);
 tap={member:me,activity:missing};await api.drain();assert.equal(routed.length,0);
 session=actor;tap={member:me,activity:event};await api.drain();assert.equal(read.length,0);
 session=me;tap={member:me,activity:event};await api.drain();assert.deepEqual(read,[event]);assert.deepEqual(routed,[[me,event]]);
 await api.drain();assert.equal(read.length,1);
 api.observe();assert.equal(alerts.length,0);
 rows=[...rows,{...base,serverId:missing,category:'comment'}];api.observe();assert.equal(alerts.length,1);assert.equal(alerts[0].activity,missing);
 api.observe();assert.equal(alerts.length,1);
 signed=actor;api.observe();assert.equal(alerts.length,1);
 console.log('PASS: account-bound tap, exact event-only receipt, no initial backlog, stale or wrong-account alerts blocked');
}
(async()=>{await routes();await nativeTap()})().catch(err=>{console.error(err);process.exitCode=1});
