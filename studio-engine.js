/* Repbook Studio: local-only timeline, rhythm estimation and portrait video export. */
(function(root, factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.repStudioEngine=api;
})(typeof window!=='undefined'?window:globalThis, function(){
'use strict';
const MAX_SECONDS=60, MIN_CLIP=.25, MAX_CLIPS=10, MAX_MB=25;
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,Number.isFinite(Number(x))?Number(x):lo));
const round=x=>Math.round(x*1000)/1000;
const filters={Original:'none',Mono:'grayscale(1)',Warm:'sepia(.2) saturate(1.15)',Cool:'hue-rotate(12deg) saturate(.95)',Vivid:'contrast(1.13) saturate(1.4)',Soft:'contrast(.88) brightness(1.08)'};
const colours={White:'#ffffff',Lilac:'#dbc0fa',Yellow:'#ffe47a',Pink:'#ffb9df',Black:'#14101b'};
function clipRange(clip,start=clip.start,end=clip.end){
  const max=Math.max(MIN_CLIP,Number(clip.duration)||MIN_CLIP);
  const a=clamp(start,0,max-MIN_CLIP);
  return {start:round(a),end:round(clamp(end,a+MIN_CLIP,max))};
}
function timeline(clips){
  let at=0;
  return clips.map(clip=>{const range=clipRange(clip),length=round(range.end-range.start),item={...clip,...range,length,at:round(at)};at+=length;return item});
}
const duration=clips=>round(timeline(clips).reduce((n,c)=>n+c.length,0));
function locate(clips,time){
  const entries=timeline(clips);
  if(!entries.length)return null;
  const t=clamp(time,0,duration(clips)),item=entries.find(c=>t<c.at+c.length)||entries.at(-1);
  return {item,local:clamp(t-item.at,0,item.length),time:t};
}
/* A selected audio window is expressed in source-track seconds, not reel seconds. */
function audioRange(duration,start=0,end=duration){
  const max=Math.max(MIN_CLIP,Number(duration)||MIN_CLIP),a=clamp(start,0,max-MIN_CLIP);
  return {start:round(a),end:round(clamp(end,a+MIN_CLIP,max))};
}
function musicWindow(duration,options={},total=MAX_SECONDS){
  const r=audioRange(duration,options.start??0,options.end??duration),length=round(r.end-r.start);
  const loop=options.loop!==false&&length+.001<total,playing=loop?total:Math.min(total,length);
  let fadeIn=clamp(options.fadeIn??0,0,Math.min(3,playing/2)),fadeOut=clamp(options.fadeOut??0,0,Math.min(3,playing/2));
  return {...r,length,loop,playing,fadeIn,fadeOut};
}
/* Generate a grid in reel time from the estimated beat phase in the source audio.
   Each loop starts at the same trim offset, so an imperfect loop never accumulates phase error. */
function beatGrid(config,total){
  const interval=Number(config?.interval);
  if(!Number.isFinite(interval)||interval<.25||interval>1.25||total<=0)return [];
  const phase=((Number(config?.phase)||0)%interval+interval)%interval,offset=Number(config?.offset)||0;
  const section=Number(config?.sectionLength);
  const length=Number.isFinite(section)&&section>=MIN_CLIP?section:total;
  const loop=Boolean(config?.loop);
  const first=((phase-offset)%interval+interval)%interval;
  const stops=[];
  for(let pass=0;pass<(loop?Math.ceil(total/length):1);pass++){
    const base=pass*length,limit=Math.min(length,total-base);
    // Do not cut exactly at a loop boundary unless that boundary is a beat.
    for(let local=first;local<=limit+.0005;local+=interval){
      const t=round(base+local);
      if(t>0&&t<total&&t<=base+limit+.0005&&(!stops.length||t>stops.at(-1)+.001))stops.push(t);
    }
  }
  return stops;
}
/* Pick an absolute beat near each desired boundary, while preserving enough source media
   for all later clips. Falls back to an even cut when no beat is feasible. */
