
// One-time Repbook website payment. Only the privileged edge runtime calls these helpers.
export const signupPrice='price_1Upwb4HqdH1WX4uvpYm9b0tX';
export const signupFee=499;
export const checkoutTag='ravnsouth-repbook';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sessionId=/^cs_live_[A-Za-z0-9]+$/;
const paymentId=/^pi_[A-Za-z0-9]+$/;
export const stripeId=(v:any)=>typeof v==='string'?v:typeof v?.id==='string'?v.id:'';
export function signupMeta(obj:any){return obj?.metadata?.ravn_kind===checkoutTag&&uuid.test(obj.metadata.ravn_member||'')&&uuid.test(obj.metadata.ravn_attempt||'');}
export async function fulfillSignup(s:any,rpc:any,observed:string){
 if(!signupMeta(s)||s.livemode!==true||s.mode!=='payment'||!sessionId.test(s.id||'')||s.client_reference_id!==s.metadata.ravn_member)throw Error('Invalid checkout');
 const member=s.metadata.ravn_member,attempt=s.metadata.ravn_attempt;
 const a=await rpc('ravn_repbook_stripe_attempt',{p_member:member,p_attempt:attempt,p_payment:null});
 if(a.id!==attempt||a.member!==member||a.provider!=='stripe'||(a.session&&a.session!==s.id))throw Error('Checkout binding mismatch');
 if(!await rpc('ravn_repbook_stripe_link',{p_member:member,p_attempt:attempt,p_session:s.id}))throw Error('Checkout link failed');
 const pi=s.payment_intent,charge=pi?.latest_charge,items=s.line_items?.data;
 const exact=s.currency==='gbp'&&s.amount_total===signupFee&&s.amount_subtotal===signupFee&&s.line_items?.has_more===false&&items?.length===1&&items[0].quantity===1&&items[0].price?.id===signupPrice&&items[0].price?.unit_amount===signupFee&&items[0].price?.currency==='gbp';
 const bound=pi?.livemode===true&&paymentId.test(pi.id||'')&&signupMeta(pi)&&pi.metadata.ravn_member===member&&pi.metadata.ravn_attempt===attempt;
 const verified=exact&&bound&&s.status==='complete'&&s.payment_status==='paid'&&pi.status==='succeeded'&&pi.currency==='gbp'&&pi.amount_received===signupFee&&charge?.livemode===true&&charge.paid===true&&charge.captured===true&&charge.amount===signupFee&&charge.currency==='gbp'&&stripeId(charge.payment_intent)===pi.id;
 const final=async(result:string,payment:string|null)=>{
   if(!await rpc('ravn_repbook_stripe_result',{p_member:member,p_attempt:attempt,p_session:s.id,p_payment:payment,p_result:result,p_observed:observed}))throw Error('Receipt reconciliation failed');
 };
 const onHold=verified&&await rpc('ravn_stripe_charge_on_hold',{charge_id:charge.id});
 if(verified&&!onHold&&!charge.disputed&&charge.amount_refunded===0){await final('paid',pi.id);return 'paid';}
 if(verified&&(onHold||charge.disputed||charge.amount_refunded>0)){
   if(a.outcome==='paid'){await final('revoked',pi.id);return 'revoked';}
   // A payment that was already refunded/disputed never grants access. Retain the pending attempt for review.
   return 'pending';
 }
 if(s.status==='expired'&&s.payment_status==='unpaid'&&(!pi||['canceled','requires_payment_method'].includes(pi.status))){await final('cancelled',null);return 'cancelled';}
 if(s.status==='complete'&&s.payment_status==='unpaid'&&pi?.status==='canceled'){await final('cancelled',null);return 'cancelled';}
 if(s.status==='open')return 'open';
 return 'pending';
}
export const signupSessionPath=(id:string)=>{
 if(!sessionId.test(id))throw Error('Invalid session identifier');
 return 'checkout/sessions/'+encodeURIComponent(id)+'?expand[]=line_items&expand[]=payment_intent.latest_charge';
};
