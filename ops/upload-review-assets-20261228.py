"""Upload only the four missing, user-supplied App Review screenshots.
The public repository stores encrypted envelopes, never plaintext screenshots or keys."""
import base64, hashlib, json, os, pathlib, re, subprocess, tempfile, time, urllib.parse, urllib.request, urllib.error
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import jwt
from PIL import Image
from io import BytesIO
from decimal import Decimal

BASE='https://api.appstoreconnect.apple.com'
SALT=b'ravnsouth-review-20261228-f0ac97cf9dfc'
FILE_INFO=b'ravnsouth-review-file-v1'
APP_ID='6849974393'
BUNDLE='com.ravnsouth.repbook'
PLAN_FILES={'jack':'IMG_1310.webp','jill':'IMG_1310.webp','both':'IMG_1311.webp','programmes':'IMG_1312.webp'}
EXPECTED_HASHES={
 'IMG_1310.webp':'c86e56b950622625c3d0ddbbee86d9923ac147f86a25e2e2ca6a10740bb9b04e',
 'IMG_1311.webp':'771682c403a7bea0542e60ffbab08f431fdd011db14ea341e6e592fdf0035fc3',
 'IMG_1312.webp':'66da3118e1e636855f025b56356a3ea1b0d8149a91969a2137a17b031cc606df'}
EXPECTED_PRICES={'jack':'4.99','jill':'4.99','both':'7.99','programmes':'9.99','premium':'19.99'}
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
opener=urllib.request.build_opener(NoRedirect())
def safe_error(e):
    if isinstance(e,urllib.error.HTTPError):
        try:
            codes=[x.get('code','UNKNOWN') for x in json.load(e).get('errors',[])]
        except Exception:codes=[]
        return 'HTTP '+str(e.code)+' '+','.join(x for x in codes if isinstance(x,str) and re.fullmatch(r'[A-Z0-9_.-]{1,100}',x))
    return type(e).__name__
def request(path,params=None,method='GET',data=None):
    url=BASE+path if path.startswith('/') else path
    if params:url+='?'+urllib.parse.urlencode(params)
    u=urllib.parse.urlsplit(url)
    assert u.scheme=='https' and u.netloc=='api.appstoreconnect.apple.com'
    headers={'Authorization':'Bearer '+token,'Accept':'application/json'}
    if data is not None:headers['Content-Type']='application/json'
    req=urllib.request.Request(url,headers=headers,method=method,data=json.dumps(data).encode() if data is not None else None)
    with opener.open(req,timeout=35) as r:return json.load(r)
def rows(path,params=None):
    items=[]; included=[]; url=path
    while url:
        obj=request(url,params);params=None
        items.extend(obj['data']);included.extend(obj.get('included',[]));url=obj.get('links',{}).get('next')
    return items,included
def one(items,label):
    assert len(items)==1,'Expected exact '+label
    return items[0]
def screenshot(sid):
    try:return request('/v1/subscriptions/'+sid+'/appStoreReviewScreenshot').get('data')
    except urllib.error.HTTPError as e:
        if e.code==404:return None
        raise
def delivery(asset):
    return (asset.get('attributes',{}).get('assetDeliveryState') or {}).get('state') if asset else None
def transfer(asset,raw):
    ops=asset.get('attributes',{}).get('uploadOperations') or []
    assert ops,'Missing Apple upload operations'
    offsets=[]
    for op in ops:
        assert op.get('method')=='PUT'
        start=int(op['offset']);length=int(op['length'])
        assert 0<=start and length>0 and start+length<=len(raw)
        offsets.append((start,start+length))
        url=op['url']; parsed=urllib.parse.urlsplit(url)
        host=parsed.hostname or ''
        assert parsed.scheme=='https' and parsed.port in (None,443) and not parsed.username and not parsed.password
        assert host=='apple.com' or host.endswith('.apple.com') or host=='mzstatic.com' or host.endswith('.mzstatic.com'),'Unexpected asset upload destination'
        headers={h['name']:h['value'] for h in op['requestHeaders']}
        assert not any(k.lower()=='authorization' and v=='Bearer '+token for k,v in headers.items()),'Do not send API bearer to asset endpoint'
        req=urllib.request.Request(url,data=raw[start:start+length],headers=headers,method='PUT')
        with opener.open(req,timeout=60) as res:assert 200<=res.status<300
    cursor=0
    for start,end in sorted(offsets):
        assert start==cursor,'Missing or overlapping upload bytes'
        cursor=end
    assert cursor==len(raw),'Incomplete file'
def make_jpeg(raw,name):
    # Format conversion and resolution adaptation only. Never alter plan content,
    # remove the unavailable label, crop, or simulate a successful purchase.
    with tempfile.TemporaryDirectory() as directory:
        src=pathlib.Path(directory)/name;src.write_bytes(raw)
        dst=pathlib.Path(directory)/'review.jpg'
        subprocess.run(['convert',str(src),'-resize','1170x2532!','-alpha','off','-strip','-quality','95',str(dst)],check=True,stdout=subprocess.DEVNULL)
        result=dst.read_bytes()
        with Image.open(BytesIO(result)) as im:
            assert im.format=='JPEG' and im.size==(1170,2532) and im.mode=='RGB'
            im.verify()
        return result
