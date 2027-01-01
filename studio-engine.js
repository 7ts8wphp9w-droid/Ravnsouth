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
/* Distribute a target duration across sources, snapping interior cut lengths to an estimated beat interval when possible. */
function autoCut(clips,target,beatInterval=0){
  if(!clips.length)return [];
  const available=clips.map(c=>Math.max(0,c.duration-clipRange(c).start));
  let remaining=Math.min(clamp(target,clips.length*MIN_CLIP,MAX_SECONDS),available.reduce((a,b)=>a+b,0));
  return clips.map((c,i)=>{
    const tail=available.slice(i+1),tailCap=tail.reduce((a,b)=>a+b,0);
    const low=Math.max(MIN_CLIP,remaining-tailCap),high=Math.min(available[i],remaining-tail.length*MIN_CLIP);
    let length=clamp(remaining/(clips.length-i),low,Math.max(low,high));
    if(i<clips.length-1&&Number.isFinite(beatInterval)&&beatInterval>=.25&&beatInterval<=1.25){
      const first=Math.ceil(low/beatInterval),last=Math.floor(high/beatInterval);
      if(first<=last)length=clamp(Math.round(length/beatInterval),first,last)*beatInterval;
    }
    if(i===clips.length-1)length=clamp(remaining,MIN_CLIP,available[i]);
    const start=clipRange(c).start,range=clipRange(c,start,start+length);
    remaining-=range.end-range.start;
    return {...c,...range};
  });
}
/* Lightweight local onset/autocorrelation heuristic; no remote analysis or claimed exact beat matching. */
function estimateRhythm(pcm,sampleRate){
  if(!pcm||!sampleRate||pcm.length<sampleRate*3)return null;
  const hop=Math.max(16,Math.floor(sampleRate*.02)),n=Math.min(Math.floor(pcm.length/hop),3000),flux=[];
  let prev=0,mean=0;
  for(let k=0;k<n;k++){
    let e=0;const off=k*hop;for(let i=0;i<hop;i+=4)e+=pcm[off+i]*pcm[off+i];
    e=Math.sqrt(e/Math.ceil(hop/4));const f=Math.max(0,e-prev);prev=e;flux.push(f);mean+=f;
  }
  mean/=n;if(mean<.00001)return null;
  const a=flux.map(x=>Math.max(0,x-mean*.5));
  let energy=a.reduce((s,x)=>s+x*x,0);if(energy<.00001)return null;
  const sec=hop/sampleRate,lo=Math.ceil(60/185/sec),hi=Math.floor(60/65/sec);let best={lag:0,score:0};
  for(let lag=lo;lag<=hi;lag++){
    let cross=0,left=0,right=0;
    for(let i=lag;i<n;i++){cross+=a[i]*a[i-lag];left+=a[i]**2;right+=a[i-lag]**2}
    const score=cross/Math.sqrt(left*right||1);
    // Prefer the shorter periodic interval on exact multiples.
    if(score>best.score+.015)best={lag,score};
  }
  if(best.score<.18||!best.lag)return null;
  return {interval:best.lag*sec,bpm:Math.round(60/(best.lag*sec)),confidence:best.score};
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
const waitFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
/* Audio routes from user-selected files only. Export runs locally, and is handed to normal composer validation. */
async function renderTimeline({canvas,clips,settings,audioContext,musicBuffer,sourceFor,record=false,signal,onProgress=()=>{}}){
  const entries=timeline(clips),total=duration(clips);
  if(!entries.length||total<=0||total>MAX_SECONDS+.001)throw Error('Choose between 0.25 and 60 seconds of media.');
  if(record&&!exportSupported())throw Error('Video export is not supported on this device. Try a modern browser.');
  const aborted=()=>{if(signal?.aborted||document.hidden)throw Error('Editing was stopped. Keep Studio in the foreground during preview or export.')};
  const destination=record?audioContext.createMediaStreamDestination():audioContext.destination;
  const nodes=[],chunks=[];let music,recorder,stream,stopPromise,started=false,recordStart=0,seconds=0;
  try{
    await audioContext.resume();aborted();
    for(const item of entries){
      if(item.element?.tagName==='VIDEO'){
        await seek(item.element,item.start);aborted();
        const source=sourceFor(item.element),gain=audioContext.createGain();gain.gain.value=clamp(settings.originalVolume,0,1);
        source.connect(gain);gain.connect(destination);nodes.push({source,gain});
      }
    }
    if(musicBuffer){
      const gain=audioContext.createGain();gain.gain.value=clamp(settings.musicVolume,0,1);
      music=audioContext.createBufferSource();music.buffer=musicBuffer;music.loop=musicBuffer.duration<total;music.connect(gain);gain.connect(destination);nodes.push({source:music,gain});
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
    music?.start();
    for(const item of entries){
      aborted();
      const video=item.element?.tagName==='VIDEO'?item.element:null;
      if(video){video.muted=false;await video.play()}
      const begin=performance.now();
      while(true){
        aborted();const local=Math.min(item.length,(performance.now()-begin)/1000);
        draw(canvas,item,local,settings,item.at+local);onProgress(clamp((item.at+local)/total,0,1),item.at+local);
        if(local>=item.length)break;
        await waitFrame();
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
    if(stream)stream.getTracks().forEach(t=>t.stop());if(record)destination.stream?.getTracks().forEach(t=>t.stop());
  }
}
return {MAX_SECONDS,MIN_CLIP,MAX_CLIPS,MAX_MB,filters,colours,clamp,clipRange,timeline,duration,locate,autoCut,estimateRhythm,normaliseText,draw,patchWebmDuration,exportSupported,supportedMime,seek,renderTimeline};
});
