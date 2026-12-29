const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.env.RAVN_WEB_ROOT||'./';
const source=fs.readFileSync(root+'vault-social.3ef5f6b6.js','utf8');
const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+1);assert(i>=0&&j>i);return source.slice(i,j)};
const functions=cut('const member=id=>','let verifiedMonth=')+cut('const cleanTags=','function mentionedIds')+cut('function bindMentions(dialog)','function tagLinks')+cut('function tagPicker(item','function media(x)')+cut('function tagPortraitFallback','function tagCard')+cut('async function loadTile(el)','const seenFeedPosts=');
const stub=`
const s={name:'Owner'},profilePath=null,people=[{id:'alice',name:'Alice Member',avatar:'alice.jpg'},{id:'bob',name:'Bob Example'},{id:'charlie',name:'Charlie Example',avatar:'bad.jpg'},{id:'dana',name:'Dana Example',avatar:'broken.jpg'}];
const mediaUrls=new Map();
const esc=x=>String(x).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const community={signed:async key=>{if(key==='bad.jpg')throw Error('unavailable');if(key==='broken.jpg')return 'data:image/png;base64,bad';return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'}};
window.draw=(single=false,tags=[])=>{
 const main=document.querySelector('main');
 main.innerHTML='<dialog class="vs-dialog rep-editor rep-tagging" aria-label="Tag people"><form id="vs-create"><textarea id="vs-text"></textarea><div class="rep-mention-suggestions"></div><section id="rep-tag-screen"><header class="rep-editor-head"><h2>Tag people</h2><button type="button" class="rep-glass rep-tag-done">Done</button></header>'+tagPicker({tags},single)+'</section></form></dialog>';
 const dialog=main.querySelector('dialog');
 bindMentions(dialog);dialog.showModal();
 dialog.querySelectorAll('[data-media]').forEach(loadTile);
};
`;
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  for(const width of [320,390,430,844,1200]){
   await page.setViewportSize({width,height:844});
   await page.setContent('<!doctype html><body class="arena-active repbook-social"><main class="page"></main></body>');
   for(const path of ['styles.css','vault-social.css','repbook.1809c2f0.css'])await page.addStyleTag({content:fs.readFileSync(root+path,'utf8')});
   await page.addScriptTag({content:'(()=>{'+functions+stub+'})()'});
   await page.evaluate(()=>window.draw(false,['bob']));
   const rows=page.locator('label[data-member-option]');
   assert.equal(await rows.count(),4);
   assert.equal(await rows.locator('.rep-tag-picker-profile').count(),4);
   assert.equal(await rows.locator('a').count(),0);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   assert.equal(await rows.nth(0).locator('img').count(),1);
   await page.waitForFunction(()=>{const img=document.querySelector('[data-member-option="alice"] img');return img?.complete&&img.naturalWidth>0});
   assert.equal(await rows.nth(1).locator('.vs-avatar').innerText(),'B');
   await rows.nth(2).locator('span.vs-avatar').waitFor();
   assert.equal(await rows.nth(2).locator('.vs-avatar').innerText(),'C');
   await rows.nth(3).locator('span.vs-avatar').waitFor();
   assert.equal(await rows.nth(3).locator('.vs-avatar').innerText(),'D');
   for(const row of await rows.all()){
    const control=await row.locator('input').boundingBox(),bubble=await row.locator('.rep-tag-picker-profile').boundingBox(),rect=await row.boundingBox();
    assert.equal(bubble.width,48);assert.equal(bubble.height,48);
    assert(control.x<bubble.x&&bubble.x+bubble.width<=rect.x+rect.width+1);
    assert(Math.abs(bubble.x+bubble.width-rect.x-rect.width)<=2);
    assert(bubble.x>=0&&bubble.x+bubble.width<=width);
    assert(!/Alice Member|Bob Example|Charlie Example|Dana Example/.test(await row.innerText()));
   }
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
   assert.equal(await rows.filter({visible:true}).count(),4);
   assert.equal(await page.locator('[data-no-mentions]').isVisible(),false);
   assert.equal(await page.getByRole('checkbox',{name:'Tag Bob Example'}).isChecked(),true);
   assert.equal(await page.getByRole('button',{name:'Done'}).isVisible(),true);
   await page.evaluate(()=>{document.querySelector('dialog').close();window.draw(true,['bob'])});
   assert.equal(await page.getByRole('radio',{name:'Tag Bob Example'}).isChecked(),true);
   await rows.nth(0).locator('.rep-tag-picker-profile').click();
   assert.equal(await page.getByRole('radio',{name:'Tag Alice Member'}).isChecked(),true);
   assert.equal(await page.getByRole('radio',{name:'Tag Bob Example'}).isChecked(),false);
   console.log('PASS Tag People',width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
