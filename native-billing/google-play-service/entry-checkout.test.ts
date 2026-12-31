import test from 'node:test';
import assert from 'node:assert/strict';
import {entryCheckout} from './entry-checkout.ts';
import {hash,packageName} from './verification.ts';
import {repbookProduct,accessOption,type ProductReceipt} from './repbook-access.ts';
const member='12345678-1234-1234-1234-123456789abc',attempt='12345678-1234-1234-1234-123456789abd',token='fake-test-entry-token',created='2026-12-31T00:00:00Z';
const line={productId:repbookProduct,productOfferDetails:{purchaseOptionId:accessOption,quantity:1,refundableQuantity:1,consumptionState:'CONSUMPTION_STATE_YET_TO_BE_CONSUMED'}};
const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const receipt:ProductReceipt={productLineItem:[line],purchaseStateContext:{purchaseState:'PURCHASED'},orderId:'GPA.1234-5678-9012-34567',obfuscatedExternalAccountId:await hash(member),obfuscatedExternalProfileId:await hash(attempt),purchaseCompletionTime:new Date().toISOString(),acknowledgementState:'ACKNOWLEDGEMENT_STATE_PENDING'};
const catalogue={packageName,productId:repbookProduct,purchaseOptions:[{purchaseOptionId:accessOption,state:'ACTIVE',buyOption:{multiQuantityEnabled:false},regionalPricingAndAvailabilityConfigs:[{regionCode:'GB',availability:'AVAILABLE',price:{currencyCode:'GBP',units:'4',nanos:990000000}}]}]};
function fixture(){
 let state='reserved',ack=false,allow=true,found=attempt,calls:any[]=[];
 let current={...receipt};
 const pub={repbookCatalogue:async()=>catalogue,getRepbook:async()=>({...current,acknowledgementState:ack?'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED':'ACKNOWLEDGEMENT_STATE_PENDING'}),acknowledgeRepbook:async()=>{calls.push(['ack']);ack=true}};
 const rpc=async(name:string,body:any)=>{calls.push([name,body]);if(name.endsWith('_reserve'))return {state,attempt_id:attempt};if(name.endsWith('_find'))return found;if(name.endsWith('_result'))return allow;return {access:false}};
 return {entry:entryCheckout(rpc,pub,key),calls,setState:(x:string)=>state=x,setAllow:(x:boolean)=>allow=x,setFound:(x:string)=>found=x,setReceipt:(x:ProductReceipt)=>current=x};
}
test('only a new atomic reservation can launch; hashes bind real account and attempt',async()=>{
 const f=fixture();const first=await f.entry.reserve(member,'production',created);assert.equal(first.ready,true);assert.equal(first.obfuscatedProfileId,await hash(attempt));assert.equal(f.calls[0][1].p_created,created);
 for(const state of ['pending','already_unlocked','denied','not_launched']){f.setState(state);assert.equal((await f.entry.reserve(member,'production',created)).ready,false)}
});
test('verify then persist encrypted token before acknowledgement then activate',async()=>{
 const f=fixture();const result=await f.entry.verify(member,'production',token);assert.equal(result.active,true);
 const writes=f.calls.filter(x=>x[0].endsWith('_result'));assert.deepEqual(writes.map(x=>x[1].p_active),[false,true]);assert.ok(writes[0][1].p_encrypted.startsWith('v1.'));assert.notEqual(writes[0][1].p_encrypted,token);
 assert.equal(f.calls[2][0],'ack');
});
test('unbound token or failed receipt write never acknowledges',async()=>{
 const f=fixture();f.setAllow(false);await assert.rejects(f.entry.verify(member,'production',token));assert.equal(f.calls.some(x=>x[0]==='ack'),false);
 const g=fixture();g.setFound('');await assert.rejects(g.entry.verify(member,'production',token));assert.equal(g.calls.some(x=>x[0]==='ack'),false);
 const h=fixture();h.setReceipt({...receipt,obfuscatedExternalAccountId:'bad'});await assert.rejects(h.entry.verify(member,'production',token));assert.equal(h.calls.length,0);
});
