const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<!doctype html><body><form><select id="vs-kind"><option>reel</option></select><div class="rep-composer-media"><input id="vs-upload" type="file"><small data-upload-limits></small></div></form></body>');
  for(const name of ['studio-engine.js','repbook-studio.js'])await page.addScriptTag({path:path.join(__dirname,'..',name)});
  await page.addStyleTag({path:path.join(__dirname,'..','repbook-studio.css')});
  const audioResults=await page.evaluate(async()=>{
    const E=window.repStudioEngine,delay=ms=>new Promise(r=>setTimeout(r,ms)),ctx=new AudioContext();
    await ctx.resume();
    // Synthetic calibration signals only: a separate test frequency for source video,
    // selected audio and excluded audio. No music or third-party recordings are used.
    const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;
    const sourceCanvas=document.createElement('canvas');sourceCanvas.width=180;sourceCanvas.height=320;
    const draw=sourceCanvas.getContext('2d');draw.fillStyle='#904030';draw.fillRect(0,0,180,320);
    const stream=sourceCanvas.captureStream(24),tone=ctx.createOscillator(),toneGain=ctx.createGain(),dest=ctx.createMediaStreamDestination();
    tone.frequency.value=403;toneGain.gain.value=.22;tone.connect(toneGain);toneGain.connect(dest);stream.addTrack(dest.stream.getAudioTracks()[0]);
    const recorder=new MediaRecorder(stream,{mimeType:E.supportedMime()}),pieces=[];
    recorder.ondataavailable=e=>{if(e.data.size)pieces.push(e.data)};
    const done=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject});
    recorder.start(100);tone.start();
    for(let i=0;i<43;i++){draw.fillStyle='#904030';draw.fillRect(0,0,180,320);draw.fillStyle='#fff';draw.fillRect(i%30,5,8,8);await delay(40)}
    recorder.stop();tone.stop();await done;stream.getTracks().forEach(t=>t.stop());tone.disconnect();toneGain.disconnect();
    let bytes=new Blob(pieces,{type:recorder.mimeType.includes('mp4')?'video/mp4':'video/webm'});
    if(bytes.type==='video/webm')bytes=new Blob([E.patchWebmDuration(await bytes.arrayBuffer(),1.7)],{type:bytes.type});
    const url=URL.createObjectURL(bytes),video=document.createElement('video');video.playsInline=true;video.muted=true;
    const loaded=new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=reject;setTimeout(()=>reject(Error('source video load timeout')),8000)});
    video.src=url;await loaded;
    if(video.duration<1.3)throw Error('synthetic source was shorter than expected');
    draw.fillStyle='#204080';draw.fillRect(0,0,180,320);
    const image=new Image();const imageReady=new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=reject});image.src=sourceCanvas.toDataURL();await imageReady;
    const original=ctx.createMediaElementSource(video);
    const audio=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),pcm=audio.getChannelData(0);
    for(let i=0;i<pcm.length;i++){const t=i/ctx.sampleRate,f=t>=.5&&t<1.3?913:1501;pcm[i]=.23*Math.sin(2*Math.PI*f*t)}
    const settings={filter:'Original',transition:'Cut',overlay:{},originalVolume:1,musicVolume:.8,musicSection:{start:.5,end:1.3,loop:false,fadeIn:.12,fadeOut:.12}};
    const clips=[{element:video,duration:video.duration,start:.1,end:1.3},{element:image,duration:15,start:0,end:.8}];
    async function inspect(file){
      const player=document.createElement('video'),u=URL.createObjectURL(file),metadata=new Promise((resolve,reject)=>{player.onloadeddata=resolve;player.onerror=reject;setTimeout(()=>reject(Error('export load timeout')),8000)});
      player.src=u;await metadata;
      const source=ctx.createMediaElementSource(player),analyser=ctx.createAnalyser(),mute=ctx.createGain();analyser.fftSize=4096;analyser.smoothingTimeConstant=0;mute.gain.value=0;
      source.connect(analyser);analyser.connect(mute);mute.connect(ctx.destination);
      const values=new Float32Array(analyser.frequencyBinCount),rows=[];
      const frame=document.createElement('canvas');frame.width=frame.height=1;const frameCtx=frame.getContext('2d');
      try{
        await player.play();
        const started=performance.now();
        while(!player.ended&&performance.now()-started<7000){
          analyser.getFloatFrequencyData(values);
          const bin=f=>{let i=Math.round(f*analyser.fftSize/ctx.sampleRate);return Math.max(-120,...values.slice(Math.max(0,i-1),i+2))};
          frameCtx.drawImage(player,0,0,1,1);const [red,,blue]=frameCtx.getImageData(0,0,1,1).data;
          rows.push({t:player.currentTime,original:bin(403),selected:bin(913),excluded:bin(1501),red,blue});await delay(30);
        }
        return {duration:player.duration,size:file.size,rows};
      }finally{player.pause();source.disconnect();analyser.disconnect();mute.disconnect();player.removeAttribute('src');player.load();URL.revokeObjectURL(u)}
    }
    try{
      const first=await E.renderTimeline({canvas,clips,settings,audioContext:ctx,musicBuffer:audio,sourceFor:()=>original,record:true});
      const noLoop=await inspect(first);
      const abort=new AbortController();setTimeout(()=>abort.abort(),120);
      let cancelled=false;
      try{await E.renderTimeline({canvas,clips:[{element:image,duration:15,start:0,end:15}],settings,audioContext:ctx,musicBuffer:audio,sourceFor:()=>original,record:true,signal:abort.signal})}
      catch(e){cancelled=/stopped/.test(e.message)}
      const loopSettings={...settings,originalVolume:0,musicSection:{...settings.musicSection,loop:true,fadeIn:.45,fadeOut:.45}};
      const second=await E.renderTimeline({canvas,clips:[{element:image,duration:15,start:0,end:2.4}],settings:loopSettings,audioContext:ctx,musicBuffer:audio,sourceFor:()=>original,record:true});
      return {noLoop,repeat:await inspect(second),cancelled};
    }finally{original.disconnect();video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);await ctx.close()}
  });
  const pick=(rows,start,end,key)=>{const a=rows.filter(x=>x.t>=start&&x.t<=end).map(x=>x[key]);assert(a.length>=2,'too few measurements');a.sort((a,b)=>a-b);return a[Math.floor(a.length/2)]};
  const a=audioResults.noLoop.rows,b=audioResults.repeat.rows;
  const measure={
    mixOriginal:pick(a,.25,.55,'original'),mixSelected:pick(a,.25,.55,'selected'),excluded:pick(a,.25,.55,'excluded'),
    tailOriginal:pick(a,.93,1.12,'original'),tailSelected:pick(a,.93,1.12,'selected'),
    photoAudio:pick(a,1.45,1.8,'original'),videoRed:pick(a,.35,.6,'red'),videoBlue:pick(a,.35,.6,'blue'),
    photoRed:pick(a,1.45,1.8,'red'),photoBlue:pick(a,1.45,1.8,'blue'),
    fadeStart:pick(b,.07,.16,'selected'),loopMid:pick(b,1.05,1.45,'selected'),fadeEnd:pick(b,2.22,2.35,'selected'),loopExcluded:pick(b,1.05,1.45,'excluded')
  };
  assert(audioResults.cancelled,'cancel must stop render and permit another export');
  assert(audioResults.noLoop.duration>1.85&&audioResults.noLoop.duration<2.3);
  assert(audioResults.repeat.duration>2.25&&audioResults.repeat.duration<2.7);
  assert(measure.mixOriginal>-50&&measure.mixSelected>-50,'original clip and selected audio should both be encoded');
  assert(measure.excluded<measure.mixSelected-18,'unselected audio must not leak');
  assert(measure.tailOriginal>-50&&measure.tailSelected<measure.mixSelected-18,'no-loop soundtrack must end');
  assert(measure.photoAudio<measure.tailOriginal-18,'source audio must stop at the photo');
  assert(measure.videoRed>measure.videoBlue+30&&measure.photoBlue>measure.photoRed+30,'actual video and photo cut must appear in order');
  assert(measure.loopMid>-50&&measure.loopExcluded<measure.loopMid-18,'only the chosen section must repeat');
  assert(measure.fadeStart<measure.loopMid-4&&measure.fadeEnd<measure.loopMid-4,'encoded fade levels should decrease near both ends');
  console.log('PASS: actual video source + audio mixing, selected section isolation, no loop, looping, fades, rendered video-to-photo cut, cancellation and export retry',measure);
  // UI failure recovery and accessibility/layout at small mobile and landscape sizes.
  await page.evaluate(()=>{window.applyCount=0;window.repbookStudio.attach(document.querySelector('form'),async()=>{window.applyCount++;return true})});
  await page.locator('[data-rep-studio]').click();
  assert(await page.locator('[data-rs="export"]').isDisabled());
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=50;const ctx=c.getContext('2d');ctx.fillStyle='#463066';ctx.fillRect(0,0,40,50);return c.toDataURL().split(',')[1]});
  const photo={name:'photo.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
  await page.locator('[data-rs-media]').setInputFiles([photo,{name:'corrupt.png',mimeType:'image/png',buffer:Buffer.from('invalid')}]);
  await page.waitForFunction(()=>document.querySelectorAll('.rs-clip').length===1&&!document.querySelector('[data-rs-media]').disabled);
  assert.match(await page.locator('.rs-status').innerText(),/cannot be played|could not be opened/);
  await page.locator('[data-rs-rights]').check();
  await page.locator('[data-rs-music]').setInputFiles({name:'corrupt.wav',mimeType:'audio/wav',buffer:Buffer.from('invalid')});
  await page.waitForFunction(()=>!document.querySelector('[data-rs-music]').disabled&&document.querySelector('.rs-status').dataset.error==='true',{},{timeout:15000});
  assert(await page.locator('[data-rs-audio-editor]').isHidden());
  await page.locator('[data-rs-rights]').uncheck();
  assert(await page.locator('[data-rs-music]').isDisabled());
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:430,height:932},{width:844,height:390}]){
    await page.setViewportSize(viewport);
    assert(await page.evaluate(()=>{const d=document.querySelector('#repbook-studio');return d.scrollWidth<=innerWidth+1&&d.getBoundingClientRect().width<=innerWidth+1}));
  }
  await page.locator('[data-rs-text]').fill('Invalid time range');
  await page.locator('[data-rs-from]').fill('5');await page.locator('[data-rs-to]').fill('1');
  await page.locator('[data-rs="export"]').click();assert.match(await page.locator('.rs-status').innerText(),/text end after its start/);
  assert.equal(await page.evaluate(()=>window.applyCount),0);
  await page.locator('[data-rs="close"]').click();
  await page.waitForFunction(()=>!document.querySelector('#repbook-studio'));
  await page.locator('[data-rep-studio]').click();
  assert(await page.locator('[data-rs="export"]').isDisabled());
  await page.evaluate(()=>document.querySelector('form').remove());
  await page.waitForFunction(()=>!document.querySelector('#repbook-studio'));
  assert.equal(await page.evaluate(()=>window.applyCount),0);
  assert.deepEqual(errors,[]);
  console.log('PASS: unsupported/corrupt inputs, permission control, invalid text timing, four mobile layouts, close/reopen and composer removal without posting');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
