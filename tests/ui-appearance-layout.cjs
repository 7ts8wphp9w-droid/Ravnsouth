const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const fixture='<main class="repbook-social repbook-section"><div class="rep-header rep-top"><div class="rep-header-actions"><button class="rep-glass">Home</button><span class="ravn-section-count" aria-label="3 unread">3</span><span class="ravn-section-count" hidden>0</span></div></div><nav class="vs-nav rep-dock"><a aria-current="page">Arena</a><a>Reels</a></nav><div class="rep-people-directory"><ul class="rep-people-list"><li class="rep-people-row">First</li><li class="rep-people-row">Second</li></ul></div><article class="vs-post"><p class="vs-post-text">Example feed caption</p></article></main><div id="vs-dialog" class="story-player"><div class="story-tools"><button class="rep-react">Rep</button><button class="rep-volume">Mute</button><span class="rep-view-count">2</span></div></div>';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage();
 for(const width of [320,390,430,1200]){
  await page.setViewportSize({width,height:800});await page.setContent(fixture);
  for(const name of ['styles.css','repbook.1809c2f0.css','repbook-messenger.css','ui-patch-v2.css'])await page.addStyleTag({content:fs.readFileSync(name,'utf8')});
  await page.addStyleTag({content:'.ravn-section-count[hidden]{display:none!important}.ravn-section-count{background:#795f87;color:#f0e0f5}'});
  const get=()=>page.evaluate(()=>{
   const cs=s=>getComputedStyle(document.querySelector(s)), rect=s=>document.querySelector(s).getBoundingClientRect();
   return {counter:cs('.ravn-section-count').backgroundColor,hidden:cs('.ravn-section-count[hidden]').display,glass:cs('.rep-glass').filter,current:cs('[aria-current=page]').filter,people:cs('.rep-people-list').gap,reel:cs('.story-tools').gap,feed:cs('.vs-post-text').fontSize,button:rect('.rep-glass').width,mute:rect('.rep-volume').width,count:document.querySelector('.ravn-section-count').textContent};
  });
  const standard=await get();
  await page.evaluate(()=>{for(const [name,value] of Object.entries({'counter-tone':'muted','glass-tone':'soft','people-spacing':'compact','reel-controls':'compact','feed-text':'large'}))document.documentElement.setAttribute('data-ravn-'+name,value)});
  const p=await get();
  assert.equal(p.counter,'rgb(98, 78, 109)');assert.equal(p.glass,'brightness(0.91)');assert.equal(p.people,'7px');assert.equal(p.feed,'16px');assert.equal(p.hidden,'none');assert.equal(p.count,'3');assert.equal(p.current,standard.current);assert.equal(p.button,standard.button);assert.equal(p.mute,standard.mute);assert(parseFloat(p.reel)<=parseFloat(standard.reel));
  await page.evaluate(()=>{for(const name of ['counter-tone','glass-tone','people-spacing','reel-controls','feed-text'])document.documentElement.setAttribute('data-ravn-'+name,'standard')});
  assert.deepEqual(await get(),standard);console.log('PASS appearance variants and rollback',width);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