def main():
    secret=os.environ['ASC_KEY'].encode()
    assert b'PRIVATE KEY' in secret and len(secret)>100
    receiver=X25519PrivateKey.from_private_bytes(HKDF(algorithm=hashes.SHA256(),length=32,salt=SALT,info=b'one-time-private-asset-envelope-X25519-v1').derive(secret))
    sealed=json.loads(pathlib.Path('ops/review-assets-20261228.encrypted.json').read_text())
    assert set(sealed)==set(EXPECTED_HASHES)
    images={}
    for name,item in sealed.items():
        ephemeral=X25519PublicKey.from_public_bytes(base64.b64decode(item['ephemeralPublicKey'],validate=True))
        key=HKDF(algorithm=hashes.SHA256(),length=32,salt=SALT,info=FILE_INFO).derive(receiver.exchange(ephemeral))
        raw=AESGCM(key).decrypt(base64.b64decode(item['nonce'],validate=True),base64.b64decode(item['ciphertext'],validate=True),name.encode())
        assert hashlib.sha256(raw).hexdigest()==EXPECTED_HASHES[name]==item['sha256']
        images[name]=make_jpeg(raw,name)
    # No store mutations until all exact products and present review metadata have been confirmed.
    app=one(rows('/v1/apps',{'filter[bundleId]':BUNDLE})[0],'app bundle')
    assert app['id']==APP_ID
    groups,_=rows('/v1/apps/'+APP_ID+'/subscriptionGroups',{'limit':'200'})
    subs=[]
    for group in groups:subs.extend(rows('/v1/subscriptionGroups/'+group['id']+'/subscriptions',{'limit':'200'})[0])
    found={}
    for plan,price in EXPECTED_PRICES.items():
        s=one([x for x in subs if x['attributes'].get('productId')=='com.ravnsouth.'+plan+'.monthly'],plan)
        assert s['attributes'].get('subscriptionPeriod')=='ONE_MONTH'
        assert s['attributes'].get('state') in ('MISSING_METADATA','READY_TO_SUBMIT'),'Existing product under review or approved; do not alter'
        amounts,inc=rows('/v1/subscriptions/'+s['id']+'/prices',{'filter[territory]':'GBR','include':'subscriptionPricePoint,territory','limit':'200'})
        points={p['id']:p['attributes'].get('customerPrice') for p in inc if p['type']=='subscriptionPricePoints'}
        today=time.strftime('%Y-%m-%d',time.gmtime())
        current={points.get(x.get('relationships',{}).get('subscriptionPricePoint',{}).get('data',{}).get('id')) for x in amounts if (not x['attributes'].get('startDate') or x['attributes']['startDate']<=today) and (not x['attributes'].get('endDate') or x['attributes']['endDate']>today)}
        assert len(current)==1 and None not in current and Decimal(str(next(iter(current))))==Decimal(price),'Unexpected UK price; no mutation'
        found[plan]=(s,screenshot(s['id']))
        print(plan,'state before:',s['attributes']['state'],'screenshot:',delivery(found[plan][1]),flush=True)
    assert delivery(found['premium'][1])=='COMPLETE','Existing Premium screenshot missing; stop'
    # Missing only; do not replace, delete, resubmit or modify any existing screenshot, price, app version or release.
    for plan,name in PLAN_FILES.items():
        s,existing=found[plan];sid=s['id'];raw=images[name]
        if existing:
            if delivery(existing)=='COMPLETE':
                print(plan,'existing complete review screenshot preserved',flush=True);continue
            raise RuntimeError(plan+' has an incomplete reserved asset; inspect before retry')
        asset=request('/v1/subscriptionAppStoreReviewScreenshots',method='POST',data={'data':{'type':'subscriptionAppStoreReviewScreenshots','attributes':{'fileName':'ravnsouth-'+plan+'-review.jpg','fileSize':len(raw)},'relationships':{'subscription':{'data':{'type':'subscriptions','id':sid}}}}})['data']
        asset_id=asset['id']
        print(plan,'Apple review asset reserved',flush=True)
        transfer(asset,raw)
        request('/v1/subscriptionAppStoreReviewScreenshots/'+asset_id,method='PATCH',data={'data':{'type':'subscriptionAppStoreReviewScreenshots','id':asset_id,'attributes':{'uploaded':True,'sourceFileChecksum':hashlib.md5(raw).hexdigest()}}})
        print(plan,'Apple review asset committed',flush=True)
    # Allow Apple's asynchronous asset processing; verify via the product relationship.
    for attempt in range(12):
        states={plan:delivery(screenshot(s['id'])) for plan,(s,_) in found.items()}
        if all(state=='COMPLETE' for state in states.values()):break
        if any(state in ('FAILED','ERROR') for state in states.values()):break
        time.sleep(5)
    print('Asset delivery:',states,flush=True)
    for plan,(s,_) in found.items():
        live=request('/v1/subscriptions/'+s['id'])['data']['attributes']
        print(plan,'review state after:',live.get('state'),flush=True)
    assert all(state=='COMPLETE' for state in states.values()),'Apple asset processing not complete'
    print('All five screenshots verified. No submission, release, price, payment, or account changes.',flush=True)

if __name__=='__main__':
    try:
        now=int(time.time())
        token=jwt.encode({'iss':os.environ['ASC_ISSUER_ID'],'iat':now,'exp':now+950,'aud':'appstoreconnect-v1'},os.environ['ASC_KEY'],algorithm='ES256',headers={'kid':os.environ['ASC_KEY_ID']})
        main()
    except Exception as error:
        print('Review screenshot operation stopped:',safe_error(error),flush=True)
        raise SystemExit(1)