function autoCut(clips,target,sync=0){
  if(!clips.length)return [];
  const available=clips.map(c=>Math.max(0,c.duration-clipRange(c).start));
  const total=Math.min(clamp(target,clips.length*MIN_CLIP,MAX_SECONDS),available.reduce((a,b)=>a+b,0));
  const grid=beatGrid(typeof sync==='number'?{interval:sync,phase:0}:sync,total);
  let at=0;
  return clips.map((c,i)=>{
    const remaining=total-at,tail=available.slice(i+1),tailCap=tail.reduce((a,b)=>a+b,0);
    const low=Math.max(MIN_CLIP,remaining-tailCap),high=Math.min(available[i],remaining-tail.length*MIN_CLIP);
    let length=clamp(remaining/(clips.length-i),low,Math.max(low,high));
    if(i<clips.length-1&&grid.length){
      const feasible=grid.filter(t=>t>=at+low-.0005&&t<=at+high+.0005);
      if(feasible.length){
        const desired=at+length;
        const boundary=feasible.reduce((best,t)=>Math.abs(t-desired)<Math.abs(best-desired)?t:best,feasible[0]);
        length=boundary-at;
      }
    }
    if(i===clips.length-1)length=clamp(remaining,MIN_CLIP,available[i]);
    const start=clipRange(c).start,range=clipRange(c,start,start+length);
    at=round(at+range.end-range.start);
    return {...c,...range};
  });
}
function cutStats(clips,config){
  const entries=timeline(clips),grid=beatGrid(config,duration(clips)),cuts=entries.slice(1).map(c=>c.at);
  return {aligned:cuts.filter(t=>grid.some(beat=>Math.abs(t-beat)<.035)).length,total:cuts.length};
}
/* Lightweight onset autocorrelation, including absolute first-beat phase. Analyse only
   the selected section, up to 60s, rather than assuming the start of a song is representative. */
