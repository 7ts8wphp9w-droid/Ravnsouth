/* Ravnsouth UI patch schema 3: data only, never executable code. */
(() => {
  'use strict';
  const defaults = Object.freeze({"tagSpacing":"standard","tagFist":"standard","tagGlass":"standard","counterTone":"standard","glassTone":"standard","peopleSpacing":"standard","reelControls":"standard","feedText":"standard","bubbleShell":"standard","bubbleShape":"standard","badgeSize":"standard","cardCorners":"standard","cardRim":"standard","presenceGlow":"standard","feedSpacing":"standard","mediaCorners":"standard","journalShortcut":"standard","icons":{}});
  const choices = Object.freeze({
    tagSpacing:Object.freeze(["standard","compact","relaxed"]),
    tagFist:Object.freeze(["standard","large"]),
    tagGlass:Object.freeze(["standard","soft"]),
    counterTone:Object.freeze(["standard","muted","brighter"]),
    glassTone:Object.freeze(["standard","soft","brighter"]),
    peopleSpacing:Object.freeze(["standard","compact","relaxed"]),
    reelControls:Object.freeze(["standard","compact"]),
    feedText:Object.freeze(["standard","large"]),
    bubbleShell:Object.freeze(["standard","flat","plain"]),
    bubbleShape:Object.freeze(["standard","rounded"]),
    badgeSize:Object.freeze(["standard","large"]),
    cardCorners:Object.freeze(["standard","square","soft"]),
    cardRim:Object.freeze(["standard","soft","strong"]),
    presenceGlow:Object.freeze(["standard","soft"]),
    feedSpacing:Object.freeze(["standard","compact","relaxed"]),
    mediaCorners:Object.freeze(["standard","square","soft"]),
    journalShortcut:Object.freeze(["standard","hidden"])
  });
  const iconSlots = Object.freeze(["tag","feed","reels","arena","journal","people","profile","home","logout","back","notification","rep","rep-active","comment","share","views","mute","unmute","wings","coach"]);
  const endpoint = 'https://ravnsouth.com/ui-patch-v3.json';
  const maxLength = 400000;
  const exact = (obj, keys) => obj !== null && typeof obj === 'object' &&
    !Array.isArray(obj) && Object.keys(obj).length === keys.length &&
    keys.every(k => Object.prototype.hasOwnProperty.call(obj,k));
  const plain = x => x!==null && typeof x==='object' && !Array.isArray(x);
  const artId = x => typeof x==='string' && /^[a-z][a-z0-9-]{0,39}$/.test(x) && !['constructor','prototype'].includes(x);
  const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
  function pngInfo(payload) {
    // Only small static PNGs are allowed. No SVG, HTML, URLs or scripts.
    if (typeof payload!=='string' || payload.length>32768 || payload.length%4!==0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
    try {
      const bytes=Uint8Array.from(atob(payload), c=>c.charCodeAt(0));
      if(bytes.length<45 || ![137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return null;
      const view=new DataView(bytes.buffer);
      if(view.getUint32(8)!==13 || view.getUint32(12)!==0x49484452)return null;
      const w=view.getUint32(16),h=view.getUint32(20);
      if(w!==h || w<32 || w>256)return null;
      let offset=8, sawData=false, sawEnd=false;
      while(offset+12<=bytes.length){
        const size=view.getUint32(offset),type=view.getUint32(offset+4);
        if(size>bytes.length-offset-12 || type===0x6163544c || type===0x6663544c || type===0x66644154)return null; // no APNG
        if(type===0x49444154)sawData=true;
        offset+=size+12;
        if(type===0x49454e44){sawEnd=size===0 && offset===bytes.length;break;}
      }
      return sawData&&sawEnd?{w,h}:null;
    }catch(_){return null;}
  }
  function validate(raw,platform) {
    if (typeof raw === 'string') {
      if (raw.length > maxLength) return null;
      try {raw=JSON.parse(raw);} catch (_) {return null;}
    }
    if (!exact(raw,['schema','web','ios','android','artwork']) || raw.schema !== 3 || !plain(raw.artwork)) return null;
    let total=0;const assets=Object.keys(raw.artwork);
    if(assets.length>20)return null;
    for(const id of assets){
      if(!artId(id)||!pngInfo(raw.artwork[id]))return null;
      total+=raw.artwork[id].length;if(total>320000)return null;
    }
    const used=new Set();
    for (const p of ['web','ios','android']) {
      if (!exact(raw[p],[...Object.keys(choices),'icons']) || !plain(raw[p].icons)) return null;
      for (const k of Object.keys(choices)) if (!choices[k].includes(raw[p][k])) return null;
      for(const [slot,id] of Object.entries(raw[p].icons)){
        if(!iconSlots.includes(slot)||!artId(id)||!own(raw.artwork,id))return null;
        used.add(id);
      }
    }
    if(assets.some(id=>!used.has(id)))return null;
    return own(raw,platform) && ['web','ios','android'].includes(platform) ? {settings:raw[platform],artwork:raw.artwork} : null;
  }
  const root = document.documentElement;
  function apply(settings) {
    root.setAttribute('data-ravn-tag-spacing',settings.tagSpacing);
    root.setAttribute('data-ravn-tag-fist',settings.tagFist);
    root.setAttribute('data-ravn-tag-glass',settings.tagGlass);
    root.setAttribute('data-ravn-counter-tone',settings.counterTone);
    root.setAttribute('data-ravn-glass-tone',settings.glassTone);
    root.setAttribute('data-ravn-people-spacing',settings.peopleSpacing);
    root.setAttribute('data-ravn-reel-controls',settings.reelControls);
    root.setAttribute('data-ravn-feed-text',settings.feedText);
    root.setAttribute('data-ravn-bubble-shell',settings.bubbleShell);
    root.setAttribute('data-ravn-bubble-shape',settings.bubbleShape);
    root.setAttribute('data-ravn-badge-size',settings.badgeSize);
    root.setAttribute('data-ravn-card-corners',settings.cardCorners);
    root.setAttribute('data-ravn-card-rim',settings.cardRim);
    root.setAttribute('data-ravn-presence-glow',settings.presenceGlow);
    root.setAttribute('data-ravn-feed-spacing',settings.feedSpacing);
    root.setAttribute('data-ravn-media-corners',settings.mediaCorners);
    root.setAttribute('data-ravn-journal-shortcut',settings.journalShortcut);
  }
  // Preload and decode each validated PNG before replacing its exact visual slot.
  // Never replace the button element or its event handler, accessible label or count.
  const activeArt=new Map();
  function clearIcon(slot) {
    root.removeAttribute('data-ravn-icon-'+slot);
    root.style.removeProperty('--ravn-icon-'+slot);
    activeArt.delete(slot);
  }
  function decodePng(payload) {
    const info=pngInfo(payload);
    if (!info) return Promise.resolve(false);
    return new Promise(resolve=>{
      const image=new Image();let done=false;
      const finish=ok=>{if(done)return;done=true;clearTimeout(timer);image.onload=null;image.onerror=null;resolve(ok);};
      const timer=setTimeout(()=>finish(false),4000);
      image.onload=()=>finish(image.naturalWidth===info.w&&image.naturalHeight===info.h);
      image.onerror=()=>finish(false);
      image.src='data:image/png;base64,'+payload;
    });
  }
  async function applyIcons(settings,artwork) {
    const jobs=[];
    for(const slot of iconSlots) {
      const id=settings.icons[slot];
      if(!id){if(activeArt.has(slot))clearIcon(slot);continue;}
      const payload=artwork[id];
      if(activeArt.get(slot)===payload)continue;
      jobs.push((async()=>{
        if(await decodePng(payload)){
          root.style.setProperty('--ravn-icon-'+slot,'url("data:image/png;base64,'+payload+'")');
          root.setAttribute('data-ravn-icon-'+slot,'custom');
          activeArt.set(slot,payload);
        }else clearIcon(slot); // broken image: restore the signed original
      })());
    }
    await Promise.all(jobs);
  }
  apply(defaults);
  let platform = 'web';
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.()) {
    const name = cap.getPlatform?.();
    if (name !== 'ios' && name !== 'android') return;
    platform = name;
  }
  let inFlight = false;
  let lastCheck = -Infinity;
  async function read() {
    if (platform !== 'web') {
      if (typeof cap.nativePromise !== 'function') throw new Error('Native HTTP unavailable');
      const url = endpoint + '?t=' + Date.now();
      const reply = await cap.nativePromise('CapacitorHttp','get',{
        url,headers:{Accept:'application/json','Cache-Control':'no-cache'},
        connectTimeout:4000,readTimeout:4000,disableRedirects:true,responseType:'text'
      });
      if (reply?.status !== 200 || !reply.url || new URL(reply.url).origin !== 'https://ravnsouth.com' ||
          new URL(reply.url).pathname !== '/ui-patch-v3.json') throw new Error('Unexpected patch response');
      return reply.data;
    }
    const response = await fetch('/ui-patch-v3.json?t='+Date.now(),{
      cache:'no-store',credentials:'omit',redirect:'error',
      signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(5000):undefined,headers:{Accept:'application/json'}
    });
    if (!response.ok) throw new Error('Patch unavailable');
    return response.text();
  }
  async function refresh() {
    if (inFlight || document.visibilityState === 'hidden' || Date.now()-lastCheck < 30000) return;
    inFlight = true;
    lastCheck = Date.now();
    try {
      const data = await read();
      const settings = validate(data,platform);
      if (settings) {apply(settings.settings);await applyIcons(settings.settings,settings.artwork);}
    } catch (_) {
      // Offline or rejected data: preserve current known-good visual settings.
      // Each new launch starts with the approved bundled defaults.
    } finally {inFlight=false;}
  }
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh();});
  window.addEventListener('pageshow',()=>void refresh());
  window.addEventListener('focus',()=>void refresh());
  setInterval(()=>void refresh(),5*60*1000);
  void refresh();
})();
