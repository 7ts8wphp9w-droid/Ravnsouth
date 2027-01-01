const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'..','www','vault-social.3ef5f6b6.js'),'utf8');
const cut=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);assert(a>=0&&b>a);return source.slice(a,b)};
const NOW=Date.parse('2027-01-01T12:00:00Z'),DAY=86400000,dt=n=>new Date(NOW+n).toISOString();
const fixture=(id,extra={})=>({challenge_id:id,invited_at:dt(-DAY),creator_expires_at:dt(-1000),reply_deadline:dt(2000),response_id:null,response_expires_at:null,resolved_at:null,winner_id:null,gold_step:null,...extra});
test('Arena only shows active Tag Challenges, without deleting results or rewards',()=>{
 const matches=[fixture('waiting'),fixture('response-active',{response_id:'response',response_expires_at:dt(5000),reply_deadline:dt(-1000)}),fixture('expired',{reply_deadline:dt(0)}),fixture('resolved',{resolved_at:dt(-1000),winner_id:'member',gold_step:'Motivation'}),fixture('cancelled',{resolved_at:dt(-1000),outcome:'cancelled'})];
 const map=new Map(matches.map(m=>[m.challenge_id,m]));
 const context={tagMatches:map,window:{ravnBell:{badge:()=>''}},tagCard:m=>m.challenge_id,Date:{now:()=>NOW,parse:Date.parse}};
 vm.runInNewContext(cut('function tagChallengeEndsAt(match)','function challengeStatus(item)'),context);
 const html=context.window.ravnTagMatches();assert.match(html,/waiting/);assert.match(html,/response-active/);assert.doesNotMatch(html,/expired|resolved|cancelled/);
 assert.equal(map.size,5);assert.equal(map.get('resolved').winner_id,'member');assert.equal(map.get('resolved').gold_step,'Motivation');
 assert.match(source,/s\.tagWinPoints=25\*live\.tagMatches\.filter/);assert.match(source,/for\(const match of tagMatches\.values\(\)\)[\s\S]*?step\.gold\+\+/);
});
test('open Arena updates at final response deadline even without remaining media',()=>{
 let now=NOW,task=null,renders=0;
 const current=fixture('response-active',{response_id:'response',response_expires_at:dt(5000),reply_deadline:dt(-1000)});
 const context={tagMatches:new Map([[current.challenge_id,current]]),window:{ravnBell:{badge:()=>''}},tagCard:m=>m.challenge_id,Date:{now:()=>now,parse:Date.parse},DAY,expiryTimer:null,data:{stories:[],posts:[]},setTimeout:(fn,wait)=>{task={fn,wait};return 1},clearTimeout:()=>{task=null},document:{querySelector:()=>null},s:{joined:true},onJournal:()=>false,path:()=>'/repbook/challenges',render:()=>renders++};
 vm.createContext(context);vm.runInContext(cut('function tagChallengeEndsAt(match)','function challengeStatus(item)')+cut('function scheduleExpiry(){','function legacyActivityAlerts(){'),context);
 vm.runInContext('scheduleExpiry()',context);assert.equal(task.wait,5000);assert.match(context.window.ravnTagMatches(),/response-active/);
 now+=5000;task.fn();assert.equal(renders,1);assert.equal(context.window.ravnTagMatches(),'');assert.equal(task,null);assert.equal(context.tagMatches.size,1);
});
