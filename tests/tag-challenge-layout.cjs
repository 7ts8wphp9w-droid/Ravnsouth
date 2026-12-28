const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.env.RAVN_WEB_ROOT||'./',s=fs.readFileSync(root+'vault-social.3ef5f6b6.js','utf8');
const cut=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i);return s.slice(i,j)};
const functions=cut('function tagChallengeFist','async function shareMedia')+cut('let viewerMuted=null','function mediaActions')+cut('function tagLinks','function tagPicker')+cut('function repControl','let hold=null')+cut('function openDialog(html,label)','const postColours=');
assert.match(s,/if\(match\)openDialog\('<h2>Tag Challenge<\/h2>'\+tagCard\(match\),'Tag Challenge'\)/);
assert.match(s,/function tagCard\(match\)[\s\S]*?\$\{tagRules\}/);
(async()=>{
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
const page=await browser.newPage();
const stubs=`
let pending=null;const esc=x=>String(x),member=id=>({name:id==='e'?'EttyT':'Member'}),s={name:'Owner'},cleanTags=x=>x||[];
const data={posts:[],stories:[],likes:[],storyComments:{}},likeCounts=new Map(),reelViewCounts=new Map([['tag',1],['reply',1],['reel',1],['plain',1]]),results=new Map(),tagMatches=new Map([['tag',{challenge_id:'tag'}]]);
const community={identity:()=> 'me',view:async()=>{}},DAY=86400000;
const mediaAvailable=()=>true,media=()=>'<div class="rep-media-stage"><video class="vs-media" playsinline></video></div>',isVideoMedia=()=>true,mentionText=esc,postBodyText=x=>x.text,postContext=()=>'',hydrate=()=>{},activeStories=()=>[],visibleFriendStories=()=>[],authorGroups=x=>[x],refreshReelViewCount=async()=>{},previewTile=()=>'<button class="vs-story">response preview</button>',repTotal=x=>x+' Reps',reelViewLabel=x=>x||0;
const challengeStatus=()=>'<p class="mini">Original rules</p><button class="btn-outline">View old challenge</button>';
const shareSection=()=> 'reel',sharedMediaPages={reel:{type:'reel'}},icon=()=>'<svg class="rep-icon" width="24" height="24"></svg>',repDumbbell=icon;
`;
for(const settings of [{spacing:'standard',fist:'standard',glass:'standard'},{spacing:'compact',fist:'standard',glass:'soft'},{spacing:'relaxed',fist:'large',glass:'soft'},{spacing:'compact',fist:'large',glass:'standard'}]){
for(const viewport of [{width:320,height:568},{width:390,height:844},{width:430,height:932},{width:844,height:390},{width:1200,height:800}]){
await page.setViewportSize(viewport);
await page.setContent('<!doctype html><body></body>');
await page.evaluate(settings=>{for(const [k,v] of Object.entries(settings))document.documentElement.setAttribute('data-ravn-tag-'+k,v)},settings);
for(const path of ['styles.css','vault-social.css','repbook.1809c2f0.css'])await page.addStyleTag({content:fs.readFileSync(root+path,'utf8')});
await page.addScriptTag({content:'(()=>{'+stubs+functions+';window.openTest=(type,mode,id,reply)=>openMediaViewer({id,type,arenaMode:mode,reply,author:"e",tags:["e"],text:"",at:Date.now()});})();'});
for(const [id,reply] of [['tag',null],['reply','tag']]){
await page.evaluate(([id,reply])=>window.openTest('reel','tag',id,reply),[id,reply]);
const result=await page.evaluate(()=>{
 const d=document.querySelector('#vs-dialog'),stage=d.querySelector('.rep-media-stage'),handle=d.querySelector('.vs-tags'),fist=d.querySelector('.rep-tag-fist'),rep=d.querySelector('.rep-react'),tools=d.querySelector('.story-tools'),details=d.querySelector('.rep-viewer-details');
 const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height}};
 return {stage:rect(stage),handle:rect(handle),fist:rect(fist),rep:rect(rep),tools:rect(tools),details:rect(details),label:fist.getAttribute('aria-label'),action:fist.dataset.vs,id:fist.dataset.id,handleText:handle.textContent,href:handle.querySelector('a').getAttribute('href'),rules:d.textContent.includes('Original rules'),next:fist.nextElementSibling===tools,controls:[...tools.querySelectorAll('[data-vs],.rep-volume,.rep-view-count')].length};
});
assert.equal(result.action,'tag-match');assert.equal(result.label,'View Tag Challenge');assert.equal(result.id,'tag');assert.equal(result.handleText,'@EttyT');assert.equal(result.href,'#/repbook/member/e');assert(!result.rules);assert(result.next);assert(result.controls===5);assert(result.fist.w===(settings.fist==='large'?48:44)&&result.fist.h===(settings.fist==='large'?48:44));assert(result.stage.bottom<=result.handle.y+1);assert(result.fist.bottom<=result.rep.y+1);assert(result.tools.right<=viewport.width+1);assert(result.tools.bottom<=viewport.height+1);assert(result.stage.h>100);
console.log('PASS',settings,viewport,id);
}
await page.evaluate(()=>window.openTest('reel','reel','reel',null));
assert.equal(await page.locator('.rep-tag-fist').count(),0);assert.equal(await page.locator('.rep-tag-viewer').count(),0);assert.match(await page.locator('.vs-tags').innerText(),/^With/);assert.match(await page.locator('#vs-dialog').innerText(),/Original rules/);
await page.evaluate(()=>window.openTest('reel',null,'plain',null));assert.equal(await page.locator('.rep-tag-viewer').count(),0);
}
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
