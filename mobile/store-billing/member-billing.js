const memberBilling=(()=>{
 const web=false; // Native iOS must never open web/Stripe checkout.
 const store=()=>{
   const cap=window.Capacitor;
   const plugin=cap?.Plugins?.RavnStoreBilling;
   if(plugin&&typeof plugin.catalogue==='function')return plugin;
   if(cap?.getPlatform?.()==='ios'&&cap.isPluginAvailable?.('RavnStoreBilling')&&typeof cap.nativePromise==='function'){
     return Object.fromEntries(['catalogue','status','purchase','restore','syncExisting','manage'].map(method=>[method,(options={})=>cap.nativePromise('RavnStoreBilling',method,options)]));
   }
   return null;
 };
 const plans=['jack','jill','both','programmes','premium'];
 const productId=plan=>plans.includes(plan)?'com.ravnsouth.'+plan+'.monthly':null;
 let state={},native={},catalogue={},epoch=0,loading=false,queued=false,notice='',busy=false,nativePrices={},pendingPlan=null,lastRecovery=0,needsInitialRecovery=true;
 function reset(){epoch++;state={};native={};catalogue={};nativePrices={};loading=false;queued=false;busy=false;notice='';pendingPlan=null;lastRecovery=0;needsInitialRecovery=true}
 function active(){return state.ends*1000>Date.now()?state.tier:''}
 function coach(who){return state.ready&&[who,'both','premium'].includes(active())}
 function programmes(){return ['programmes','premium'].includes(active())}
 function displayPrice(plan){return nativePrices[plan]||'Store price unavailable'}
 function mayPurchase(plan){return !!(productId(plan)&&nativePrices[plan]&&catalogue.purchasesEnabled===true&&native.ready===true&&!native.managed&&!loading&&!busy&&!pendingPlan&&(catalogue.environment==='sandbox'||!state.managed))}
 async function credentials(){
   const accountId=community.identity();
   const {data,error}=await community.client.auth.getSession();
   if(error||data?.session?.user?.id!==accountId||!data.session.access_token)throw Error('Sign in');
   return {accountId,accessToken:data.session.access_token};
 }
 async function refresh({manual=false}={}){
   if(manual&&(busy||loading))return false;
   if(loading){queued=true;return}
   if(premiumSandbox.enabled())return false;
   try{community.identity()}catch{return false}
   const id=epoch;loading=true;queued=false;
   const onBillingPage=()=>['/membership','/settings'].includes(path());
   const checkStore=onBillingPage()||(!manual&&needsInitialRecovery);
   try{
     const {data,error}=await community.client.functions.invoke('member-billing',{body:{action:'status'}});
     if(id!==epoch)return;
     if(error||!data)throw Error();
     state=data;
     if(checkStore){
       native={};catalogue={};nativePrices={};
       const plugin=store();
       if(plugin){
         // Preserve genuine localised prices even if the separate verification service fails.
         try{
           const c=await plugin.catalogue();if(id!==epoch)return;
           catalogue=c||{};
           for(const p of catalogue.products||[]){
             const plan=plans.find(key=>productId(key)===p.id);
             if(plan&&typeof p.localizedPrice==='string'&&p.localizedPrice)nativePrices[plan]=p.localizedPrice;
           }
         }catch{if(id!==epoch)return;catalogue={};}
         if(catalogue.purchasesEnabled===true){
           try{
             const auth=await credentials();if(id!==epoch)return;
             // StoreKit already exposes existing entitlements without prompting for an Apple ID.
             // Never call AppStore.sync or purchase during automatic refresh or pull-to-refresh.
             if(!manual&&!busy&&typeof plugin.syncExisting==='function'&&(needsInitialRecovery||Date.now()-lastRecovery>=60000)){
               lastRecovery=Date.now();
               const recovery=await plugin.syncExisting(auth);if(id!==epoch)return;
               needsInitialRecovery=false;
               if(recovery?.verifiedCount){
                 const latest=await community.client.functions.invoke('member-billing',{body:{action:'status'}});
                 if(id!==epoch)return;
                 if(latest.error||!latest.data)throw Error('Membership unavailable');
                 state=latest.data;
               }
             }
             const result=await plugin.status(auth);if(id!==epoch)return;
             native=result||{};
             if(native.managed){
               pendingPlan=null;
               if(/not confirmed|awaiting confirmation|confirmation is pending/i.test(notice))notice='';
             }
           }catch{if(id!==epoch)return;native={};}
         }
       }
     }
     if(!manual&&id===epoch&&(!document.querySelector('#coachChat')||!document.querySelector('#coachInput')?.value))render();
     return id===epoch;
   }catch{if(id===epoch){state={};native={};catalogue={};nativePrices={};notice='Unable to check membership. Please try again.';if(!manual&&onBillingPage())render()}return false}
   finally{
     if(id===epoch){
       loading=false;
       if(!manual&&onBillingPage())render();
       if(queued){queued=false;void refresh()}
     }
   }
 }
 function panel(){
   const selected=monthlyPlans.find(([key])=>key===active());
   const sandbox=catalogue.environment==='sandbox';
   const message=notice||(pendingPlan?'Payment confirmation is pending. Do not purchase again. Check Account settings → Subscriptions.':sandbox&&native.managed?'Sandbox subscription verified. This test does not activate production membership.':selected?selected[1].replace('&amp;','&')+' membership active.':native.managed?'Apple subscription verified. Membership access is checked automatically.':loading?'Checking App Store subscriptions…':catalogue.purchasesEnabled&&native.ready?(sandbox?'Apple sandbox test — no real charges.':'Plans renew monthly until cancelled in your Apple subscriptions.'):Object.keys(nativePrices).length?'Subscriptions are temporarily unavailable. No payment will be taken.':'App Store prices are currently unavailable. No payment will be taken.');
   return '<p role="status">'+esc(message)+'</p>';
 }
 function accountPanel(){
   const plugin=store();
   return '<h3>Subscriptions</h3><p>Manage your Apple subscriptions in the native iPhone subscription screen. Existing purchases are checked automatically.</p>'+
     (plugin?'<button type="button" class="btn" data-member-payment="manage" '+(busy?'disabled':'')+'>Manage Apple subscriptions</button> <button type="button" class="btn-soft" data-member-payment="restore" '+(catalogue.purchasesEnabled===true&&!busy&&!loading?'':'disabled')+'>Restore purchases</button>':'')+
     '<p role="status">'+esc(notice||(!plugin?'Apple subscription management is unavailable.':loading?'Checking Apple subscriptions…':catalogue.purchasesEnabled!==true?'Purchase recovery is temporarily unavailable.':''))+'</p>';
 }
 function buy(id){
   const sandbox=catalogue.environment==='sandbox';
   const available=mayPurchase(id);
   return '<button type="button" class="btn" data-member-payment="purchase" data-plan="'+esc(id)+'" '+(available?'':'disabled aria-disabled="true"')+'>'+(available?(sandbox?'Test subscription':'Subscribe')+' · '+esc(nativePrices[id])+' / month':loading?'Checking App Store…':'Subscription unavailable')+'</button>';
 }
 document.addEventListener('click',async e=>{
   const b=e.target.closest('[data-member-payment]');
   if(!b||b.disabled||busy||premiumSandbox.enabled())return;
   e.preventDefault();
   const action=b.dataset.memberPayment;
   if(['restore','manage'].includes(action)&&path()!=='/settings')return;
   if(action==='manage'&&store()){
     const id=epoch;busy=true;
     try{await store().manage()}catch{if(id===epoch)notice='Unable to open Apple subscription management.'}
     finally{if(id===epoch){busy=false;await refresh();if(path()==='/settings')render()}}
     return;
   }
   if(!store()||loading||catalogue.purchasesEnabled!==true||!['purchase','restore'].includes(action))return;
   const plan=b.dataset.plan;
   if(action==='purchase'&&!mayPurchase(plan))return;
   const id=epoch;busy=true;b.disabled=true;notice='';
   try{
     const auth=await credentials();if(id!==epoch)return;
     if(action==='restore'){
       const data=await store().restore(auth);if(id!==epoch)return;
       if(data?.verifiedCount)pendingPlan=null;
       notice=data?.verifiedCount?'Apple purchases restored.':'No confirmed store purchases for this account. If you have an outstanding payment, check Apple purchase history before retrying.';
     }else{
       pendingPlan=plan;
       const result=await store().purchase({...auth,productId:productId(plan)});
       if(id!==epoch)return;
       if(result?.status==='cancelled')pendingPlan=null;
       notice=result?.status==='verified'?(result.environment==='sandbox'?'Sandbox payment verified, no production charge.':'Apple payment verified. Refreshing your membership.'):result?.status==='pending'?'Payment awaiting confirmation. Do not purchase again; check Account settings → Subscriptions.':result?.status==='cancelled'?'Purchase cancelled.':'Payment is not confirmed. Check Account settings → Subscriptions.';
     }
   }catch{if(id===epoch)notice='The purchase is not confirmed. Do not buy again; check Account settings → Subscriptions.'}
   finally{if(id===epoch){busy=false;b.disabled=false;await refresh();if(['/membership','/settings'].includes(path()))render()}}
 });
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy)refresh()});
 const routeChanged=()=>{if(/^\/(membership|settings|coach\/|fitness|nutrition)/.test(path()))refresh()};
 window.addEventListener('ravn:route',routeChanged); // pushState doesn't emit hashchange.
 window.addEventListener('hashchange',routeChanged);
 window.addEventListener('online',()=>{if(!busy)void refresh()});
 return {reset,refresh,coach,programmes,panel,accountPanel,buy,displayPrice};
})();
