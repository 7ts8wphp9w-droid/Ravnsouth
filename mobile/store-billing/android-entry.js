/* Android-only permanent Repbook access. All decisions come from authenticated servers. */
(() => {
 const store=()=>window.Capacitor?.Plugins?.RavnStoreBilling;
 async function auth(user){
   const {data,error}=await community.client.auth.getSession();
   const session=data?.session;
   if(error||!session?.access_token||session.user?.id!==user.id)throw Error('Sign in again');
   return {accountId:user.id,accessToken:session.access_token};
 }
 async function status(user){
   const credentials=await auth(user);
   const {data:shared,error}=await community.client.functions.invoke('repbook-access',{body:{action:'status'}});
   if(error||typeof shared?.access!=='boolean'||typeof shared?.required!=='boolean')throw Error('Unable to verify entry access');
   let native;
   try{native=await store()?.entryStatus(credentials)}catch{/* A missing verifier never opens checkout. */}
   if(native?.ready===true&&native.environment==='sandbox'&&native.required===true&&typeof native.access==='boolean'){
     return {access:shared.access&&native.access,required:true,pending:native.pending===true,ready:!!store(),environment:'sandbox'};
   }
   // The shared status (including grandfathering and purchases from other platforms)
   // is authoritative for production. Native status cannot grant access by itself.
   return {...shared,ready:shared.required===true&&!shared.access&&native?.ready===true&&native.environment==='production'&&native.required===true,environment:'production',pending:shared.pending===true||native?.pending===true};
 }
 async function act(user,action){
   const before=await status(user);
   if(before.access||action==='status'||!before.ready)return before;
   const credentials=await auth(user);
   if(action==='purchase'&&!before.pending)await store().entryPurchase({...credentials,environment:before.environment});
   else if(action==='restore')await store().entryRestore({...credentials,environment:before.environment});
   // Verified server entitlement only; native callback never unlocks directly.
   return status(user);
 }
 window.ravnEntry={status,act};
})();
