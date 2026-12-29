const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.env.RAVN_WEB_ROOT||'./';
const source=fs.readFileSync(root+'vault-social.3ef5f6b6.js','utf8');
const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);assert(i>=0&&j>i);return source.slice(i,j)};
const functions=cut('const member=id=>','let verifiedMonth=')+cut('function repTotal(count)','function reelViewLabel')+cut('const tagRules=','window.ravnTagMatches=')+cut('function openDialog(html,label)','const postColours=')+cut('async function loadTile(el)','const seenFeedPosts=');
const stub=`
const s={name:'Ravnsouth'},profilePath='own.jpg',people=[{id:'other',name:'EttyT',avatar:'other.jpg'},{id:'no-photo',name:'No Photo'},{id:'bad-photo',name:'Bad Photo',avatar:'bad.jpg'},{id:'broken-photo',name:'Broken Photo',avatar:'broken.jpg'}];
const data={posts:[{id:'reel'}]},likeCounts=new Map(),mediaUrls=new Map();
const esc=x=>String(x).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const community={identity:()=> 'self',signed:async key=>{if(key==='bad.jpg')throw Error('unavailable');if(key==='broken.jpg')return 'data:image/png;base64,bad';return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}};
let pending=null;const DAY=86400000;
const match={challenge_id:'reel',creator_id:'self',challenger_id:'other',creator_reps:1,response_reps:0,creator_expires_at:'2020-01-01T12:00:00Z',reply_deadline:'2020-01-01T12:00:00Z',outcome:'no_response',resolved_at:'2020-01-01T12:00:00Z'};
window.draw=(variant={},dialog=false)=>{const html=tagCard({...match,...variant});if(dialog)openDialog('<h2>Tag Challenge</h2>'+html,'Tag Challenge');else document.querySelector('main').innerHTML='<article class="card">'+html+'</article>';document.querySelectorAll('[data-media]').forEach(loadTile)};
`;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage();
  for(const width of [320,390,430,844,1200]){
   await page.setViewportSize({width,height:844});
   await page.setContent('<!doctype html><body class="repbook-social"><main class="page"></main></body>');
   for(const path of ['styles.css','vault-social.css','repbook.1809c2f0.css'])await page.addStyleTag({content:fs.readFileSync(root+path,'utf8')});
   await page.addScriptTag({content:'(()=>{'+functions+stub+'})()'});
   await page.evaluate(()=>window.draw());
   const entries=page.locator('.rep-tag-entries');
   assert.equal(await entries.locator('.rep-tag-profile').count(),2);
   assert.equal(await entries.locator('a').first().getAttribute('href'),'#/profile');
   assert.equal(await entries.locator('a').last().getAttribute('href'),'#/repbook/member/other');
   assert.equal(await entries.getByRole('link',{name:'View profile: EttyT'}).count(),1);
   assert.equal(await entries.locator('img').count(),2);
   await page.waitForFunction(()=>[...document.querySelectorAll('.rep-tag-profile img')].every(x=>x.complete&&x.naturalWidth>0));
   const body=await entries.innerText();
   assert(!body.includes('Ravnsouth')&&!body.includes('EttyT'));
   assert.match(body,/Voting ended/); assert.match(body,/Response due/);
   assert.match(body,/1 Rep/); assert.match(body,/0 Reps/);
   assert.equal(await entries.getByRole('button',{name:'Watch reel'}).count(),1);
   assert.match(await page.locator('main').innerText(),/No response.*No Reel Challenge milestone reached/s);
   for(const bubble of await entries.locator('a').all()){
    const b=await bubble.boundingBox();assert.equal(b.width,48);assert.equal(b.height,48);assert(b.x>=0&&b.x+b.width<=width);
   }
   assert.equal(await entries.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   await page.evaluate(()=>window.draw({challenger_id:'no-photo'}));
   assert.equal(await entries.locator('li').last().locator('.vs-avatar').innerText(),'N');
   await page.evaluate(()=>window.draw({challenger_id:'bad-photo'}));
   await entries.locator('li').last().locator('span.vs-avatar').waitFor();
   assert.equal(await entries.locator('li').last().locator('.vs-avatar').innerText(),'B');
   await page.evaluate(()=>window.draw({challenger_id:'broken-photo'}));
   await entries.locator('li').last().locator('span.vs-avatar').waitFor();
   assert.equal(await entries.locator('li').last().locator('.vs-avatar').innerText(),'B');
   await page.evaluate(()=>window.draw({outcome:'win',winner_id:'other'}));
   assert.equal(await page.locator('.rep-tag-winner').getByRole('link',{name:'View profile: EttyT'}).count(),1);
   assert.match(await page.locator('.rep-tag-winner').innerText(),/Won a gold trophy and 25 points/);
   await page.evaluate(()=>window.draw({creator_id:'other',challenger_id:'self',outcome:null,resolved_at:null,reply_deadline:'2100-01-01T00:00:00Z'},true));
   assert.equal(await page.locator('dialog').getByRole('button',{name:'Post your response'}).count(),1);
   await page.locator('dialog').getByRole('link',{name:'View profile: Ravnsouth'}).click();
   await page.waitForFunction(()=>!document.querySelector('dialog[open]'));
   console.log('PASS',width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
