// One-time entry checkout orchestration. Separate from monthly subscriptions.
// The caller authenticates the member and enforces the environment readiness flag.
import type {createPublisher} from './publisher.ts';
import {hash,uuid,purchaseToken} from './verification.ts';
import {validRepbookCatalogue,reconcileRepbook,type Environment} from './repbook-access.ts';
import {encryptToken} from './token-crypto.ts';

type Rpc=(name:string,body:object)=>Promise<any>;
type Publisher=Pick<ReturnType<typeof createPublisher>,'repbookCatalogue'|'getRepbook'|'acknowledgeRepbook'>;
export function entryCheckout(rpc:Rpc,publisher:Publisher,key:CryptoKey) {
  async function status(member:string,environment:Environment,created:string) {
    return rpc('ravn_google_entry_status',{p_member:member,p_environment:environment,p_created:created});
  }
  async function reserve(member:string,environment:Environment,created:string) {
    if(!validRepbookCatalogue(await publisher.repbookCatalogue()))return {ready:false,issue:'catalogue_not_verified'};
    const result=await rpc('ravn_google_entry_reserve',{p_member:member,p_environment:environment,p_created:created});
    // An existing reservation is NEVER approval to launch a fresh transaction.
    if(result?.state!=='reserved'||!uuid.test(result.attempt_id||''))return {ready:false,...result};
    return {ready:true,member,environment,attempt:result.attempt_id,obfuscatedAccountId:await hash(member.toLowerCase()),obfuscatedProfileId:await hash(result.attempt_id.toLowerCase())};
  }
  async function verify(member:string,environment:Environment,token:string) {
    if(!uuid.test(member)||!purchaseToken(token))throw Error('Invalid entry claim');
    const first=await publisher.getRepbook(token);
    if(first.obfuscatedExternalAccountId!==await hash(member.toLowerCase())||!(/^[a-f0-9]{64}$/).test(first.obfuscatedExternalProfileId||''))throw Error('Unbound entry purchase');
    const attempt=await rpc('ravn_google_entry_find',{p_member:member,p_environment:environment,p_profile:first.obfuscatedExternalProfileId});
    if(!uuid.test(attempt||''))throw Error('No matching reservation');
    const reference=await hash(token);
    const encrypted=await encryptToken(key,token,{member,environment,reference});
    return reconcileRepbook(publisher,{member,environment,token,attempt},async proof=>
      await rpc('ravn_google_entry_result',{p_member:member,p_environment:environment,p_attempt:attempt,p_reference:reference,p_encrypted:encrypted,p_order:proof.order||null,p_active:proof.records.p_active,p_observed:proof.records.p_observed,p_terminal:proof.terminal})===true);
  }
  return {status,reserve,verify};
}