function estimateRhythm(pcm,sampleRate,offset=0,length=60){
  if(!pcm||!sampleRate)return null;
  const begin=Math.floor(clamp(offset,0,pcm.length/sampleRate)*sampleRate);
  const hop=Math.max(16,Math.floor(sampleRate*.02)),available=Math.min(pcm.length-begin,Math.max(0,Math.floor(length*sampleRate)));
  if(available<sampleRate*3)return null;
  const n=Math.min(Math.floor(available/hop),3000),flux=[];
  let prev=0,mean=0;
  for(let k=0;k<n;k++){
    let e=0;const off=begin+k*hop;for(let i=0;i<hop;i+=4)e+=pcm[off+i]*pcm[off+i];
    e=Math.sqrt(e/Math.ceil(hop/4));
    // Ignore the artificial jump at the selection boundary: it may be mid-beat.
    const f=k===0?0:Math.max(0,e-prev);prev=e;flux.push(f);mean+=f;
  }
  mean/=n;if(mean<.00001)return null;
  const a=flux.map(x=>Math.max(0,x-mean*.5));
  if(a.reduce((s,x)=>s+x*x,0)<.00001)return null;
  const sec=hop/sampleRate,lo=Math.ceil(60/220/sec),hi=Math.floor(60/60/sec),scores=[];
  for(let lag=lo;lag<=hi;lag++){
    let cross=0,left=0,right=0;
    for(let i=lag;i<n;i++){cross+=a[i]*a[i-lag];left+=a[i]**2;right+=a[i-lag]**2}
    scores.push({lag,score:cross/Math.sqrt(left*right||1)});
  }
  // Evaluate a small number of strong autocorrelation peaks at fractional-hop
  // precision. Integer-hop estimates otherwise drift noticeably over long reels.
  const peaks=[];
  const maxFlux=a.reduce((m,v)=>Math.max(m,v),0),threshold=Math.max(maxFlux*.18,mean*1.2);
  for(let i=1;i<n-1;i++)if(a[i]>=threshold&&a[i]>=a[i-1]&&a[i]>a[i+1])peaks.push({at:i+.5,weight:a[i]});
  if(peaks.length<3)return null;
  const candidates=scores.filter((p,i)=>p.score>=.18&&p.score>=(scores[i-1]?.score??0)&&p.score>=(scores[i+1]?.score??0))
    .sort((x,y)=>y.score-x.score).slice(0,6);
  if(!candidates.length)return null;
  function phaseFit(lag){
    let sx=0,sy=0,weight=0;
    for(const p of peaks){const angle=2*Math.PI*p.at/lag;sx+=Math.cos(angle)*p.weight;sy+=Math.sin(angle)*p.weight;weight+=p.weight}
    return {lag,coherence:weight?Math.hypot(sx,sy)/weight:0,phase:((Math.atan2(sy,sx)/(2*Math.PI)+1)%1)*lag};
  }
  let best=null;
  for(const candidate of candidates){
    let fit=null;
    const minLag=Math.max(60/220/sec,candidate.lag-1),maxLag=Math.min(60/60/sec,candidate.lag+1);
    for(let lag=minLag;lag<=maxLag+.00001;lag+=.02){const result=phaseFit(lag);if(!fit||result.coherence>fit.coherence)fit=result}
    if(!fit)continue;
    const centre=fit.lag;
    for(let lag=Math.max(minLag,centre-.025);lag<=Math.min(maxLag,centre+.025)+.00001;lag+=.002){const result=phaseFit(lag);if(result.coherence>fit.coherence)fit=result}
    // Penalise half-time aliases: alternate pulses do not share a coherent
    // phase at twice their true period. A little autocorrelation still helps
    // avoid interpreting unrelated, irregular transients as a beat.
    const quality=.45*candidate.score+.55*fit.coherence;
    if(!best||quality>best.quality+.01||(Math.abs(quality-best.quality)<=.01&&fit.lag<best.lag))best={...fit,quality,score:candidate.score};
  }
  if(!best||best.coherence<.25||best.quality<.35)return null;
  const interval=best.lag*sec,phase=(((begin/sampleRate+best.phase*sec)%interval)+interval)%interval;
  return {interval,bpm:Math.round(60/interval),phase,confidence:best.score,phaseConfidence:best.coherence};
}
/* Downsample privately for a lightweight visual waveform without copying raw audio. */
function waveformPeaks(pcm,bars=160){
  const n=Math.round(clamp(bars,16,512));if(!pcm?.length)return [];
  const out=[];
  for(let k=0;k<n;k++){
    const start=Math.floor(k*pcm.length/n),end=Math.max(start+1,Math.floor((k+1)*pcm.length/n));
    // Bound the work even for long, high-sample-rate recordings.
    const stride=Math.max(1,Math.floor((end-start)/600));let peak=0;
    for(let i=start;i<Math.min(end,pcm.length);i+=stride)peak=Math.max(peak,Math.abs(pcm[i]||0));
    out.push(clamp(peak,0,1));
  }
  const mx=Math.max(.05,...out);return out.map(v=>v/mx);
}
function normaliseText(value={}){
  return {text:String(value.text||'').slice(0,120),position:['top','middle','bottom'].includes(value.position)?value.position:'bottom',
    colour:Object.hasOwn(colours,value.colour)?value.colour:'White',font:['Classic','Serif','Bold'].includes(value.font)?value.font:'Bold',
    size:clamp(value.size??48,28,82),animation:['None','Fade','Pop'].includes(value.animation)?value.animation:'None',
    from:clamp(value.from??0,0,MAX_SECONDS),to:clamp(value.to??MAX_SECONDS,0,MAX_SECONDS)};
}
function cover(ctx,source,w,h){
  const sw=source.videoWidth||source.naturalWidth,sh=source.videoHeight||source.naturalHeight;if(!sw||!sh)return;
  const factor=Math.max(w/sw,h/sh),dw=sw*factor,dh=sh*factor;
  ctx.drawImage(source,(w-dw)/2,(h-dh)/2,dw,dh);
}
function lines(ctx,text,maxWidth){
  const out=[];for(const paragraph of text.split(/\n/)){
    let line='';
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      if(ctx.measureText((line?line+' ':'')+word).width<=maxWidth)line+=(line?' ':'')+word;
      else {
        if(line){out.push(line);line=''}
        for(const char of word){if(line&&ctx.measureText(line+char).width>maxWidth){out.push(line);line=''}line+=char}
      }
    }
    if(line)out.push(line);
  }
  return out.slice(0,6);
}
function draw(canvas,item,local,settings,absolute){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  ctx.save();ctx.fillStyle='#110c18';ctx.fillRect(0,0,w,h);
  ctx.filter=Object.hasOwn(filters,settings.filter)?filters[settings.filter]:'none';
  if(item?.element)try{cover(ctx,item.element,w,h)}catch(_){}
  ctx.filter='none';
  if(settings.transition==='Fade'&&item){
    const edge=Math.min(.2,item.length/3),a=Math.max(0,1-Math.min(local,item.length-local)/edge);
    ctx.fillStyle='rgba(13,8,20,'+Math.min(1,a)+')';ctx.fillRect(0,0,w,h);
  }
  const t=normaliseText(settings.overlay);
  if(t.text&&absolute>=t.from&&absolute<=t.to){
    const px=t.size*w/720,weight=t.font==='Bold'?'800':'600',font=t.font==='Serif'?'Georgia, serif':'Arial, sans-serif';
    let alpha=1,scale=1;
    if(t.animation==='Fade')alpha=clamp(Math.min(absolute-t.from,t.to-absolute)/.3,0,1);
    if(t.animation==='Pop')scale=.86+.14*clamp((absolute-t.from)/.24,0,1);
    ctx.font=weight+' '+px+'px '+font;ctx.textAlign='center';ctx.textBaseline='middle';
    const rows=lines(ctx,t.text,w*.84),height=rows.length*px*1.22,y=t.position==='top'?h*.19:t.position==='middle'?h*.5:h*.76;
    ctx.translate(w/2,y);ctx.scale(scale,scale);ctx.globalAlpha=alpha;
    ctx.fillStyle=colours[t.colour];ctx.strokeStyle=t.colour==='Black'?'rgba(255,255,255,.85)':'rgba(0,0,0,.8)';ctx.lineWidth=Math.max(2,px*.075);ctx.lineJoin='round';
    rows.forEach((line,i)=>{const yy=-height/2+px*.61+i*px*1.22;ctx.strokeText(line,0,yy);ctx.fillText(line,0,yy)});
  }
  ctx.restore();
}
/* Add a duration element to MediaRecorder WebM when Info has no duration.
   Only edit streaming segments with unknown size and no seek table; otherwise keep bytes untouched.
   This avoids invalidating segment offsets. */
