const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.env.RAVN_WEB_ROOT||'./';
const source=fs.readFileSync(root+'vault-social.3ef5f6b6.js','utf8');
const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);assert(i>=0&&j>i);return source.slice(i,j)};
const functions=cut('const member=id=>','let verifiedMonth=')+cut('const cleanTags=','function mentionedIds')+cut('function bindMentions(dialog)','function tagLinks')+cut('function tagPicker(item','function media(x)')+cut('function tagPortraitFallback','function tagCard')+cut('async function loadTile(el)','const seenFeedPosts=');
const stub=`
const s={name:'Owner'},profilePath=null,people=[{id:'alice',name:'Alice Member',avatar:'alice.jpg',level:7},{id:'bob',name:'Bob Example',level:3},{id:'charlie',name:'Charlie Example',avatar:'bad.jpg',level:5},{id:'dana',name:'Dana Example',avatar:'broken.jpg',level:null},...Array.from({length:8},(_,i)=>({id:'member'+i,name:i===7?'A Very Long Member Display Name With Several Words':'Extra '+i,level:i===7?1234:i+1}))];
const mediaUrls=new Map();
const esc=x=>String(x).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const community={signed:async key=>{if(key==='bad.jpg')throw Error('unavailable');if(key==='broken.jpg')return 'data:image/png;base64,bad';return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}};
window.draw=(single=false,tags=[])=>{
 document.querySelector('#vs-dialog')?.remove();
 const dialog=document.createElement('dialog');dialog.id='vs-dialog';dialog.className='vs-dialog rep-editor rep-tagging';dialog.setAttribute('aria-label','Tag people');
 dialog.innerHTML='<form id="vs-create"><textarea id="vs-text"></textarea><div class="rep-mention-suggestions"></div><section id="rep-tag-screen"><header class="rep-editor-head"><h2>Tag people</h2><button type="button" class="rep-glass rep-tag-done">Done</button></header>'+tagPicker({tags},single)+'</section></form>';
 document.body.append(dialog);
 bindMentions(dialog);dialog.showModal();
 dialog.querySelectorAll('[data-media]').forEach(loadTile);
};
`;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const index=fs.readFileSync(root+'index.html','utf8');
  const styleChunks=[...index.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"?]+)(?:\?[^"]*)?"[^>]*>|<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m=>m[1]?fs.readFileSync(root+m[1].replace(/^\.\//,''),'utf8'):m[2]);
  for(const viewport of [{width:320,height:568},{width:390,height:700},{width:393,height:690},{width:430,height:760},{width:844,height:390},{width:1200,height:800}]){
   const {width,height}=viewport;
   const page=await browser.newPage({viewport,isMobile:width<900,hasTouch:width<900,deviceScaleFactor:width<900?3:1});
   await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="arena-active repbook-social"><main class="page"></main></body></html>');
   for(const chunk of styleChunks)await page.addStyleTag({content:chunk});
   await page.addScriptTag({content:'(()=>{'+functions+stub+'})()'});
   await page.evaluate(()=>window.draw(false,['bob']));
   const rows=page.locator('label[data-member-option]');
   assert.equal(await rows.count(),12);
   assert.equal(await rows.locator('.rep-tag-picker-profile').count(),12);
   assert.equal(await rows.locator('.rep-tag-picker-level').count(),12);
   assert.equal(await rows.locator('.rep-tag-picker-name').count(),12);
   assert.equal(await rows.nth(0).locator('.rep-tag-picker-name').innerText(),'Alice Member');
   assert.equal(await rows.nth(1).locator('.rep-tag-picker-name').innerText(),'Bob Example');
   assert.equal(await rows.nth(11).locator('.rep-tag-picker-level').innerText(),'LVL 1234');
   assert.equal(await rows.nth(0).locator('.rep-tag-picker-level').innerText(),'LVL 7');
   assert.equal(await rows.nth(1).locator('.rep-tag-picker-level').innerText(),'LVL 3');
   assert.equal(await rows.nth(2).locator('.rep-tag-picker-level').innerText(),'LVL 5');
   assert.equal(await rows.nth(3).locator('.rep-tag-picker-level').innerText(),'LVL —');
   assert.equal(await rows.nth(0).locator('input').getAttribute('aria-describedby'),'rep-tag-level-alice');
   assert.equal(await rows.locator('a').count(),0);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   assert.equal(await rows.nth(0).locator('img').count(),1);
   await page.waitForFunction(()=>{const img=document.querySelector('[data-member-option="alice"] img');return img?.complete&&img.naturalWidth>0});
   assert.equal(await rows.nth(1).locator('.vs-avatar').innerText(),'B');
   await rows.nth(2).locator('span.vs-avatar').waitFor();
   assert.equal(await rows.nth(2).locator('.vs-avatar').innerText(),'C');
   await rows.nth(3).locator('span.vs-avatar').waitFor();
   assert.equal(await rows.nth(3).locator('.vs-avatar').innerText(),'D');
   async function verifyLayout(){
    const geometry=await page.evaluate(()=>{
     const dialog=document.querySelector('#vs-dialog'),dr=dialog.getBoundingClientRect(),vw=window.visualViewport?.width||innerWidth;
     const elements=[dialog,dialog.querySelector('form'),dialog.querySelector('#rep-tag-screen'),dialog.querySelector('fieldset')];
     const overflow=elements.map(el=>({tag:el.tagName,scroll:el.scrollWidth,client:el.clientWidth})).filter(el=>el.scroll>el.client+1);
     dialog.scrollLeft=1000;
     const horizontallyScrolled=dialog.scrollLeft;
     dialog.scrollLeft=0;
     const rows=[...dialog.querySelectorAll('label[data-member-option]:not([hidden])')].map(row=>{
      const input=row.querySelector('input'),r=row.getBoundingClientRect(),b=row.querySelector('.rep-tag-picker-profile').getBoundingClientRect(),c=input.getBoundingClientRect(),l=row.querySelector('.rep-tag-picker-level').getBoundingClientRect(),n=row.querySelector('.rep-tag-picker-name').getBoundingClientRect(),style=getComputedStyle(input);
      return {rowWidth:r.width,rowHeight:r.height,rowLeft:r.left,rowRight:r.right,rowBottom:r.bottom,controlWidth:c.width,controlHeight:c.height,controlLeft:c.left,controlRight:c.right,avatarWidth:b.width,avatarHeight:b.height,avatarLeft:b.left,avatarRight:b.right,pillRadius:getComputedStyle(row).borderRadius,levelLeft:l.left,levelRight:l.right,nameLeft:n.left,nameRight:n.right,nameHeight:n.height,lightGlow:style.boxShadow,appearance:style.appearance,background:style.backgroundColor,backgroundImage:style.backgroundImage,before:getComputedStyle(input,'::before').content,after:getComputedStyle(input,'::after').content,selected:input.checked};
     });
     const search=dialog.querySelector('[data-mention-search]').getBoundingClientRect();
     return {overflow,horizontallyScrolled,dialogLeft:dr.left,dialogRight:dr.right,dialogBottom:dr.bottom,vw,searchLeft:search.left,searchRight:search.right,rows,scrollHeight:dialog.scrollHeight,clientHeight:dialog.clientHeight};
    });
    assert.deepEqual(geometry.overflow,[],JSON.stringify(geometry));
    assert.equal(geometry.horizontallyScrolled,0);
    assert(geometry.dialogLeft>=-1&&geometry.dialogRight<=geometry.vw+1);
    assert(geometry.searchLeft>=geometry.dialogLeft&&geometry.searchRight<=geometry.dialogRight);
    for(const r of geometry.rows){
     assert.equal(r.controlWidth,17);assert.equal(r.controlHeight,17);
     assert.equal(r.avatarWidth,36);assert.equal(r.avatarHeight,36);assert.equal(r.pillRadius,'999px');
     assert(r.rowHeight>=44&&r.rowHeight<=45,JSON.stringify(r));
     assert(r.controlLeft>=r.rowLeft&&r.controlRight<r.avatarLeft&&r.avatarRight<r.nameLeft&&r.nameRight<r.levelLeft&&r.levelRight<=r.rowRight,JSON.stringify(r));
     assert(r.nameHeight>0&&r.nameHeight<=34,JSON.stringify(r));
     assert(r.rowRight<=geometry.dialogRight&&r.levelRight<=geometry.vw,JSON.stringify(r));
     assert(r.rowRight-r.levelRight<=14);
     assert.equal(r.appearance,'none');assert.equal(r.backgroundImage,'none');
     assert.equal(r.before,'none');assert.equal(r.after,'none');
     assert.equal(r.background,r.selected?'rgb(183, 69, 255)':'rgb(8, 7, 11)');
     if(r.selected)assert.match(r.lightGlow,/rgb\(183, 69, 255\)/);
    }
    if(width===390&&height===700){assert(geometry.rows.at(-1).rowBottom<=geometry.dialogBottom,JSON.stringify(geometry))}
    assert.equal(await rows.nth(0).locator('.rep-tag-picker-name').innerText(),'Alice Member');
   }
   await verifyLayout();
   await rows.nth(0).locator('.rep-tag-picker-profile').click();
   assert.equal(await page.getByRole('checkbox',{name:'Tag Alice Member'}).isChecked(),true);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   await rows.nth(0).locator('.rep-tag-picker-profile').click();
   assert.equal(await page.getByRole('checkbox',{name:'Tag Alice Member'}).isChecked(),false);
   const search=page.locator('[data-mention-search]');
   await search.fill('alice member');
   assert.equal(await rows.filter({visible:true}).count(),1);
   assert.equal(await rows.nth(0).isVisible(),true);
   await search.fill('@bob');
   assert.equal(await rows.nth(1).isVisible(),true);
   assert.equal(await rows.nth(0).isVisible(),false);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   await search.fill('not a member');
   assert.equal(await rows.filter({visible:true}).count(),0);
   assert.equal(await page.locator('[data-no-mentions]').isVisible(),true);
   await search.fill('');
   assert.equal(await rows.filter({visible:true}).count(),12);
   assert.equal(await page.locator('[data-no-mentions]').isVisible(),false);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   assert.equal(await page.getByRole('button',{name:'Done'}).isVisible(),true);
   await page.evaluate(()=>{document.querySelector('dialog').close();window.draw(true,['bob'])});
   assert.equal(await page.locator('[data-tag-single]').count(),1);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   await verifyLayout();
   // A second tap on the selected pill, photo, name, or light clears it.
   await rows.nth(1).locator('.rep-tag-picker-profile').click();
   assert.equal(await rows.locator('input:checked').count(),0);
   await rows.nth(0).locator('.rep-tag-picker-name').click();
   assert.equal(await page.getByRole('checkbox',{name:'Tag Alice Member'}).isChecked(),true);
   await rows.nth(0).locator('.rep-tag-picker-name').click();
   assert.equal(await rows.locator('input:checked').count(),0);
   await rows.nth(1).locator('input').click();
   await rows.nth(0).locator('input').click();
   assert.equal(await page.getByRole('checkbox',{name:'Tag Alice Member'}).isChecked(),true);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),false);
   assert.equal(await rows.locator('input:checked').count(),1);
   await verifyLayout();
   await rows.nth(0).locator('input').click();
   assert.equal(await rows.locator('input:checked').count(),0);
   await rows.nth(1).locator('input').focus();
   await page.keyboard.press('Space');
   assert.equal(await rows.locator('input:checked').count(),1);
   await page.keyboard.press('Space');
   assert.equal(await rows.locator('input:checked').count(),0);
   await search.fill('@bob');
   await rows.nth(1).locator('input').click();
   await search.fill('alice member');
   await rows.nth(0).locator('.rep-tag-picker-profile').click();
   assert.equal(await rows.locator('input:checked').count(),1);
   await search.fill('');
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),false);
   await verifyLayout();
   console.log('PASS Tag People names, level, unchanged solid LED, select/deselect and single-opponent exclusivity',width,height);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
