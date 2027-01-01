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
