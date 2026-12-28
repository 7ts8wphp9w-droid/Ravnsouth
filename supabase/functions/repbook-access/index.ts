import {signupPrice,signupFee,checkoutTag,fulfillSignup,signupSessionPath} from './repbook-payment.ts';
const env=(name:string)=>Deno.env.get(name)?.trim()||'';
const base=env('SUPABASE_URL'),service=env('SUPABASE_SERVICE_ROLE_KEY'),anon=env('SUPABASE_ANON_KEY'),key=env('STRIPE_LIVE_SECRET_KEY');
const web='https://ravnsouth.com';
const origins=new Set([web,'https://www.ravnsouth.com','capacitor://localhost','https://localhost']);
async function rpc(name:string,body:object){
 const r=await fetch(base+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('Database unavailable');return r.json();
}
async function stripe(path:string,fields?:Record<string,string>,idem?:string){
 if(!/^(sk|rk)_live_/.test(key))throw Error('Stripe unavailable');
 const r=await fetch('https://api.stripe.com/v1/'+path,{method:fields?'POST':'GET',headers:{Authorization:'Bearer '+key,'Stripe-Version':'2026-12-16.endive',...(idem?{'Idempotency-Key':idem}:{})},body:fields?new URLSearchParams(fields):undefined,signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Stripe unavailable');const result=await r.json();if(result.livemode===false)throw Error('Wrong payment mode');return result;
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin');
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',...(origin&&origins.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'}:{})};
 const reply=(data:object,status=200)=>Response.json(data,{status,headers});
 if(origin&&!origins.has(origin))return reply({},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply({},405);
 try{
  if(Number(req.headers.get('content-length'))>4096)return reply({},413);
  const token=req.headers.get('authorization');
  if(!token?.startsWith('Bearer '))return reply({},401);
  const r=await fetch(base+'/auth/v1/user',{headers:{apikey:anon,Authorization:token},signal:AbortSignal.timeout(6000)});
  if(!r.ok)return reply({},401);
  const u=await r.json();
  if(typeof u.id!=='string'||!u.email_confirmed_at||typeof u.created_at!=='string'||!Number.isFinite(Date.parse(u.created_at)))return reply({},403);
  const raw=await req.text();if(raw.length>4096)return reply({},413);
  const action=raw?JSON.parse(raw).action||'status':'status';
  if(!['status','checkout'].includes(action))return reply({},400);
  const account=()=>rpc('ravn_repbook_access_status',{p_member:u.id,p_created:u.created_at,p_confirmed:true});
  let status=await account();
  if(status.access||!status.required)return reply(status);
  // Native and website clients share the status endpoint. Stripe checkout is website-only.
  if(action==='checkout'&&origin!==web&&origin!=='https://www.ravnsouth.com')return reply({},403);
  let a=await rpc('ravn_repbook_stripe_attempt',{p_member:u.id,p_attempt:null,p_payment:null});
  if(a.session){
   const observed=new Date().toISOString();
   const s=await stripe(signupSessionPath(a.session));
   const result=await fulfillSignup(s,rpc,observed);
   status=await account();
   if(status.access)return reply(status);
   if(result==='open'){
    if(action==='checkout'){
     const url=new URL(s.url);
     if(url.origin!=='https://checkout.stripe.com')throw Error('Invalid checkout URL');
     return reply({...status,url:url.href});
    }
    return reply({...status,pending:true});
   }
   if(result!=='cancelled')return reply({...status,pending:true});
   a={};
  }
  if(action==='status')return reply({...status,pending:!!a.id});
  const reserve=await rpc('ravn_repbook_reserve_checkout',{p_member:u.id,p_created:u.created_at,p_confirmed:true,p_provider:'stripe'});
  if(reserve.state==='already_unlocked')return reply(await account());
  if(!['reserved','pending'].includes(reserve.state)||reserve.provider!=='stripe')return reply({...status,pending:true,issue:'store_or_pending'});
  const attempt=await rpc('ravn_repbook_stripe_attempt',{p_member:u.id,p_attempt:reserve.attempt_id,p_payment:null});
  if(!attempt.id||attempt.closed)return reply({...status,pending:true});
  if(attempt.session){
   const s=await stripe(signupSessionPath(attempt.session));
   const result=await fulfillSignup(s,rpc,new Date().toISOString());
   const fresh=await account();if(fresh.access)return reply(fresh);
   if(result!=='open')return reply({...fresh,pending:result!=='cancelled'});
   const url=new URL(s.url);if(url.origin!=='https://checkout.stripe.com')throw Error();
   return reply({...fresh,url:url.href});
  }
  // Never create another checkout with a possibly expired Stripe idempotency record.
  if(Date.now()-Date.parse(attempt.opened_at)>20*3600000)return reply({...status,pending:true,issue:'support'});
  const price=await stripe('prices/'+signupPrice);
  if(price.livemode!==true||price.active!==true||price.type!=='one_time'||price.currency!=='gbp'||price.unit_amount!==signupFee)throw Error('Invalid signup price');
  const fields:Record<string,string>={'mode':'payment','line_items[0][price]':signupPrice,'line_items[0][quantity]':'1',
   'client_reference_id':u.id,'customer_email':u.email,'metadata[ravn_kind]':checkoutTag,'metadata[ravn_member]':u.id,'metadata[ravn_attempt]':attempt.id,
   'payment_intent_data[metadata][ravn_kind]':checkoutTag,'payment_intent_data[metadata][ravn_member]':u.id,'payment_intent_data[metadata][ravn_attempt]':attempt.id,
   'success_url':web+'/#/join-payment','cancel_url':web+'/#/join-payment',
   'automatic_tax[enabled]':'false','adaptive_pricing[enabled]':'false','integration_identifier':'ravnsouth-repbook-rhcybmdq'};
  // Stable payload and unique attempt key allow retries after a lost response without extra charge.
  const s=await stripe('checkout/sessions',fields,'ravn-repbook-'+attempt.id);
  if(s.livemode!==true||s.mode!=='payment'||!await rpc('ravn_repbook_stripe_link',{p_member:u.id,p_attempt:attempt.id,p_session:s.id}))throw Error('Checkout link failed');
  const url=new URL(s.url);if(url.origin!=='https://checkout.stripe.com')throw Error('Invalid checkout URL');
  return reply({...status,url:url.href});
 }catch{return reply({issue:'unavailable'},503)}
});
