const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=process.argv[2]||path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'ui-patch-v2.js'),'utf8');
const baseline=JSON.parse(fs.readFileSync(path.join(root,'ui-patch-v2.json'),'utf8'));
const defaults={"tagSpacing":"standard","tagFist":"standard","tagGlass":"standard","counterTone":"standard","glassTone":"standard","peopleSpacing":"standard","reelControls":"standard","feedText":"standard"};
const attrs=s=>({'data-ravn-tag-spacing':s.tagSpacing,'data-ravn-tag-fist':s.tagFist,'data-ravn-tag-glass':s.tagGlass,'data-ravn-counter-tone':s.counterTone,'data-ravn-glass-tone':s.glassTone,'data-ravn-people-spacing':s.peopleSpacing,'data-ravn-reel-controls':s.reelControls,'data-ravn-feed-text':s.feedText});
const patched={"tagSpacing":"compact","tagFist":"large","tagGlass":"soft","counterTone":"muted","glassTone":"brighter","peopleSpacing":"relaxed","reelControls":"compact","feedText":"large"};
const tick=()=>new Promise(r=>setImmediate(r));
function start(platform,payload,options={}) {
 let now=100000, response=payload, fail=options.fail, hits=0;
 const applied={}, events={};
 const doc={documentElement:{setAttribute:(k,v)=>{applied[k]=v}},visibilityState:'visible',addEventListener:(name,fn)=>{events[name]=fn}};
 const get=()=>{hits++;if(fail)throw Error('offline');return response;};
 const native=platform!=='web'?{
   isNativePlatform:()=>true,getPlatform:()=>platform,
   nativePromise:(name,method,args)=>{
     assert.equal(name,'CapacitorHttp');assert.equal(method,'get');
     assert.match(args.url,/^https:\/\/ravnsouth\.com\/ui-patch-v2\.json\?t=\d+$/);
     assert.equal(args.disableRedirects,true);
     return Promise.resolve({status:options.status??200,url:options.url??args.url,data:get()});
   }
 }:undefined;
 const ctx={document:doc,window:{Capacitor:native,addEventListener:(name,fn)=>{events[name]=fn}},
  Date:{now:()=>now},URL,AbortSignal,setInterval:fn=>{events.interval=fn},
  fetch:async(url,opts)=>{
    assert.match(url,/^\/ui-patch-v2\.json\?t=\d+$/);assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
    const val=get();return {ok:options.status===undefined||options.status===200,text:async()=>typeof val==='string'?val:JSON.stringify(val)};
  }};
 vm.runInNewContext(source,ctx);
 return {applied,events,doc,hits:()=>hits,change(x,error=false){response=x;fail=error;now+=31000;}};
}
for (const platform of ['web','ios','android']) {
 test(platform+' applies only its own supported settings, then rolls back',async()=>{
  const p=start(platform,{...baseline,[platform]:patched});
  assert.deepEqual(p.applied,attrs(defaults)); await tick();
  assert.deepEqual(p.applied,attrs(patched));
  p.change(baseline);p.events.focus();await tick();
  assert.deepEqual(p.applied,attrs(defaults));
 });
 test(platform+' keeps defaults offline and rejects unsupported settings',async()=>{
  const x=start(platform,{...baseline,[platform]:{...patched,tagSpacing:'url(https://example.com)'}});
  await tick();assert.deepEqual(x.applied,attrs(defaults));
  x.change({...baseline,[platform]:patched},true);x.events.interval();await tick();
  assert.deepEqual(x.applied,attrs(defaults));
  x.change({...baseline,[platform]:{...patched,extra:'anything'}});x.events.pageshow();await tick();
  assert.deepEqual(x.applied,attrs(defaults));
  x.change({...baseline,schema:3});x.events.focus();await tick();
  assert.deepEqual(x.applied,attrs(defaults));
 });
}
test('native redirect or failure cannot apply settings',async()=>{
 for(const options of [{url:'https://evil.example/ui-patch-v2.json'},{status:500},{url:'https://ravnsouth.com/other.json'}]){
  const x=start('ios',{...baseline,ios:patched},options);await tick();assert.deepEqual(x.applied,attrs(defaults));
 }
});
test('foreground polling is throttled and preserves last good state in session',async()=>{
 const x=start('web',{...baseline,web:patched});await tick();assert.equal(x.hits(),1);
 x.events.focus();await tick();assert.equal(x.hits(),1);
 x.change(baseline,true);x.events.interval();await tick();assert.deepEqual(x.applied,attrs(patched));
 x.change(baseline);x.doc.visibilityState='hidden';x.events.interval();await tick();assert.equal(x.hits(),2);
 x.doc.visibilityState='visible';x.events.visibilitychange();await tick();assert.deepEqual(x.applied,attrs(defaults));
});
