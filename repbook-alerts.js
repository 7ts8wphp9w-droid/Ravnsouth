/* Only same-origin, account-bound activity identifiers are accepted. */
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const {member,activity}=event.notification.data||{};
 const valid=typeof member==='string'&&typeof activity==='string'&&uuid.test(member)&&uuid.test(activity);
 const path=valid?'/#/notification/'+member+'/'+activity:'/#/repbook';
 event.waitUntil((async()=>{
  if(valid){
   const clients=await self.clients.matchAll({type:'window',includeUncontrolled:false});
   const client=clients.find(c=>new URL(c.url).origin===self.location.origin&&c.focused)||clients.find(c=>new URL(c.url).origin===self.location.origin);
   if(client){
    try{await client.focus();client.postMessage({type:'ravn-activity-click',member,activity});return}catch{}
   }
  }
  await self.clients.openWindow(path);
 })());
});
