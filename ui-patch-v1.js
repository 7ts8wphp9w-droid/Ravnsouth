/* Ravnsouth UI patch schema 1: data only, never executable code. */
(() => {
  'use strict';
  const defaults = Object.freeze({tagSpacing:'standard',tagFist:'standard',tagGlass:'standard'});
  const choices = Object.freeze({
    tagSpacing:Object.freeze(['standard','compact','relaxed']),
    tagFist:Object.freeze(['standard','large']),
    tagGlass:Object.freeze(['standard','soft'])
  });
  const endpoint = 'https://ravnsouth.com/ui-patch-v1.json';
  const maxLength = 4096;
  const exact = (obj, keys) => obj !== null && typeof obj === 'object' &&
    !Array.isArray(obj) && Object.keys(obj).length === keys.length &&
    keys.every(k => Object.prototype.hasOwnProperty.call(obj,k));
  function validate(raw,platform) {
    if (typeof raw === 'string') {
      if (raw.length > maxLength) return null;
      try {raw=JSON.parse(raw);} catch (_) {return null;}
    }
    if (!exact(raw,['schema','web','ios','android']) || raw.schema !== 1) return null;
    for (const p of ['web','ios','android']) {
      if (!exact(raw[p],Object.keys(choices))) return null;
      for (const k of Object.keys(choices)) {
        if (!choices[k].includes(raw[p][k])) return null;
      }
    }
    return Object.hasOwn(raw,platform) && platform !== 'schema' ? raw[platform] : null;
  }
  const root = document.documentElement;
  function apply(settings) {
    // All selectors and style values live in the signed/bundled stylesheet.
    root.setAttribute('data-ravn-tag-spacing',settings.tagSpacing);
    root.setAttribute('data-ravn-tag-fist',settings.tagFist);
    root.setAttribute('data-ravn-tag-glass',settings.tagGlass);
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
          new URL(reply.url).pathname !== '/ui-patch-v1.json') throw new Error('Unexpected patch response');
      return reply.data;
    }
    const response = await fetch('/ui-patch-v1.json?t='+Date.now(),{
      cache:'no-store',credentials:'omit',redirect:'error',
      signal:AbortSignal.timeout(5000),headers:{Accept:'application/json'}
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
      if (settings) apply(settings);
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
