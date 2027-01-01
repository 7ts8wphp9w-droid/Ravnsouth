const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs');
const E=require('../studio-engine.js');
const clips=[{name:'a',duration:12,start:0,end:12},{name:'b',duration:8,start:1,end:8},{name:'c',duration:6,start:0,end:6}];
test('timeline validates trim ranges, position and duration',()=>{
 assert.deepEqual(E.clipRange(clips[0],20,-2),{start:11.75,end:12});
 assert.equal(E.duration(clips),25);assert.equal(E.locate(clips,12).item.name,'b');
 assert.equal(E.locate(clips,25).item.name,'c');
});
test('autocut preserves order, trims within sources and uses beat-sized early segments',()=>{
 const result=E.autoCut(clips,15,.5);assert.equal(E.duration(result),15);
 assert.deepEqual(result.map(x=>x.name),['a','b','c']);
 for(const c of result)assert(c.start>=0&&c.end<=c.duration&&c.end-c.start>=.25);
 for(const c of result.slice(0,-1))assert(Math.abs((c.end-c.start)/.5-Math.round((c.end-c.start)/.5))<.003);
 assert.equal(E.duration(E.autoCut([{duration:2,start:0,end:2}],25)),2);
});
test('rhythm returns null for silence; detects a regular pulse',()=>{
 const rate=1000,pulse=new Float32Array(rate*12);
 for(let k=0;k<pulse.length;k+=500)for(let i=k;i<Math.min(k+30,pulse.length);i++)pulse[i]=1;
 const r=E.estimateRhythm(pulse,rate);assert(r&&Math.abs(r.bpm-120)<8);assert.equal(E.estimateRhythm(new Float32Array(rate*5),rate),null);
});
test('text settings restrict values and length',()=>{
 const t=E.normaliseText({text:'a'.repeat(250),position:'<img>',colour:'javascript:',size:900,from:-10,to:1000,font:'Other'});
 assert.equal(t.text.length,120);assert.equal(t.position,'bottom');assert.equal(t.colour,'White');assert.equal(t.size,82);assert.equal(t.from,0);assert.equal(t.to,60);
});
test('WebM duration injection into an unknown-size Segment Info',()=>{
 const raw=Uint8Array.from([0x1a,0x45,0xdf,0xa3,0x80, 0x18,0x53,0x80,0x67,0xff, 0x15,0x49,0xa9,0x66,0x80]);
 const out=E.patchWebmDuration(raw,2.5);assert.equal(out.length,raw.length+11);
 assert.deepEqual(Array.from(out.slice(15,18)),[0x44,0x89,0x88]);assert.equal(new DataView(out.buffer).getFloat64(18),2500);
 const invalid=Uint8Array.from([1,2,3]);assert.deepEqual(E.patchWebmDuration(invalid,2),invalid);
});
test('existing post composer, validation and challenge rules are preserved',()=>{
 const s=fs.readFileSync(require('node:path').join(__dirname,'../vault-social.3ef5f6b6.js'),'utf8');
 assert.match(s,/repbookStudio\?\.attach\(form,file=>acceptComposerMedia/);
 assert.match(s,/const file=await validateFile\(source,form.querySelector\('#vs-kind'\).value\)/);
 assert.match(s,/if\(pending\)\{await validateFile\(pending,kind\);uploaded=await community.upload\(pending\)\}/);
 assert.match(s,/arena==='tag'&&!replyTo&&!existing&&tags.length!==1/);
 assert(s.includes("if(arena&&!(pending?.type||existing?.mime||'').startsWith('video/'))"));
});

test('audio trim, loop, and fade respect the selected segment and reel length',()=>{
 const a=E.musicWindow(180,{start:36,end:41,loop:true,fadeIn:.4,fadeOut:2},25);
 assert.deepEqual(a,{start:36,end:41,length:5,loop:true,playing:25,fadeIn:.4,fadeOut:2});
 const b=E.musicWindow(180,{start:36,end:41,loop:false,fadeIn:9,fadeOut:9},25);
 assert.equal(b.playing,5);assert.equal(b.loop,false);assert.equal(b.fadeIn,2.5);assert.equal(b.fadeOut,2.5);
 const c=E.musicWindow(180,{start:36,end:62,loop:true},25);
 assert.equal(c.loop,false);assert.equal(c.playing,25);
});
test('beat grid accounts for nonzero track offset and restarts on each loop',()=>{
 const config={interval:.5,phase:.2,offset:1,sectionLength:1.2,loop:true};
 assert.deepEqual(E.beatGrid(config,4),[.2,.7,1.2,1.4,1.9,2.4,2.6,3.1,3.6,3.8]);
 const noLoop=E.beatGrid({...config,loop:false},4);
 assert.deepEqual(noLoop,[.2,.7,1.2]);
});
test('AutoCut snaps absolute boundaries to offset beats without changing total duration',()=>{
 const config={interval:.5,phase:.2,offset:.05,sectionLength:25,loop:false};
 const result=E.autoCut(clips,15,config);
 assert.equal(E.duration(result),15);assert.equal(E.cutStats(result,config).aligned,2);
 const entries=E.timeline(result);
 assert(Math.abs(entries[1].at%0.5-.15)<.002);
 assert(Math.abs(entries[2].at%0.5-.15)<.002);
});
test('rhythm detects a phase within a later selected audio section and does not use silent intro',()=>{
 const rate=1000,pulse=new Float32Array(rate*20);
 // Non-musical test pulses start at 4.2s on a 2 Hz grid.
 for(let k=4200;k<pulse.length;k+=500)for(let i=k;i<Math.min(k+30,pulse.length);i++)pulse[i]=1;
 assert.equal(E.estimateRhythm(pulse,rate,0,3),null);
 const r=E.estimateRhythm(pulse,rate,5.03,10);assert(r&&Math.abs(r.bpm-120)<8);
 const phaseError=Math.min(Math.abs(r.phase-.2),Math.abs(r.phase+.5-.2),Math.abs(r.phase-.5-.2));
 assert(phaseError<.07,'phase should be anchored to source time, got '+r.phase);
});
test('bounded waveform samples reveal signal and preserve silence',()=>{
 const pcm=new Float32Array(4000);pcm.fill(.6,1000,1500);
 const peaks=E.waveformPeaks(pcm,64);assert.equal(peaks.length,64);
 assert(peaks[0]===0&&Math.max(...peaks)===1&&peaks[20]>.9);
});

test('fractional-hop beat detection stays on tempo across 25 seconds, including half-time aliases',()=>{
 const intervalError=(x,y,period)=>Math.abs(((x-y+period/2)%period+period)%period-period/2);
 for(const bpm of [60,72,90,100,110,123,137,150,175,200,215,220]){
   const rate=16000,pcm=new Float32Array(rate*32),period=60/bpm,phase=.17;
   for(let t=phase;t<32;t+=period){
     const at=Math.floor(t*rate);for(let j=0;j<240&&at+j<pcm.length;j++)pcm[at+j]=1;
   }
   const r=E.estimateRhythm(pcm,rate,1.13,25);
   assert(r&&Math.abs(r.bpm-bpm)<=1,'tempo '+bpm+' detected as '+r?.bpm);
   assert(intervalError(r.phase,phase,period)<.035,'phase offset at '+bpm);
   assert(Math.abs(r.interval-period)*25/period<.025,'25-second drift at '+bpm);
 }
});
test('five thousand seeded AutoCut projects respect source limits, duration, order and minimum trim',()=>{
 let seed=11;const rand=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
 for(let i=0;i<5000;i++){
   const clips=Array.from({length:1+Math.floor(rand()*10)},(_,idx)=>{
     const duration=.25+rand()*35,start=rand()*(duration-.25);return {id:idx,duration,start,end:duration};
   });
   const target=5+rand()*55,config={interval:.25+rand()*.75,phase:rand(),offset:rand()*20,sectionLength:.25+rand()*15,loop:rand()>.5};
   const untouched=JSON.stringify(clips),cut=E.autoCut(clips,target,config);
   const expected=Math.min(Math.max(clips.length*.25,target),60,clips.reduce((n,c)=>n+c.duration-E.clipRange(c).start,0));
   assert.equal(JSON.stringify(clips),untouched);assert.deepEqual(cut.map(c=>c.id),clips.map(c=>c.id));
   assert(Math.abs(E.duration(cut)-expected)<.007);
   assert(E.duration(cut)<=60.001);
   cut.forEach(c=>assert(c.start>=0&&c.end<=c.duration+.001&&c.end-c.start>=.249999));
   const stats=E.cutStats(cut,config);assert(stats.aligned>=0&&stats.aligned<=stats.total);
 }
});
test('short and silent audio, loop off, and maximum duration constraints are safe',()=>{
 assert.equal(E.estimateRhythm(new Float32Array(16000*2),16000),null);
 assert.equal(E.estimateRhythm(new Float32Array(16000*10).fill(.2),16000),null);
 assert.deepEqual(E.autoCut([],25),[]);
 assert.deepEqual(E.beatGrid({interval:NaN},60),[]);
 const section=E.musicWindow(.25,{start:100,end:-1,loop:false,fadeIn:5,fadeOut:5},60);
 assert.deepEqual(section,{start:0,end:.25,length:.25,loop:false,playing:.25,fadeIn:.125,fadeOut:.125});
 assert.equal(E.duration(E.autoCut(Array.from({length:10},()=>({duration:15,start:0,end:15})),100)),60);
});