function patchWebmDuration(input,seconds){
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
  function vint(pos,keep=false){
    const first=bytes[pos];if(!first)return null;
    let len=1,mask=128;while(!(first&mask)){len++;mask>>=1;if(len>8)return null}
    if(pos+len>bytes.length)return null;
    let value=BigInt(keep?first:first&(mask-1));for(let i=1;i<len;i++)value=(value<<8n)|BigInt(bytes[pos+i]);
    const unknown=!keep&&value===(1n<<BigInt(7*len))-1n;
    return {len,value:Number(value),unknown};
  }
  function element(pos){const id=vint(pos,true);if(!id)return null;const size=vint(pos+id.len);if(!size)return null;const start=pos+id.len+size.len;return {pos,id:id.value,idLen:id.len,size,start,end:size.unknown?bytes.length:start+size.value}}
  function sizeBytes(n,min){for(let len=min;len<=8;len++){if(BigInt(n)<(1n<<BigInt(7*len))-1n){let v=BigInt(n)|(1n<<BigInt(7*len)),arr=new Uint8Array(len);for(let i=len-1;i>=0;i--){arr[i]=Number(v&255n);v>>=8n}return arr}}throw Error('Invalid WebM size')}
  let seg;for(let pos=0;pos<bytes.length;){const e=element(pos);if(!e||e.end>bytes.length||e.end<=pos)return bytes;if(e.id===0x18538067){seg=e;break}pos=e.end}
  if(!seg||!seg.size.unknown)return bytes;
  let info,nullOffset=false;for(let pos=seg.start;pos<bytes.length;){const e=element(pos);if(!e||e.end>bytes.length||e.end<=pos)break;if(e.id===0x114d9b74||e.id===0x1c53bb6b)nullOffset=true;if(e.id===0x1549a966)info=e;if(e.id===0x1f43b675)break;pos=e.end}
  if(!info||nullOffset)return bytes;
  let scale=1000000,existing=null;
  for(let pos=info.start;pos<info.end;){const e=element(pos);if(!e||e.end>info.end||e.end<=pos)return bytes;if(e.id===0x4489)existing=e;if(e.id===0x2ad7b1){scale=0;for(let i=e.start;i<e.end;i++)scale=scale*256+bytes[i]}pos=e.end}
  if(!scale||!Number.isFinite(seconds)||seconds<=0)return bytes;
  const value=seconds*1e9/scale;
  if(existing){const len=existing.end-existing.start;if(len!==4&&len!==8)return bytes;const out=bytes.slice(),d=new DataView(out.buffer,out.byteOffset,out.byteLength);if(len===4)d.setFloat32(existing.start,value);else d.setFloat64(existing.start,value);return out}
  const extra=new Uint8Array(11);extra.set([0x44,0x89,0x88]);new DataView(extra.buffer).setFloat64(3,value);
  const size=sizeBytes(info.size.value+11,info.size.len),out=new Uint8Array(bytes.length+11+size.length-info.size.len);
  let off=0;for(const part of [bytes.subarray(0,info.pos+info.idLen),size,bytes.subarray(info.start,info.end),extra,bytes.subarray(info.end)]){out.set(part,off);off+=part.length}return out;
}
function supportedMime(){
  if(typeof MediaRecorder==='undefined'||!MediaRecorder.isTypeSupported)return '';
  return ['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(x=>MediaRecorder.isTypeSupported(x))||'';
}
function exportSupported(){return Boolean(typeof HTMLCanvasElement!=='undefined'&&HTMLCanvasElement.prototype.captureStream&&supportedMime()&&(window.AudioContext||window.webkitAudioContext))}
function seek(element,time){
  if(!element||element.tagName!=='VIDEO')return Promise.resolve();
  const next=clamp(time,0,Math.max(0,element.duration-.015));
  if(Math.abs(element.currentTime-next)<.015&&element.readyState>=2)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    let timer;const finish=err=>{clearTimeout(timer);element.removeEventListener('seeked',done);element.removeEventListener('error',fail);err?reject(err):resolve()};
    const done=()=>finish(),fail=()=>finish(Error('A video could not be opened.'));
    element.addEventListener('seeked',done,{once:true});element.addEventListener('error',fail,{once:true});timer=setTimeout(()=>finish(Error('A video could not be positioned.')),7000);
    try{element.currentTime=next}catch(e){finish(e)}
  });
}
// Stop immediately when preview/export is cancelled or the document is hidden.
 // A background tab can suspend requestAnimationFrame indefinitely.
