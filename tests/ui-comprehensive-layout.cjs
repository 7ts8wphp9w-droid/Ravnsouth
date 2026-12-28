const {chromium}=require('playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const samplePng='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAZklEQVR4nO3UMQEAIAhEUfpnMoshLKAJlANBGW5gvf8mpLchP+9rnAACvIAJXAoACZshmXEIkR1XES/iR0RpQGR8iyCAAAIIKP0JSwCiENt9BHCLOG6jAC9C3bUALBB4zwMIPQIIWDJGpDFH6PVuAAAAAElFTkSuQmCC';
const fixture='<main class="repbook-social repbook-section"><div class="rep-header rep-top"><div class="rep-header-actions"><a class="rep-glass" href="#/home" aria-label="Home"><svg class="rep-icon" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 2L20 20"/></svg></a><span class="ravn-section-count" aria-label="3 unread">3</span><span class="ravn-section-count" hidden>0</span></div></div><nav class="vs-nav rep-dock"><a aria-current="page" href="#/repbook/challenges">Arena</a><a href="#/repbook/reels">Reels</a><a href="#/repbook/journal">Journal</a></nav><div class="rep-people-directory"><ul class="rep-people-list"><li class="rep-people-row">First</li><li class="rep-people-row">Second</li></ul></div><div class="repbook-feed"><aside class="rep-profile-side"><a class="rep-rank" href="#/repbook/journal">Journal duplicate</a></aside></div><article class="vs-post"><p class="vs-post-text">Example feed caption</p></article></main><div id="vs-dialog" class="story-player rep-tag-viewer"><button class="rep-tag-fist" aria-label="View Tag Challenge"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 1L20 20"/></svg></button><div class="story-tools"><button class="rep-react">Rep</button><button class="rep-volume">Mute</button><span class="rep-view-count">2</span></div></div>';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage();
 for(const width of [320,390,430,1200]){
  await page.setViewportSize({width,height:800});await page.setContent(fixture);
  for(const name of ['styles.css','repbook.1809c2f0.css','repbook-messenger.css','ui-patch-v3.css'])await page.addStyleTag({content:fs.readFileSync(name,'utf8')});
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
  assert.deepEqual(await get(),standard);
  const measure=()=>page.evaluate(()=>{
   const e=document.querySelector('.rep-header-actions .rep-glass'),v=document.querySelector('.rep-tag-fist'),r=e.getBoundingClientRect(),s=v.getBoundingClientRect();
   return {homeW:r.width,homeH:r.height,tagW:s.width,tagH:s.height,homeLabel:e.getAttribute('aria-label'),tagLabel:v.getAttribute('aria-label'),tagBg:getComputedStyle(v.querySelector('svg')).backgroundImage,activeBg:getComputedStyle(document.querySelector('[aria-current=page]')).backgroundImage,duplicate:getComputedStyle(document.querySelector('.rep-rank')).display,nav:getComputedStyle(document.querySelector('.vs-nav a[href="#/repbook/journal"]')).display};
  });
  const before=await measure();
  await page.evaluate(async sample=>{
    const img=new Image();img.src='data:image/png;base64,'+sample;await img.decode();
    document.documentElement.style.setProperty('--ravn-icon-tag','url("data:image/png;base64,'+sample+'")');
    document.documentElement.setAttribute('data-ravn-icon-tag','custom');
    document.documentElement.setAttribute('data-ravn-bubble-shell','plain');
    document.documentElement.setAttribute('data-ravn-journal-shortcut','hidden');
  },samplePng);
  const after=await measure();
  assert.match(after.tagBg,/data:image\/png;base64/);assert.equal(after.activeBg,before.activeBg);
  for(const key of ['homeW','homeH','tagW','tagH','homeLabel','tagLabel'])assert.equal(after[key],before[key],key);
  assert.equal(after.duplicate,'none');assert.notEqual(after.nav,'none');
  assert.equal(await page.locator('.rep-tag-fist svg path').evaluate(el=>getComputedStyle(el).visibility),'hidden');
  await page.evaluate(()=>{document.documentElement.removeAttribute('data-ravn-icon-tag');document.documentElement.style.removeProperty('--ravn-icon-tag');document.documentElement.setAttribute('data-ravn-bubble-shell','standard');document.documentElement.setAttribute('data-ravn-journal-shortcut','standard')});
  assert.deepEqual(await measure(),before);console.log('PASS comprehensive appearance, icon, duplicate removal and rollback',width);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
