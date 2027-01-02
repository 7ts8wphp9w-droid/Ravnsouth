import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const {chromium}=createRequire(import.meta.url)('playwright');
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const event='33333333-3333-4333-8333-333333333333',target='44444444-4444-4444-8444-444444444444',follow='55555555-5555-4555-8555-555555555555';
const db=new Map([[A,[]],[B,[{id:follow,category:'follow',section:'people',created_at:'2027-01-01T00:00:00Z',read_at:null}]]]);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
async function session(member){
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('https://ravnsouth.test/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/'){
   return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><nav><span data-ravn-count="wings" hidden>0</span><span data-ravn-count="people" hidden>0</span></nav></body></html>'});
  }
  if(url.pathname==='/send'&&member===A){
   db.get(B).unshift({id:event,category:'wings',section:'wings',target_id:target,created_at:new Date().toISOString(),read_at:null});
   return route.fulfill({json:{ok:true}});
  }
  if(url.pathname==='/rpc'){
   const {name,args}=route.request().postDataJSON();
   if(name==='ravn_member_section_activity'){
    const items=db.get(member),counts={};for(const x of items)if(!x.read_at)counts[x.section]=(counts[x.section]||0)+1;
    return route.fulfill({json:{data:{items,counts,unread:Object.values(counts).reduce((a,b)=>a+b,0)}}});
   }
   if(name==='ravn_member_bell_read'){
    for(const x of db.get(member))if(args.p_ids.includes(x.id))x.read_at=new Date().toISOString();
    return route.fulfill({json:{data:args.p_ids.length}});
   }
  }
  return route.fulfill({status:404});
 });
 await page.goto('https://ravnsouth.test/#/repbook');
 await page.addStyleTag({content:read('styles.css')});
 await page.evaluate(member=>{
  window.ravnMemberReadyAccount=member;
  window.community={identity:()=>member,client:{auth:{getSession:async()=>({data:{session:{user:{id:member}}}})},rpc:async(name,args)=>fetch('/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})}).then(r=>r.json())}};
  window.ravnDeviceNotificationsEnabled=()=>false;
  window.repbookSounds={bell(){},unlock(){}};
  window.opened=[];
  window.loadCommunity=async()=>true;
  window.ravnOpenActivityNotification=async(user,row)=>{opened.push([user,row.serverId,row.targetId]);return true};
  window.toast=()=>{};
 },member);
 await page.addScriptTag({content:read('section-activity.js')});
 await page.addScriptTag({content:read('web-activity-notifications.js')});
 await page.evaluate(()=>ravnBell.refresh());
 return {page,errors};
}
try{
 const a=await session(A),b=await session(B);
 assert.equal(await b.page.locator('[data-ravn-count="people"]').textContent(),'1');
 assert.equal(await b.page.locator('.ravn-foreground-alert').count(),0);
 await a.page.evaluate(()=>fetch('/send',{method:'POST'}).then(r=>r.json()));
 const incoming=b.page.getByRole('button',{name:/New activity in Wings/});
 await incoming.waitFor({timeout:16000});
 assert.equal(await b.page.locator('[data-ravn-count="wings"]').textContent(),'1');
 assert.equal(await a.page.locator('.ravn-foreground-alert').count(),0);
 const bounds=await incoming.boundingBox();
 assert(bounds&&bounds.x>=0&&bounds.x+bounds.width<=391&&bounds.y>=0&&bounds.y+bounds.height<=845);
 await incoming.click();
 await b.page.waitForFunction(()=>document.querySelector('[data-ravn-count="wings"]').hidden);
 assert.deepEqual(await b.page.evaluate(()=>opened),[[B,event,target]]);
 assert.equal(await b.page.locator('[data-ravn-count="people"]').textContent(),'1');
 assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
 console.log('PASS: two isolated real browser contexts with synthetic backend, automatic website-to-website polling, mobile alert visibility, exact route tap and unread isolation.');
}finally{await browser.close()}
