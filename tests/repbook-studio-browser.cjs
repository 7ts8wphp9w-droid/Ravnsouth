const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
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
   window.result.duration=video.duration;
   // Audibly inspect the encoded soundtrack with an analyser, without outputting sound.
   const ctx=new AudioContext(),source=ctx.createMediaElementSource(video),analyser=ctx.createAnalyser(),gain=ctx.createGain();
   analyser.fftSize=2048;gain.gain.value=0;source.connect(analyser);analyser.connect(gain);gain.connect(ctx.destination);
   try{
     await ctx.resume();await video.play();
     const samples=new Float32Array(analyser.fftSize);let peak=0;
     for(let n=0;n<38&&!video.ended;n++){analyser.getFloatTimeDomainData(samples);for(const a of samples)peak=Math.max(peak,Math.abs(a));await new Promise(r=>setTimeout(r,35))}
     window.result.audioPeak=peak;
   }finally{video.pause();source.disconnect();analyser.disconnect();gain.disconnect();await ctx.close()}
   return Number.isFinite(video.duration)&&video.duration>0}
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
 // Synthetic test pulses, not a music track: a quiet intro and regularly spaced clicks.
 const rate=8000,n=rate*8,wav=Buffer.alloc(44+n*2);
 wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
 wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
 wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*2,40);
 for(let i=Math.round(1.2*rate);i<n;i+=rate/2)for(let j=0;j<Math.min(240,n-i);j++)wav.writeInt16LE(Math.round(14000*(1-j/240)*(j%2?1:-1)),44+(i+j)*2);
 await page.locator('[data-rs-rights]').check();
 await page.locator('[data-rs-music]').setInputFiles({name:'audio-test-pulses.wav',mimeType:'audio/wav',buffer:wav});
 await page.waitForFunction(()=>!document.querySelector('[data-rs-audio-editor]').hidden&&!document.querySelector('[data-rs="autocut"]').disabled);
 assert.match(await page.locator('[data-rs-music-name]').innerText(),/test-pulses/);
 assert(await page.locator('[data-rs-wave]').isVisible());
 await page.locator('[data-rs-music-start]').fill('1.25');await page.locator('[data-rs-music-start]').press('Tab');
 await page.locator('[data-rs-music-end]').fill('5.25');await page.locator('[data-rs-music-end]').press('Tab');
 assert.match(await page.locator('[data-rs-selection]').innerText(),/4.0s/);
 await page.locator('[data-rs="audition"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-rs="audition"]').textContent==='Stop audio');
 await page.locator('[data-rs="audition"]').click();
 assert.equal(await page.locator('[data-rs="audition"]').innerText(),'Preview section');
 await page.locator('[data-rs-beat-mode]').selectOption('manual');
 await page.locator('[data-rs-bpm]').fill('120');await page.locator('[data-rs-bpm]').press('Tab');
 await page.locator('[data-rs-first-beat]').fill('0.15');await page.locator('[data-rs-first-beat]').press('Tab');
 await page.locator('[data-rs="autocut"]').click();
 assert.match(await page.locator('[data-rs-time]').innerText(),/25.0s/);
 assert.match(await page.locator('[data-rs-cut-info]').innerText(),/1\/1 cuts on beat/);
 await page.locator('[data-rs="undo-cut"]').click();
 assert.match(await page.locator('[data-rs-time]').innerText(),/6.0s/);
 await page.locator('[data-rs="autocut"]').click();
 await page.locator('[data-clip-action=down]').first().click();
 assert.match(await page.locator('.rs-clip-details small').first().innerText(),/clip-1.png/);
 for(const row of await page.locator('[data-trim=end]').all()){await row.fill('0.75');await row.press('Tab')}
 await page.locator('[data-rs-music-end]').fill('2.05');await page.locator('[data-rs-music-end]').press('Tab');
 assert.match(await page.locator('[data-rs-selection]').innerText(),/0.8s/);
 await page.locator('[data-rs-text]').fill('Test reel');
 await page.locator('[data-rs-filter]').selectOption('Vivid');
 assert(await page.locator('[data-rs="export"]').isEnabled(),'browser must support local export');
 assert(await page.evaluate(()=>{const d=document.querySelector('#repbook-studio');return d.scrollWidth<=innerWidth+1&&d.getBoundingClientRect().width<=innerWidth+1}));
 await page.locator('[data-rs="export"]').click();
 await page.waitForFunction(()=>window.result&&Number.isFinite(window.result.duration)&&!document.querySelector('#repbook-studio'),{},{timeout:30000});
 const result=await page.evaluate(()=>window.result);
 assert(['video/mp4','video/webm'].includes(result.type));assert(result.size>0&&result.size<25*1024*1024);assert(result.duration>=1&&result.duration<5);assert(result.audioPeak>.01,'encoded video should contain the selected audio pulses');
 assert.deepEqual(errors,[]);
 console.log('PASS: Reel-only Studio, music consent, selected audio waveform, audition/stop, manual beat AutoCut/undo, reorder, trim, text, mobile layout, playable video with encoded audio and composer handoff',result);
 await page.locator('#vs-kind').selectOption('story');assert(await page.locator('[data-rep-studio]').isHidden());
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
