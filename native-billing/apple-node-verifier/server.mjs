import { createServer } from 'node:http';
import { createHash, timingSafeEqual, X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Environment, SignedDataVerifier } from '@apple/app-store-server-library';

const BUNDLE = 'com.ravnsouth.repbook';
const APPLE_ID = 6849974393;
const ROOT_SHA256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';
const MAX_BODY = 100000;
const MAX_CONCURRENT = 8;
const jwsShape = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const transactionFields = ['bundleId','environment','productId','originalTransactionId','transactionId','appAccountToken','purchaseDate','expiresDate','signedDate','revocationDate','type','isUpgraded','inAppOwnershipType'];

export function assertTrustedRoot(root) {
  if (createHash('sha256').update(root).digest('hex') !== ROOT_SHA256) throw Error('Untrusted Apple root');
  const cert = new X509Certificate(root);
  if (!cert.ca || !cert.verify(cert.publicKey) || !cert.checkIssued(cert) || !cert.raw.length || !cert.toString()) throw Error('Unsupported X509 runtime');
  void cert.infoAccess;
  return root;
}

export function makeAppleVerifiers(root) {
  assertTrustedRoot(root);
  return {
    sandbox: new SignedDataVerifier([root], true, Environment.SANDBOX, BUNDLE),
    production: new SignedDataVerifier([root], true, Environment.PRODUCTION, BUNDLE, APPLE_ID),
  };
}

const selectFields = (value, fields) => Object.fromEntries(fields.filter(k => value[k] !== undefined).map(k => [k, value[k]]));
function validRequest(value) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    ['transaction','notification'].includes(value.kind) &&
    ['sandbox','production'].includes(value.environment) &&
    typeof value.jws === 'string' && value.jws.length >= 100 &&
    value.jws.length <= 64000 && jwsShape.test(value.jws) &&
    Object.keys(value).every(k => ['kind','environment','jws'].includes(k));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Error('too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createVerifierServer({ secret, verifiers }) {
  if (typeof secret !== 'string' || !/^[a-f0-9]{64}$/i.test(secret)) throw Error('Missing or invalid verifier credential');
  const expected = Buffer.from('Bearer '+secret, 'utf8');
  let inFlight = 0;
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    const send = (status, value) => {
      if (res.headersSent || res.destroyed) return;
      res.writeHead(status, { 'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff' });
      res.end(JSON.stringify(value));
    };
    if (req.method === 'GET' && req.url === '/healthz') return send(200,{service:'ravnsouth-apple-verifier',ready:true});
    if (req.method !== 'POST' || req.url !== '/verify') return send(404,{ok:false});
    const received = Buffer.from(req.headers.authorization || '', 'utf8');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return send(401,{ok:false});
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return send(415,{ok:false});
    if (Number(req.headers['content-length'] || 0) > MAX_BODY) return send(413,{ok:false});
    if (inFlight >= MAX_CONCURRENT) return send(503,{ok:false});
    inFlight++;
    try {
      let payload;
      try { payload = await readBody(req); }
      catch (err) { return send(err?.message === 'too_large' ? 413 : 400, {ok:false}); }
      if (!validRequest(payload)) return send(400,{ok:false});
      const {kind, environment, jws} = payload;
      let claims;
      try {
        const verifier = verifiers[environment];
        if (kind === 'transaction') {
          const tx = await verifier.verifyAndDecodeTransaction(jws);
          claims = selectFields(tx, transactionFields);
        } else {
          const notice = await verifier.verifyAndDecodeNotification(jws);
          claims = selectFields(notice, ['notificationType']);
          if (notice.data?.signedTransactionInfo) claims.data = {signedTransactionInfo:notice.data.signedTransactionInfo};
        }
      } catch (err) {
        // Never log receipts, decoded fields, authentication headers, or error messages.
        console.warn('APPLE_VERIFY_REJECTED', JSON.stringify({kind,environment,verificationStatus:typeof err?.status === 'number' ? err.status : null}));
        return send(422,{ok:false});
      }
      return send(200,{ok:true,kind,environment,claims});
    } finally { inFlight--; }
  });
}

async function main() {
  const root = Buffer.from((await readFile(new URL('./AppleRootCA-G3.base64', import.meta.url),'utf8')).trim(),'base64');
  const server = createVerifierServer({secret:process.env.RAVN_APPLE_VERIFIER_SECRET,verifiers:makeAppleVerifiers(root)});
  server.listen(Number(process.env.PORT || 10000),'0.0.0.0',()=>console.log('Apple verifier ready'));
  const stop=()=>server.close(()=>process.exit(0));
  process.on('SIGTERM',stop); process.on('SIGINT',stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(()=>{console.error('Apple verifier startup failed');process.exitCode=1;});
}
