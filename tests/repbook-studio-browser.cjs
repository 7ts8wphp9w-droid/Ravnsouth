const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.setContent('<!doctype html><body><form><select id="vs-kind"><option>post</option><option>reel</option><option>story</option></select><div class="rep-composer-media"><input id="vs-upload" type="file"><small data-upload-limits></small></div></form></body>');
 for(const name of ['studio-engine.js','repbook-studio.js'])await page.addScriptTag({path:path.join(__dirname,'..',name)});
 await page.addStyleTag({path:path.join(__dirname,'..','repbook-studio.css')});
 await page.evaluate(()=>{window.repbookStudio.attach(document.querySelector('form'),async file=>{
   window.result={type:file.type,size:file.size};
   const video=document.createElement('video'),url=URL.createObjectURL(file);
   try{await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=reject;video.src=url;setTimeout(()=>reject(Error('metadata timeout')),8000)});
   window.result.duration=video.duration;return Number.isFinite(video.duration)&&video.duration>0}
   finally{video.removeAttribute('src');URL.revokeObjectURL(url)}
 })});
 assert(await page.locator('[data-rep-studio]').isHidden());
 await page.locator('#vs-kind').selectOption('reel');
 assert(await page.locator('[data-rep-studio]').isVisible());
 await page.locator('[data-rep-studio]').click();
 assert(await page.locator('#repbook-studio').isVisible());
 assert(await page.locator('[data-rs-music]').isDisabled());
 await page.locator('[data-rs-rights]').check();assert(!(await page.locator('[data-rs-music]').isDisabled()));
 await page.locator('[data-rs-rights]').uncheck();assert(await page.locator('[data-rs-music]').isDisabled());
 const images=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=180;canvas.height=320;const ctx=canvas.getContext('2d');
  return ['#4b2775','#333b52'].map(color=>{ctx.fillStyle=color;ctx.fillRect(0,0,180,320);return canvas.toDataURL('image/png').split(',')[1]})
 });
 await page.locator('[data-rs-media]').setInputFiles(images.map((data,i)=>({name:'clip-'+i+'.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})));
 await page.waitForFunction(()=>document.querySelectorAll('.rs-clip').length===2&&!document.querySelector('[data-rs-media]').disabled);
 await page.locator('[data-rs="autocut"]').click();
 assert.match(await page.locator('[data-rs-time]').innerText(),/25.0s/);
 await page.locator('[data-clip-action=down]').first().click();
 assert.match(await page.locator('.rs-clip-details small').first().innerText(),/clip-1.png/);
 for(const row of await page.locator('[data-trim=end]').all()){await row.fill('0.75');await row.press('Tab')}
 await page.locator('[data-rs-text]').fill('Test reel');
 await page.locator('[data-rs-filter]').selectOption('Vivid');
 assert(await page.locator('[data-rs="export"]').isEnabled(),'browser must support local export');
 assert(await page.evaluate(()=>{const d=document.querySelector('#repbook-studio');return d.scrollWidth<=innerWidth+1&&d.getBoundingClientRect().width<=innerWidth+1}));
 await page.locator('[data-rs="export"]').click();
 await page.waitForFunction(()=>window.result&&Number.isFinite(window.result.duration)&&!document.querySelector('#repbook-studio'),{},{timeout:30000});
 const result=await page.evaluate(()=>window.result);
 assert(['video/mp4','video/webm'].includes(result.type));assert(result.size>0&&result.size<25*1024*1024);assert(result.duration>=1&&result.duration<5);
 assert.deepEqual(errors,[]);
 console.log('PASS: Reel-only Studio, music consent, multi-image import, AutoCut, reorder, trim, text, mobile layout, playable video export and composer handoff',result);
 await page.locator('#vs-kind').selectOption('story');assert(await page.locator('[data-rep-studio]').isHidden());
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
