/* Repbook Studio: opt-in, private, local media authoring. No external music catalogue is bundled. */
(() => {
'use strict';
const E=window.repStudioEngine;if(!E)return;
const AudioContextClass=window.AudioContext||window.webkitAudioContext;
const MB=1024*1024,MAX_SOURCE_MB=50,MAX_INPUT_MB=150;
const supported=/^(image\/(jpeg|png|webp)|video\/(mp4|webm|quicktime))$/i;
let studio=null;
const svg='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M9 4v4m6-4v4M4 8h16m-10 3 5 3-5 3z"/></svg>';
const fmt=n=>Number(n).toFixed(1)+'s';
function element(tag,attrs={},text=''){
 const node=document.createElement(tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);if(text)node.textContent=text;return node;
}
function release(clip){
 if(clip.element?.tagName==='VIDEO'){clip.element.pause();clip.element.removeAttribute('src');clip.element.load()}
 URL.revokeObjectURL(clip.url);
}
function openMedia(file){
 if(!supported.test(file.type))return Promise.reject(Error('Use JPG, PNG, WebP, MP4, MOV or WebM.'));
 if(file.size>MAX_SOURCE_MB*MB)return Promise.reject(Error('Each source file must be under 50 MB.'));
 const url=URL.createObjectURL(file),video=file.type.startsWith('video/'),el=document.createElement(video?'video':'img');
 if(video){el.preload='auto';el.playsInline=true;el.muted=true;el.setAttribute('webkit-playsinline','')}
 return new Promise((resolve,reject)=>{
   let timer;
   const finish=err=>{
     clearTimeout(timer);el.onloadeddata=el.onerror=el.onload=null;
     if(err){release({element:el,url});reject(err);return}
     const duration=video?el.duration:15;
     if(!Number.isFinite(duration)||duration<E.MIN_CLIP){release({element:el,url});reject(Error('This clip has no readable duration.'))}
     else resolve({file,url,element:el,duration,start:0,end:Math.min(duration,video?15:3),kind:video?'video':'photo'});
   };
   el.onerror=()=>finish(Error('This file cannot be played on your device.'));
   el[video?'onloadeddata':'onload']=()=>finish();
   timer=setTimeout(()=>finish(Error('This file could not be opened. Try another format.')),12000);el.src=url;
 });
}
function attach(form,onApply){
 if(!form||form.dataset.editId||form.querySelector('[data-rep-studio]'))return;
 const container=form.querySelector('.rep-composer-media'),format=form.querySelector('#vs-kind'),input=form.querySelector('#vs-upload');
 if(!container||!format||!input)return;
 const button=element('button',{type:'button','data-rep-studio':'','class':'rep-studio-launch'},'');
 button.innerHTML=svg+'<span><strong>Repbook Studio</strong><small>Edit photos, clips and sound</small></span><span aria-hidden="true" class="rs-launch-arrow">›</span>';
 container.insertBefore(button,container.querySelector('[data-upload-limits]'));
 const sync=()=>button.hidden=format.value!=='reel';format.addEventListener('change',sync);sync();
 button.addEventListener('click',()=>open({initial:input.files?.[0],onApply,returnFocus:button}));
}
function open({initial=null,onApply,returnFocus}={}){
 if(studio?.isConnected){studio.focus();return}
 const dialog=element('dialog',{class:'rep-studio',id:'repbook-studio', 'aria-labelledby':'rs-title'});
 studio=dialog;
 const filterOptions=Object.keys(E.filters).map(x=>'<option>'+x+'</option>').join('');
 const colourOptions=Object.keys(E.colours).map(x=>'<option>'+x+'</option>').join('');
 dialog.innerHTML=`
 <header class="rs-header"><button type="button" data-rs="close" class="rs-icon" aria-label="Close Studio">×</button><div><span>REPBOOK</span><h2 id="rs-title">Studio</h2></div><button type="button" data-rs="export" class="rs-primary">Use reel</button></header>
 <div class="rs-body">
 <section class="rs-visual" aria-label="Video preview">
   <div class="rs-portrait"><canvas width="720" height="1280" aria-label="Portrait reel preview"></canvas><div class="rs-empty" data-rs-empty>${svg}<strong>Start with a photo or clip</strong><span>Add up to 10, then make it your own.</span></div></div>
   <div class="rs-play"><button type="button" data-rs="preview" class="rs-play-button" aria-label="Play preview">▶</button><input data-rs-scrub aria-label="Scrub timeline" type="range" min="0" max="0" value="0" step=".05"><output data-rs-time>0.0s / 0.0s</output></div>
   <div class="rs-export-progress" hidden><progress max="1" value="0"></progress><button type="button" class="rs-secondary" data-rs="stop">Stop</button></div>
   <p role="status" class="rs-status" aria-live="polite"></p>
 </section>
 <div class="rs-panels">
   <section class="rs-section"><div class="rs-section-head"><h3>Clips</h3><label class="rs-secondary rs-file">+ Add media<input data-rs-media type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"></label></div>
   <div data-rs-clips class="rs-clip-list"></div><div class="rs-timeline" data-rs-cutmap hidden aria-label="Clip timeline"></div><div class="rs-cut-summary"><p class="rs-cut-info" data-rs-cut-info></p><button type="button" data-rs="undo-cut" class="rs-undo-cut" hidden>Undo AutoCut</button></div><div class="rs-autocut"><label>Reel length<select data-rs-target><option>15</option><option selected>25</option><option>30</option><option>60</option></select></label><button type="button" class="rs-secondary rs-autocut-button" data-rs="autocut">AutoCut</button></div></section>
   <section class="rs-section"><h3>Text</h3><label>On-screen text<textarea data-rs-text maxlength="120" rows="2" placeholder="Make it count…"></textarea></label><div class="rs-grid"><label>Font<select data-rs-font><option>Bold</option><option>Classic</option><option>Serif</option></select></label><label>Colour<select data-rs-colour>${colourOptions}</select></label><label>Position<select data-rs-position><option value="bottom">Bottom</option><option value="middle">Centre</option><option value="top">Top</option></select></label><label>Animation<select data-rs-animation><option>None</option><option>Fade</option><option>Pop</option></select></label><label>Start (seconds)<input data-rs-from type="number" value="0" min="0" max="60" step=".25"></label><label>End (seconds)<input data-rs-to type="number" value="60" min="0" max="60" step=".25"></label></div><label>Text size<input data-rs-size type="range" min="28" max="82" value="48"></label></section>
   <section class="rs-section"><h3>Style</h3><div class="rs-grid"><label>Filter<select data-rs-filter>${filterOptions}</select></label><label>Transitions<select data-rs-transition><option>Cut</option><option>Fade</option></select></label></div></section>
   <section class="rs-section"><h3>Sound</h3><label>Original sound<input data-rs-original type="range" min="0" max="1" value="1" step=".05"></label>
   <div class="rs-music"><strong>Add your own audio</strong><p>Use original audio or music you have permission to use on Repbook.</p><label class="rs-rights"><input type="checkbox" data-rs-rights> I have permission to use this audio.</label><label class="rs-secondary rs-file" data-rs-music-label>Choose audio<input data-rs-music type="file" accept="audio/*" disabled></label>
   <div class="rs-audio-editor" data-rs-audio-editor hidden>
     <div class="rs-audio-track"><div><strong data-rs-music-name></strong><span data-rs-audio-length></span></div><button type="button" class="rs-icon rs-remove-track" data-rs="remove-music" aria-label="Remove audio">×</button></div>
     <div class="rs-wave"><canvas data-rs-wave width="600" height="120" role="img" aria-label="Audio waveform and selected section"></canvas><div class="rs-wave-times"><span>0:00</span><span data-rs-track-end></span></div></div>
     <label>Choose audio start<input data-rs-offset type="range" min="0" max="0" step=".05" value="0"></label>
     <div class="rs-grid"><label>Start (s)<input data-rs-music-start type="number" min="0" step=".01" value="0"></label><label>End (s)<input data-rs-music-end type="number" min="0" step=".01" value="0"></label></div>
     <div class="rs-selection-row"><span data-rs-selection></span><button type="button" class="rs-secondary" data-rs="audition">Preview section</button></div>
     <label class="rs-rights"><input type="checkbox" data-rs-loop checked> Repeat selected section to fit reel</label>
     <label>Music volume<input data-rs-music-volume type="range" min="0" max="1" value=".7" step=".05"></label>
     <div class="rs-grid"><label>Fade in (s)<input data-rs-fade-in type="number" min="0" max="3" step=".1" value=".15"></label><label>Fade out (s)<input data-rs-fade-out type="number" min="0" max="3" step=".1" value=".25"></label></div>
     <div class="rs-beat"><div class="rs-section-head"><strong>Beat sync</strong><span data-rs-beat-result></span></div>
     <label>Timing<select data-rs-beat-mode><option value="auto">Auto detect</option><option value="manual">Manual BPM</option><option value="off">Off — even cuts</option></select></label>
     <div class="rs-grid" data-rs-manual hidden><label>Tempo (BPM)<input data-rs-bpm type="number" min="60" max="220" step="1" value="120"></label><label>First beat after start (s)<input data-rs-first-beat type="number" min="0" max="1.25" step=".01" value="0"></label></div>
     <p class="rs-beat-help">AutoCut aligns clip boundaries to the selected audio’s estimated beat grid. Adjust BPM if needed.</p></div>
   </div></div></section>
 </div>
 </div>`;
 document.body.append(dialog);dialog.showModal();
 const q=s=>dialog.querySelector(s),canvas=q('canvas'),status=q('.rs-status'),scrub=q('[data-rs-scrub]'),time=q('[data-rs-time]'),list=q('[data-rs-clips]'),exportBtn=q('[data-rs="export"]'),previewBtn=q('[data-rs="preview"]'),progress=q('progress'),progressRow=q('.rs-export-progress');
 const initialFocus=q('[data-rs="close"]');initialFocus.focus({preventScroll:true});
 let clips=[],music=null,busy=false,closed=false,loading=false,current=0,abort=null,context=null,sources=new WeakMap(),seekVersion=0,musicVersion=0,audition=null,auditionVersion=0,lastCut=null,musicLoading=false;
 const settings=()=>({filter:q('[data-rs-filter]').value,transition:q('[data-rs-transition]').value,originalVolume:Number(q('[data-rs-original]').value),musicVolume:Number(q('[data-rs-music-volume]').value),musicSection:music?{...music.section,loop:q('[data-rs-loop]').checked,fadeIn:E.clamp(q('[data-rs-fade-in]').value,0,3),fadeOut:E.clamp(q('[data-rs-fade-out]').value,0,3)}:undefined,overlay:E.normaliseText({text:q('[data-rs-text]').value,position:q('[data-rs-position]').value,colour:q('[data-rs-colour]').value,font:q('[data-rs-font]').value,size:q('[data-rs-size]').value,animation:q('[data-rs-animation]').value,from:q('[data-rs-from]').value,to:q('[data-rs-to]').value})});
 function tell(text,error=false){status.textContent=text;status.dataset.error=String(error)}
 function getContext(){if(!context){if(!AudioContextClass)throw Error('Audio editing is not supported on this device.');context=new AudioContextClass()}return context}
 function sourceFor(video){if(!sources.has(video))sources.set(video,getContext().createMediaElementSource(video));return sources.get(video)}
 function beatConfig(){
   if(!music||q('[data-rs-beat-mode]').value==='off')return null;
   let r=music.rhythm;
   if(q('[data-rs-beat-mode]').value==='manual'){
     const bpm=E.clamp(q('[data-rs-bpm]').value,60,220),interval=60/bpm;
     const first=E.clamp(q('[data-rs-first-beat]').value,0,interval);
     r={bpm,interval,phase:music.section.start+first};
   }
   return r?{...r,offset:music.section.start,sectionLength:music.section.end-music.section.start,loop:q('[data-rs-loop]').checked}:null;
 }
 function updateCutMap(){
   const map=q('[data-rs-cutmap]'),caption=q('[data-rs-cut-info]'),entries=E.timeline(clips),total=E.duration(clips);map.replaceChildren();map.hidden=!entries.length;
   entries.forEach((c,i)=>{const seg=element('span',{class:'rs-cut-segment','aria-label':'Clip '+(i+1)+' '+fmt(c.length)},fmt(c.length));seg.style.flexGrow=String(c.length);seg.style.flexBasis='0';map.append(seg)});
   if(!entries.length){caption.textContent='';return}
   const beat=beatConfig(),stat=beat?E.cutStats(clips,beat):null;
   caption.textContent=fmt(total)+' total · '+entries.length+(entries.length===1?' clip':' clips')+(stat&&stat.total?' · '+stat.aligned+'/'+stat.total+' cuts on beat':'');
 }
 function updateState(){
   const total=E.duration(clips);current=E.clamp(current,0,total);scrub.max=total;scrub.value=current;time.textContent=fmt(current)+' / '+fmt(total);
   q('[data-rs-empty]').hidden=clips.length>0;
   exportBtn.disabled=busy||loading||musicLoading||!clips.length||total>60.001||!E.exportSupported();
   previewBtn.disabled=busy||loading||musicLoading||!clips.length||total>60.001||!AudioContextClass;
   q('[data-rs="autocut"]').disabled=busy||loading||musicLoading||!clips.length;
   q('[data-rs="undo-cut"]').hidden=!lastCut;q('[data-rs="undo-cut"]').disabled=busy||loading||musicLoading;
   q('[data-rs-media]').disabled=busy||loading||musicLoading||clips.length>=E.MAX_CLIPS;
   q('[data-rs-music]').disabled=busy||loading||musicLoading||!q('[data-rs-rights]').checked;
   if(total>60.001&&!busy)tell('Trim or AutoCut your reel to 60 seconds or less.',true);
 }
 function displayClips(){
   list.replaceChildren();
   clips.forEach((clip,i)=>{
     const row=element('div',{class:'rs-clip'});
     const thumb=element('span',{class:'rs-clip-kind'},clip.kind==='video'?'▶':'▧');
     const details=element('div',{class:'rs-clip-details'});details.append(element('strong',{},'Clip '+(i+1)),element('small',{},clip.file.name));
     const tools=element('div',{class:'rs-clip-tools'});
     for(const [action,icon,label,disabled] of [['up','↑','Move earlier',i===0],['down','↓','Move later',i===clips.length-1],['remove','×','Remove clip',false]]){
       const b=element('button',{type:'button','data-clip-action':action,'data-index':i,'aria-label':label+' '+(i+1)},icon);b.disabled=disabled||busy||loading;tools.append(b);
     }
     const fields=element('div',{class:'rs-trim'});
     for(const [role,label,value] of [['start','Start',clip.start],['end',clip.kind==='photo'?'End / hold':'End',clip.end]]){
       const lab=element('label',{},label+' (s)'),inp=element('input',{type:'number',min:'0',max:String(clip.duration),step:'.25','data-trim':role,'data-index':i,value:String(value)});
       inp.disabled=busy||loading;lab.append(inp);fields.append(lab);
     }
     row.append(thumb,details,tools,fields);list.append(row);
   });
   updateState();updateCutMap();
 }
 async function previewAt(value){
   if(busy||closed)return;
   current=E.clamp(value,0,E.duration(clips));const v=++seekVersion,found=E.locate(clips,current);
   updateState();if(!found){E.draw(canvas,null,0,settings(),0);return}
   try{await E.seek(found.item.element,found.item.start+found.local);if(v===seekVersion&&!busy&&!closed)E.draw(canvas,found.item,found.local,settings(),current)}catch(_){if(v===seekVersion)tell('This frame cannot be previewed.',true)}
 }
 function stopAudition(){
   auditionVersion++;
   if(audition){const active=audition;audition=null;try{active.source.stop()}catch(_){}try{active.source.disconnect();active.gain.disconnect()}catch(_){}}
   q('[data-rs="audition"]').textContent='Preview section';
 }
 function clearTrack(){
   musicVersion++;stopAudition();music=null;
   q('[data-rs-audio-editor]').hidden=true;q('[data-rs-music-name]').textContent='';q('[data-rs-music]').value='';
   q('[data-rs-beat-mode]').value='auto';q('[data-rs-manual]').hidden=true;updateCutMap();
 }
 function analyseSelection(){
   if(!music)return;
   const section=music.section;
   music.rhythm=E.estimateRhythm(music.pcm,music.buffer.sampleRate,section.start,section.end-section.start);
   if(music.rhythm&&q('[data-rs-beat-mode]').value==='auto')q('[data-rs-bpm]').value=music.rhythm.bpm;
 }
 function drawWave(){
   if(!music)return;
   const wave=q('[data-rs-wave]'),ctx=wave.getContext('2d'),w=wave.width,h=wave.height,d=music.buffer.duration;
   const start=music.section.start/d*w,end=music.section.end/d*w;
   ctx.clearRect(0,0,w,h);ctx.fillStyle='#110b19';ctx.fillRect(0,0,w,h);
   ctx.fillStyle='#443063';ctx.fillRect(start,0,Math.max(1,end-start),h);
   const beat=beatConfig();
   if(beat){
     const interval=beat.interval,first=((beat.phase-music.section.start)%interval+interval)%interval;
     // Dense grids are downsampled when viewing an entire long track.
     const stride=Math.max(1,Math.ceil(4*d/(w*interval)));
     ctx.fillStyle='#d8bbff50';
     for(let t=music.section.start+first;t<music.section.end;t+=interval*stride){ctx.fillRect(t/d*w,0,1.4,h)}
   }
   const peaks=music.waveform,step=w/peaks.length;
   for(let i=0;i<peaks.length;i++){
     const x=i*step,y=Math.max(2,peaks[i]*h*.81);
     ctx.fillStyle=x>=start&&x<=end?'#dcc5ff':'#78628e';
     ctx.fillRect(x+.8,(h-y)/2,Math.max(1,step-1.6),y);
   }
   ctx.fillStyle='#e5d1ff';ctx.fillRect(start,0,2,h);ctx.fillRect(Math.max(0,end-2),0,2,h);
 }
 const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s)%60).padStart(2,'0');
 function syncTrack(analyse=false){
   if(!music)return;
   if(analyse)analyseSelection();
   const d=music.buffer.duration,{start,end}=music.section;
   q('[data-rs-offset]').max=Math.max(0,d-E.MIN_CLIP);q('[data-rs-offset]').value=start;
   q('[data-rs-music-start]').max=Math.max(0,d-E.MIN_CLIP);q('[data-rs-music-start]').value=start;
   q('[data-rs-music-end]').min=start+E.MIN_CLIP;q('[data-rs-music-end]').max=Math.min(d,start+60);q('[data-rs-music-end]').value=end;
   q('[data-rs-selection]').textContent=fmt(end-start)+' selected';
   q('[data-rs-track-end]').textContent=clock(d);
   q('[data-rs-audio-length]').textContent=clock(d)+' track · '+fmt(end-start)+' selection';
   const mode=q('[data-rs-beat-mode]').value,beat=beatConfig();q('[data-rs-manual]').hidden=mode!=='manual';
   q('[data-rs-beat-result]').textContent=mode==='off'?'Even cuts':beat?(mode==='manual'?beat.bpm+' BPM':'~'+beat.bpm+' BPM'):'Rhythm not detected';
   drawWave();updateCutMap();
 }
 function changeSection(role,value,analyse){
   if(!music||busy)return;stopAudition();
   let {start,end}=music.section;const duration=music.buffer.duration;
   if(role==='start'){
     const length=end-start;
     start=E.clamp(value,0,duration-E.MIN_CLIP);
     end=Math.min(duration,start+length);
   }else end=E.clamp(value,start+E.MIN_CLIP,Math.min(duration,start+60));
   music.section=E.audioRange(duration,start,end);syncTrack(analyse);
 }
 async function previewSection(){
   if(!music||busy||loading||musicLoading||!q('[data-rs-rights]').checked)return;
   if(audition){stopAudition();return}
   const selected=music,version=musicVersion,request=++auditionVersion;
   try{
     const ctx=getContext();await ctx.resume();
     if(closed||busy||music!==selected||version!==musicVersion||request!==auditionVersion)return;
     const options=settings(),segment=E.musicWindow(selected.buffer.duration,{...options.musicSection,loop:false},selected.section.end-selected.section.start);
     const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=selected.buffer;
     source.connect(gain);gain.connect(ctx.destination);
     const now=ctx.currentTime,end=now+segment.playing,volume=options.musicVolume;
     gain.gain.setValueAtTime(segment.fadeIn?0:volume,now);
     if(segment.fadeIn)gain.gain.linearRampToValueAtTime(volume,now+segment.fadeIn);
     if(segment.fadeOut){gain.gain.setValueAtTime(volume,end-segment.fadeOut);gain.gain.linearRampToValueAtTime(0,end)}
     audition={source,gain};source.onended=()=>{if(audition?.source===source)stopAudition()};
     source.start(now,segment.start,segment.playing);q('[data-rs="audition"]').textContent='Stop audio';
   }catch(err){stopAudition();tell(err.message||'Audio could not be previewed.',true)}
 }
 async function addFiles(files){
   if(busy||loading||musicLoading||closed)return;loading=true;lastCut=null;displayClips();
   const errors=[];
   for(const file of files){
     if(closed)break;if(clips.length>=E.MAX_CLIPS){errors.push('Maximum 10 clips.');break}
     if(clips.reduce((a,c)=>a+c.file.size,0)+file.size>MAX_INPUT_MB*MB){errors.push('Choose less than 150 MB of source media.');break}
     tell('Opening media…');
     try{const clip=await openMedia(file);if(closed)release(clip);else clips.push(clip)}
     catch(err){errors.push(err.message)}
   }
   loading=false;if(closed)return;displayClips();await previewAt(0);tell(errors.length?errors.join(' '):'Media added.',errors.length>0);
 }
 async function setMusic(file){
   if(!file||busy||loading||musicLoading||closed||!q('[data-rs-rights]').checked)return;
   clearTrack();const v=++musicVersion;
   if(!file.type.startsWith('audio/')||file.size>25*MB){tell('Choose an audio file under 25 MB.',true);return}
   musicLoading=true;updateState();tell('Analysing your audio…');
   try{
     // Check duration before decoding large compressed files into memory.
     const url=URL.createObjectURL(file),probe=document.createElement('audio');
     try{
       const duration=await new Promise((resolve,reject)=>{
         const timer=setTimeout(()=>reject(Error('This audio file could not be opened.')),10000);
         probe.preload='metadata';probe.onloadedmetadata=()=>{clearTimeout(timer);resolve(probe.duration)};
         probe.onerror=()=>{clearTimeout(timer);reject(Error('This audio format cannot be played on your device.'))};probe.src=url;
       });
       if(!Number.isFinite(duration)||duration>600||duration<E.MIN_CLIP)throw Error('Choose an audio file between 0.25 seconds and 10 minutes.');
     }finally{probe.onloadedmetadata=probe.onerror=null;probe.removeAttribute('src');probe.load();URL.revokeObjectURL(url)}
     if(closed||v!==musicVersion)return;
     const buffer=await getContext().decodeAudioData(await file.arrayBuffer());
     if(closed||v!==musicVersion)return;
     if(buffer.duration>600||buffer.duration<.25)throw Error('Choose an audio file between 0.25 seconds and 10 minutes.');
     // Choose the strongest channel for onset analysis; the full audio buffer is kept for playback.
     let pcm=buffer.getChannelData(0),energy=-1;
     for(let c=0;c<buffer.numberOfChannels;c++){
       const channel=buffer.getChannelData(c);let sum=0;
       for(let i=0;i<channel.length;i+=Math.max(1,Math.floor(channel.length/4000)))sum+=channel[i]*channel[i];
       if(sum>energy){pcm=channel;energy=sum}
     }
     const length=Math.min(buffer.duration,60,E.duration(clips)||Number(q('[data-rs-target]').value));
     music={buffer,pcm,waveform:E.waveformPeaks(pcm,180),section:E.audioRange(buffer.duration,0,length),rhythm:null};
     q('[data-rs-audio-editor]').hidden=false;q('[data-rs-music-name]').textContent=file.name;
     q('[data-rs-loop]').checked=true;q('[data-rs-beat-mode]').value='auto';
     syncTrack(true);tell('Audio ready. Choose a section, preview it, then use AutoCut.');
   }catch(err){if(v===musicVersion&&!closed)tell(err.message||'Could not open that audio file.',true)}
   finally{if(v===musicVersion){musicLoading=false;updateState()}}
 }
 function setBusy(value){
   busy=value;dialog.classList.toggle('rs-busy',value);progressRow.hidden=!value;
   for(const control of dialog.querySelectorAll('.rs-panels input,.rs-panels select,.rs-panels textarea,.rs-panels button'))control.disabled=value;
   scrub.disabled=value;previewBtn.disabled=value;exportBtn.disabled=value;
   if(!value)displayClips()
 }
 async function run(record){
   if(busy||loading||musicLoading||!clips.length||closed)return;
   if(E.duration(clips)>60.001){tell('Trim or AutoCut to 60 seconds or less.',true);return}
   if(music&&!q('[data-rs-rights]').checked){tell('Confirm you have permission to use the audio.',true);return}
   if(record&&!E.exportSupported()){tell('Export is unavailable on this device. Try a modern browser.',true);return}
   const config=settings();if(config.overlay.text&&config.overlay.to<=config.overlay.from){tell('Set the text end after its start.',true);return}
   stopAudition();seekVersion++;abort=new AbortController();setBusy(true);progress.value=0;tell(record?'Rendering your reel. Keep Studio open.':'Playing preview…');
   try{
     const audio=getContext();await audio.resume();
     const file=await E.renderTimeline({canvas,clips,settings:config,audioContext:audio,musicBuffer:music?.buffer,sourceFor,record,signal:abort.signal,onProgress:(p,t)=>{progress.value=p;current=t;scrub.value=t;time.textContent=fmt(t)+' / '+fmt(E.duration(clips))}});
     if(closed||abort.signal.aborted)return;
     if(record&&file){
       if(typeof onApply!=='function')throw Error('The upload composer is no longer open.');
       tell('Checking finished reel…');
       const accepted=await onApply(file);
       if(accepted!==true){tell('The finished reel was not accepted. Try a shorter export.',true);return}
       tell('Reel ready.');dialog.close();
     }else tell('Preview finished.');
   }catch(err){if(!closed)tell(err.message||'The reel could not be rendered.',true)}
   finally{if(!closed){setBusy(false);abort=null}}
 }
 function closeStudio(){
   if(closed)return;closed=true;abort?.abort();seekVersion++;musicVersion++;
   for(const c of clips)release(c);clips=[];clearTrack();context?.close().catch(()=>{});
   dialog.remove();studio=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
 }
 dialog.addEventListener('close',closeStudio,{once:true});
 dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close()});
 // The parent composer may disappear after navigation or a refresh. Never apply a reel to a different post.
 const parent=returnFocus?.closest('form');
 const observer=new MutationObserver(()=>{if(parent&&!parent.isConnected&&dialog.open)dialog.close()});
 if(parent){observer.observe(document.body,{childList:true,subtree:true});dialog.addEventListener('close',()=>observer.disconnect(),{once:true})}
 dialog.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   switch(b.dataset.rs){
     case 'close':dialog.close();return;
     case 'stop':abort?.abort();return;
     case 'preview':void run(false);return;
     case 'export':void run(true);return;
     case 'remove-music':clearTrack();tell('Audio removed.');return;
     case 'audition':void previewSection();return;
     case 'autocut':{
       const beat=beatConfig();lastCut=clips.map(c=>({...c}));
       clips=E.autoCut(clips,Number(q('[data-rs-target]').value),beat||0);displayClips();void previewAt(0);
       const stat=beat?E.cutStats(clips,beat):null;
       tell('AutoCut: '+fmt(E.duration(clips))+(stat?.total?' · '+stat.aligned+'/'+stat.total+' clip boundaries aligned to the beat.':' · even clip timing.'));
       return;
     }
     case 'undo-cut':if(lastCut){clips=lastCut;lastCut=null;displayClips();void previewAt(0);tell('Previous clip timing restored.')}return;
   }
   if(b.dataset.clipAction&&!busy&&!loading&&!musicLoading){
     lastCut=null;const i=Number(b.dataset.index);
     if(b.dataset.clipAction==='remove'){release(clips[i]);clips.splice(i,1)}
     else {const j=i+(b.dataset.clipAction==='up'?-1:1);if(j>=0&&j<clips.length)[clips[i],clips[j]]=[clips[j],clips[i]]}
     displayClips();void previewAt(0);
   }
 });
 dialog.addEventListener('change',e=>{
   if(e.target.matches('[data-rs-media]')){const files=Array.from(e.target.files||[]);e.target.value='';void addFiles(files)}
   else if(e.target.matches('[data-rs-music]')){const file=e.target.files?.[0];if(file)void setMusic(file)}
   else if(e.target.matches('[data-rs-rights]')){if(!e.target.checked){clearTrack();musicLoading=false}updateState()}
   else if(e.target.matches('[data-rs-music-start],[data-rs-offset]'))changeSection('start',Number(e.target.value),true);
   else if(e.target.matches('[data-rs-music-end]'))changeSection('end',Number(e.target.value),true);
   else if(e.target.matches('[data-rs-beat-mode],[data-rs-bpm],[data-rs-first-beat],[data-rs-loop]')){
     if(music){if(e.target.matches('[data-rs-bpm]'))e.target.value=E.clamp(e.target.value,60,220);if(e.target.matches('[data-rs-first-beat]'))e.target.value=E.clamp(e.target.value,0,60/E.clamp(q('[data-rs-bpm]').value,60,220));syncTrack(false)}
   }
   else if(e.target.matches('[data-rs-fade-in],[data-rs-fade-out]')){e.target.value=E.clamp(e.target.value,0,3);stopAudition()}
   else if(e.target.dataset.trim&&!busy){
     const i=Number(e.target.dataset.index),clip=clips[i];if(!clip)return;lastCut=null;
     const val=Number(e.target.value);
     const range=e.target.dataset.trim==='start'?E.clipRange(clip,Math.min(val,clip.end-E.MIN_CLIP),clip.end):E.clipRange(clip,clip.start,val);
     clips[i]={...clip,...range};displayClips();void previewAt(current);
   }else if(e.target.matches('[data-rs-size],[data-rs-colour],[data-rs-position],[data-rs-font],[data-rs-animation],[data-rs-filter],[data-rs-transition],[data-rs-from],[data-rs-to]'))void previewAt(current);
 });
 dialog.addEventListener('input',e=>{if(e.target===scrub)void previewAt(Number(scrub.value));else if(e.target.matches('[data-rs-text],[data-rs-size]'))void previewAt(current);else if(e.target.matches('[data-rs-offset]'))changeSection('start',Number(e.target.value),false);else if(e.target.matches('[data-rs-music-volume]')&&audition)stopAudition()});
 const pauseHidden=()=>{if(document.hidden)stopAudition()};
 document.addEventListener('visibilitychange',pauseHidden);
 dialog.addEventListener('close',()=>document.removeEventListener('visibilitychange',pauseHidden),{once:true});
 updateState();
 if(!E.exportSupported())tell('Local export is not available in this browser. The normal upload option still works.',true);
 if(initial&&supported.test(initial.type))void addFiles([initial]);
}
window.repbookStudio={attach,open};
})();