function waitFrame(signal){
  return new Promise((resolve,reject)=>{
    let frame;const cancelled=()=>finish(Error('Editing was stopped. Keep Studio in the foreground during preview or export.'));
    const visibility=()=>{if(document.hidden)cancelled()};
    function finish(err){
      cancelAnimationFrame(frame);signal?.removeEventListener('abort',cancelled);document.removeEventListener('visibilitychange',visibility);
      err?reject(err):resolve();
    }
    if(signal?.aborted||document.hidden){cancelled();return}
    signal?.addEventListener('abort',cancelled,{once:true});document.addEventListener('visibilitychange',visibility);
    frame=requestAnimationFrame(()=>finish());
  });
}
/* Audio routes from user-selected files only. Export runs locally, and is handed to normal composer validation. */
async function renderTimeline({canvas,clips,settings,audioContext,musicBuffer,sourceFor,record=false,signal,onProgress=()=>{}}){
  const entries=timeline(clips),total=duration(clips);
  if(!entries.length||total<=0||total>MAX_SECONDS+.001)throw Error('Choose between 0.25 and 60 seconds of media.');
  if(record&&!exportSupported())throw Error('Video export is not supported on this device. Try a modern browser.');
  const aborted=()=>{if(signal?.aborted||document.hidden)throw Error('Editing was stopped. Keep Studio in the foreground during preview or export.')};
  const destination=record?audioContext.createMediaStreamDestination():audioContext.destination;
  // Keep combined source and soundtrack levels from overloading the output.
  const mix=audioContext.createDynamicsCompressor();mix.threshold.value=-5;mix.knee.value=10;mix.ratio.value=6;mix.attack.value=.003;mix.release.value=.12;mix.connect(destination);
  const nodes=[],chunks=[];let music,recorder,stream,stopPromise,started=false,recordStart=0,seconds=0;
  try{
    await audioContext.resume();aborted();
    for(const item of entries){
      if(item.element?.tagName==='VIDEO'){
        await seek(item.element,item.start);aborted();
        const source=sourceFor(item.element),gain=audioContext.createGain();gain.gain.value=clamp(settings.originalVolume,0,1);
        source.connect(gain);gain.connect(mix);nodes.push({source,gain});
      }
    }
    let musicGain,window;
    if(musicBuffer){
      const gain=audioContext.createGain();musicGain=gain;
      window=musicWindow(musicBuffer.duration,settings.musicSection,total);
      music=audioContext.createBufferSource();music.buffer=musicBuffer;music.loop=window.loop;
      if(window.loop){music.loopStart=window.start;music.loopEnd=window.end}
      music.connect(gain);gain.connect(mix);nodes.push({source:music,gain});
    }
    draw(canvas,entries[0],0,settings,0);
    if(record){
      stream=canvas.captureStream(30);
      destination.stream.getAudioTracks().forEach(track=>stream.addTrack(track));
      recorder=new MediaRecorder(stream,{mimeType:supportedMime(),videoBitsPerSecond:2300000,audioBitsPerSecond:128000});
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
      stopPromise=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(Error('Video encoding failed. Try a shorter reel.'))});stopPromise.catch(()=>{});
      recorder.start(250);started=true;recordStart=performance.now();
    }
    // One master clock for audio and clip boundaries; avoid accumulating play/seek latency at each cut.
    const master=audioContext.currentTime;
    if(music&&window){
      const volume=clamp(settings.musicVolume,0,1),g=musicGain.gain,end=master+window.playing;
      g.setValueAtTime(window.fadeIn?0:volume,master);
      if(window.fadeIn)g.linearRampToValueAtTime(volume,master+window.fadeIn);
      if(window.fadeOut){g.setValueAtTime(volume,end-window.fadeOut);g.linearRampToValueAtTime(0,end)}
      music.start(master,window.start);music.stop(end);
    }
    for(const item of entries){
      aborted();
      const video=item.element?.tagName==='VIDEO'?item.element:null;
      if(video){video.muted=false;await video.play();if(audioContext.currentTime-master-item.at>Math.min(.45,item.length/2))throw Error('This device is struggling to keep the clips in sync. Try shorter clips.')}
      while(true){
        aborted();const now=audioContext.currentTime-master,local=clamp(now-item.at,0,item.length);
        draw(canvas,item,local,settings,item.at+local);onProgress(clamp((item.at+local)/total,0,1),item.at+local);
        if(local>=item.length)break;
        await waitFrame(signal);
      }
      video?.pause();
    }
    if(recorder&&recorder.state!=='inactive'){seconds=(performance.now()-recordStart)/1000;recorder.stop();await stopPromise;started=false}
    onProgress(1,total);
    if(!record)return null;
    if(!chunks.length)throw Error('No video was recorded.');
    const type=recorder.mimeType.includes('mp4')?'video/mp4':'video/webm';
    let blob=new Blob(chunks,{type});
    if(type==='video/webm'){const bytes=patchWebmDuration(await blob.arrayBuffer(),seconds);blob=new Blob([bytes],{type})}
    if(blob.size>MAX_MB*1024*1024)throw Error('The finished video is too large. Shorten it and try again.');
    return new File([blob],'repbook-studio-'+Date.now()+'.'+(type==='video/mp4'?'mp4':'webm'),{type});
  }finally{
    entries.forEach(item=>{if(item.element?.tagName==='VIDEO'){item.element.pause();item.element.muted=true}});
    try{music?.stop()}catch(_){}
    if(started&&recorder?.state!=='inactive'){try{recorder.stop();await stopPromise}catch(_){}}
    for(const {source,gain} of nodes){try{source.disconnect(gain);gain.disconnect()}catch(_){}}
    try{mix.disconnect()}catch(_){}
    if(stream)stream.getTracks().forEach(t=>t.stop());if(record)destination.stream?.getTracks().forEach(t=>t.stop());
  }
}
return {MAX_SECONDS,MIN_CLIP,MAX_CLIPS,MAX_MB,filters,colours,clamp,clipRange,timeline,duration,locate,audioRange,musicWindow,beatGrid,cutStats,autoCut,estimateRhythm,waveformPeaks,normaliseText,draw,patchWebmDuration,exportSupported,supportedMime,seek,renderTimeline};
});
