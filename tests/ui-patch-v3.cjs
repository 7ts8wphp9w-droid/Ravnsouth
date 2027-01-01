const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=process.argv[2]||path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'ui-patch-v3.js'),'utf8');
const liveConfig=JSON.parse(fs.readFileSync(path.join(root,'ui-patch-v3.json'),'utf8'));
const baseline={...liveConfig,artwork:{},web:{...liveConfig.web,icons:{}},ios:{...liveConfig.ios,icons:{}},android:{...liveConfig.android,icons:{}}};
const defaults={"tagSpacing":"standard","tagFist":"standard","tagGlass":"standard","counterTone":"standard","glassTone":"standard","peopleSpacing":"standard","reelControls":"standard","feedText":"standard","bubbleShell":"standard","bubbleShape":"standard","badgeSize":"standard","cardCorners":"standard","cardRim":"standard","presenceGlow":"standard","feedSpacing":"standard","mediaCorners":"standard","journalShortcut":"standard","icons":{}};
const attrs=s=>({'data-ravn-tag-spacing':s.tagSpacing,'data-ravn-tag-fist':s.tagFist,'data-ravn-tag-glass':s.tagGlass,'data-ravn-counter-tone':s.counterTone,'data-ravn-glass-tone':s.glassTone,'data-ravn-people-spacing':s.peopleSpacing,'data-ravn-reel-controls':s.reelControls,'data-ravn-feed-text':s.feedText,'data-ravn-bubble-shell':s.bubbleShell,'data-ravn-bubble-shape':s.bubbleShape,'data-ravn-badge-size':s.badgeSize,'data-ravn-card-corners':s.cardCorners,'data-ravn-card-rim':s.cardRim,'data-ravn-presence-glow':s.presenceGlow,'data-ravn-feed-spacing':s.feedSpacing,'data-ravn-media-corners':s.mediaCorners,'data-ravn-journal-shortcut':s.journalShortcut});
const patched={"tagSpacing":"compact","tagFist":"large","tagGlass":"soft","counterTone":"muted","glassTone":"soft","peopleSpacing":"compact","reelControls":"compact","feedText":"large","bubbleShell":"flat","bubbleShape":"rounded","badgeSize":"large","cardCorners":"square","cardRim":"soft","presenceGlow":"soft","feedSpacing":"compact","mediaCorners":"square","journalShortcut":"hidden","icons":{}};
const samplePng='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAZklEQVR4nO3UMQEAIAhEUfpnMoshLKAJlANBGW5gvf8mpLchP+9rnAACvIAJXAoACZshmXEIkR1XES/iR0RpQGR8iyCAAAIIKP0JSwCiENt9BHCLOG6jAC9C3bUALBB4zwMIPQIIWDJGpDFH6PVuAAAAAElFTkSuQmCC';
const tick=()=>new Promise(r=>setImmediate(r));
function start(platform,payload,options={}) {
 let now=100000, response=payload, fail=options.fail, hits=0;
 const applied={}, events={}, styles={};
 const doc={documentElement:{setAttribute:(k,v)=>{applied[k]=v},removeAttribute:k=>{delete applied[k]},style:{setProperty:(k,v)=>{styles[k]=v},removeProperty:k=>{delete styles[k]}}},visibilityState:'visible',addEventListener:(name,fn)=>{events[name]=fn}};
 const get=()=>{hits++;if(fail)throw Error('offline');return response;};
 const native=platform!=='web'?{
   isNativePlatform:()=>true,getPlatform:()=>platform,
   nativePromise:(name,method,args)=>{
     assert.equal(name,'CapacitorHttp');assert.equal(method,'get');
     assert.match(args.url,/^https:\/\/ravnsouth\.com\/ui-patch-v3\.json\?t=\d+$/);
     assert.equal(args.disableRedirects,true);
     return Promise.resolve({status:options.status??200,url:options.url??args.url,data:get()});
   }
 }:undefined;
 const ctx={document:doc,window:{Capacitor:native,addEventListener:(name,fn)=>{events[name]=fn}},
  Date:{now:()=>now},URL,AbortSignal,atob,Uint8Array,DataView,setTimeout,clearTimeout,Image:class {set src(value){const png=Buffer.from(value.split(',')[1],'base64');this.naturalWidth=png.readUInt32BE(16);this.naturalHeight=png.readUInt32BE(20);queueMicrotask(()=>options.decodeFails?this.onerror?.():this.onload?.());}},setInterval:fn=>{events.interval=fn},
  fetch:async(url,opts)=>{
    assert.match(url,/^\/ui-patch-v3\.json\?t=\d+$/);assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
    const val=get();return {ok:options.status===undefined||options.status===200,text:async()=>typeof val==='string'?val:JSON.stringify(val)};
  }};
 vm.runInNewContext(source,ctx);
 return {applied,styles,events,doc,hits:()=>hits,change(x,error=false){response=x;fail=error;now+=31000;}};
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
  x.change({...baseline,schema:4});x.events.focus();await tick();
  assert.deepEqual(x.applied,attrs(defaults));
 });
}
test('native redirect or failure cannot apply settings',async()=>{
 for(const options of [{url:'https://evil.example/ui-patch-v3.json'},{status:500},{url:'https://ravnsouth.com/other.json'}]){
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

test('validated static PNG is isolated to its platform and rolls back to original',async()=>{
 const cfg={...baseline,artwork:{'new-tag':samplePng},ios:{...baseline.ios,icons:{tag:'new-tag'}}};
 const i=start('ios',cfg),a=start('android',cfg);await tick();await tick();
 assert.equal(i.applied['data-ravn-icon-tag'],'custom');
 assert.equal(i.styles['--ravn-icon-tag'],'url("data:image/png;base64,'+samplePng+'")');
 assert.equal(a.applied['data-ravn-icon-tag'],undefined);
 i.change(baseline);i.events.focus();await tick();
 assert.equal(i.applied['data-ravn-icon-tag'],undefined);assert.equal(i.styles['--ravn-icon-tag'],undefined);
});
test('reject SVG, unknown slots, missing assets, unknown keys, unsafe IDs and oversized data',async()=>{
 const good={...baseline,artwork:{'new-tag':samplePng},ios:{...baseline.ios,icons:{tag:'new-tag'}}};
 for(const cfg of [
  {...good,artwork:{'new-tag':btoa('<svg onload="bad()"/>')}},
  {...good,ios:{...baseline.ios,icons:{unknown:'new-tag'}}},
  {...good,artwork:{}},
  {...good,ios:{...good.ios,arbitraryCSS:'anything'}},
  {...good,artwork:{'https://bad.example':samplePng},ios:{...baseline.ios,icons:{tag:'https://bad.example'}}},
  {...good,artwork:{'new-tag':'A'.repeat(32772)}}
 ]){const x=start('ios',cfg);await tick();assert.deepEqual(x.applied,attrs(defaults));assert.deepEqual(x.styles,{});}
});
test('decoded image failure leaves the original icon',async()=>{
 const x=start('ios',{...baseline,artwork:{'new-tag':samplePng},ios:{...baseline.ios,icons:{tag:'new-tag'}}},{decodeFails:true});
 await tick();await tick();assert.deepEqual(x.applied,attrs(defaults));assert.deepEqual(x.styles,{});
});

test('live approved raven artwork changes the web feed slot only',async()=>{
 const x=start('web',liveConfig),i=start('ios',liveConfig),a=start('android',liveConfig);await tick();await tick();
 assert.equal(x.applied['data-ravn-icon-feed'],'custom');assert.equal(i.applied['data-ravn-icon-feed'],undefined);assert.equal(a.applied['data-ravn-icon-feed'],undefined);
});
