import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createVerifierServer, makeAppleVerifiers, assertTrustedRoot } from './server.mjs';

const root=Buffer.from((await readFile(new URL('./AppleRootCA-G3.base64',import.meta.url),'utf8')).trim(),'base64');
const secret='a'.repeat(64);
const placeholder='a'.repeat(40)+'.'+'b'.repeat(40)+'.'+'c'.repeat(40);
const real=makeAppleVerifiers(root);
test('Apple pinned root and all required Node certificate operations succeed',()=>{
  assert.equal(assertTrustedRoot(root),root);
  assert.throws(()=>assertTrustedRoot(Buffer.from('untrusted')));
});
test('malformed signed strings cannot pass official Apple verifier',async()=>{
  await assert.rejects(real.sandbox.verifyAndDecodeTransaction(placeholder));
  await assert.rejects(real.production.verifyAndDecodeNotification(placeholder));
});
test('service rejects absent secret and malformed configuration',()=>{
  assert.throws(()=>createVerifierServer({secret:'',verifiers:real}));
});
test('HTTP boundary fails closed and sends only verified fields',async()=>{
  let calls=0;
  const mock={
    sandbox:{
      async verifyAndDecodeTransaction(jws){calls++;assert.equal(jws,placeholder);return {bundleId:'com.ravnsouth.repbook',environment:'Sandbox',transactionId:'123',appAccountToken:'account',unknownSensitiveField:'not allowed'};},
      async verifyAndDecodeNotification(){calls++;return {notificationType:'TEST',data:{signedTransactionInfo:placeholder,unrelated:'not allowed'}};}
    },
    production:{async verifyAndDecodeTransaction(){throw Error('bad signature');}}
  };
  const s=createVerifierServer({secret,verifiers:mock});
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+s.address().port;
  const post=async (body,token=secret)=>fetch(base+'/verify',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  try {
    assert.equal((await fetch(base+'/healthz')).status,200);
    assert.equal((await post({kind:'transaction',environment:'sandbox',jws:placeholder},'wrong')).status,401);
    assert.equal((await post({kind:'transaction',environment:'xcode',jws:placeholder})).status,400);
    assert.equal((await post({kind:'transaction',environment:'sandbox',jws:'invalid'})).status,400);
    assert.equal((await post({kind:'transaction',environment:'sandbox',jws:'x'.repeat(100001)})).status,413);
    assert.equal(calls,0);
    const t=await post({kind:'transaction',environment:'sandbox',jws:placeholder});
    assert.equal(t.status,200);
    const value=await t.json();assert.equal(value.ok,true);assert.equal(value.environment,'sandbox');
    assert.equal(value.claims.unknownSensitiveField,undefined);
    const n=await (await post({kind:'notification',environment:'sandbox',jws:placeholder})).json();
    assert.deepEqual(n.claims,{notificationType:'TEST',data:{signedTransactionInfo:placeholder}});
    assert.equal((await post({kind:'transaction',environment:'production',jws:placeholder})).status,422);
    assert.equal(calls,2);
  } finally { await new Promise(resolve=>s.close(resolve)); }
});
