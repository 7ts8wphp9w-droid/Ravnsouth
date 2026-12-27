"""Enable only Ravnsouth's Push Notifications capability, then obtain a new profile.
Does not create/revoke certificates, delete profiles, expose credentials, or submit an app.
A later signing workflow can retrieve the same named profile without mutation.
"""
import argparse, base64, json, os, pathlib, plistlib, subprocess, tempfile, time, urllib.parse, urllib.request, urllib.error
HOST="https://api.appstoreconnect.apple.com"
BUNDLE="com.ravnsouth.repbook"
TEAM="2889S293KN"
PROFILE_NAME="Ravnsouth APNs App Store 20261227"
def b64url(b):
    return base64.urlsafe_b64encode(b).decode().rstrip("=")
def enc(obj):
    return b64url(json.dumps(obj,separators=(",",":")).encode())
def jwt(key):
    now=int(time.time())
    payload=enc({"alg":"ES256","kid":os.environ["ASC_KEY_ID"],"typ":"JWT"})+"."+enc({"iss":os.environ["ASC_ISSUER_ID"],"iat":now-5,"exp":now+900,"aud":"appstoreconnect-v1"})
    der=subprocess.run(["openssl","dgst","-sha256","-sign",str(key)],input=payload.encode(),stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True).stdout
    def tlv(pos):
        tag=der[pos]; n=der[pos+1]; pos+=2
        if n&128:
            c=n&127; n=int.from_bytes(der[pos:pos+c],"big"); pos+=c
        return tag,der[pos:pos+n],pos+n,pos
    t,_,_,start=tlv(0); assert t==48
    t,r,i,_=tlv(start); t2,s,_,_=tlv(i); assert t==t2==2
    return payload+"."+b64url(int.from_bytes(r,"big").to_bytes(32,"big")+int.from_bytes(s,"big").to_bytes(32,"big"))
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
class Apple:
    def __init__(self,token):
        self.token=token;self.opener=urllib.request.build_opener(NoRedirect())
    def call(self,url,params=None,body=None):
        if not url.startswith("https://"): url=HOST+url
        u=urllib.parse.urlsplit(url)
        assert u.scheme=="https" and u.netloc=="api.appstoreconnect.apple.com"
        if params: url+="?"+urllib.parse.urlencode(params)
        print("Apple API stage:", "POST" if body is not None else "GET", urllib.parse.urlsplit(url).path.split("/")[2], flush=True)
        request=urllib.request.Request(url,headers={"Authorization":"Bearer "+self.token,"Accept":"application/json","Content-Type":"application/json"},data=json.dumps(body).encode() if body is not None else None,method="POST" if body is not None else "GET")
        with self.opener.open(request,timeout=35) as res: return json.load(res)
    def all(self,path,params=None):
        data=[]
        while path:
            result=self.call(path,params)
            data.extend(result["data"]); path=result.get("links",{}).get("next");params=None
        return data
def decode_profile(data,folder,name):
    path=folder/name;path.write_bytes(data);path.chmod(0o600)
    decoded=subprocess.check_output(["openssl","cms","-verify","-noverify","-inform","DER","-in",str(path)],stderr=subprocess.DEVNULL)
    return plistlib.loads(decoded)
def validate_profile(p,old,require_push):
    ent=p["Entitlements"]
    assert ent["application-identifier"]==TEAM+"."+BUNDLE,"Profile app mismatch"
    assert not ent.get("get-task-allow",False),"Profile must be distribution"
    assert p.get("DeveloperCertificates")==old.get("DeveloperCertificates") or set(p.get("DeveloperCertificates",[]))<=set(old["DeveloperCertificates"]),"Profile certificate mismatch"
    assert p.get("DeveloperCertificates"),"Profile missing certificate"
    if require_push: assert ent.get("aps-environment")=="production","Production APNs entitlement missing"
def main():
    parser=argparse.ArgumentParser();parser.add_argument("--enable-and-create",action="store_true");parser.add_argument("--output");args=parser.parse_args()
    with tempfile.TemporaryDirectory() as d:
        folder=pathlib.Path(d)
        old=decode_profile(base64.b64decode(os.environ["OLD_PROFILE"]),folder,"existing.mobileprovision")
        validate_profile(old,old,False)
        key=folder/"asc.p8";key.write_text(os.environ["ASC_KEY"].replace("\\n","\n"));key.chmod(0o600)
        a=Apple(jwt(key))
        bundles=a.all("/v1/bundleIds",{"limit":"50"})
        rows=[r for r in bundles if r["attributes"]["identifier"]==BUNDLE]
        assert len(rows)==1,"Exact bundle identifier not unique"
        bundle=rows[0]["id"]
        certificates=a.all("/v1/certificates",{"limit":"50"})
        wanted=set(old["DeveloperCertificates"])
        matching=[c for c in certificates if c["attributes"].get("certificateContent") and base64.b64decode(c["attributes"]["certificateContent"]) in wanted and c["attributes"].get("activated",True) and c["attributes"].get("certificateType") in ("DISTRIBUTION","IOS_DISTRIBUTION")]
        assert len(matching)==1,"Existing distribution certificate was not uniquely matched"
        cert=matching[0]["id"]
        caps=a.all("/v1/bundleIds/"+bundle+"/bundleIdCapabilities",{"limit":"200"})
        enabled=any(r["attributes"].get("capabilityType")=="PUSH_NOTIFICATIONS" for r in caps)
        if not enabled and args.enable_and_create:
            a.call("/v1/bundleIdCapabilities",body={"data":{"type":"bundleIdCapabilities","attributes":{"capabilityType":"PUSH_NOTIFICATIONS"},"relationships":{"bundleId":{"data":{"type":"bundleIds","id":bundle}}}}})
            caps=a.all("/v1/bundleIds/"+bundle+"/bundleIdCapabilities",{"limit":"200"})
            enabled=any(r["attributes"].get("capabilityType")=="PUSH_NOTIFICATIONS" for r in caps)
        assert enabled,"Push Notifications capability not enabled"
        print("Push Notifications capability verified on exact Ravnsouth bundle ID.")
        profiles=a.all("/v1/bundleIds/"+bundle+"/profiles",{"limit":"50"})
        profiles=[r for r in profiles if r["attributes"].get("name")==PROFILE_NAME]
        assert len(profiles)<=1,"Duplicate named profiles; stop for manual review"
        if not profiles and args.enable_and_create:
            created=a.call("/v1/profiles",body={"data":{"type":"profiles","attributes":{"name":PROFILE_NAME,"profileType":"IOS_APP_STORE"},"relationships":{"bundleId":{"data":{"type":"bundleIds","id":bundle}},"certificates":{"data":[{"type":"certificates","id":cert}]}}}})
            profiles=[created["data"]]
        assert len(profiles)==1,"Dedicated APNs profile not found"
        p=a.call("/v1/profiles/"+profiles[0]["id"],{})["data"]["attributes"]
        assert p["profileState"]=="ACTIVE" and p["profileType"]=="IOS_APP_STORE","Profile is not active App Store distribution"
        raw=base64.b64decode(p["profileContent"])
        new=decode_profile(raw,folder,"new.mobileprovision")
        validate_profile(new,old,True)
        if args.output:
            output=pathlib.Path(args.output);output.write_bytes(raw);output.chmod(0o600)
        print("New App Store profile verified: exact app, existing distribution certificate, production APNs entitlement.")
        print("No certificate revoked or profile deleted.")
if __name__=="__main__":
    try:main()
    except urllib.error.HTTPError as e:
        print("Apple API request failed with HTTP",e.code)
        try:
            import re
            for item in json.loads(e.read()).get("errors",[]):
                code=item.get("code","")
                parameter=item.get("source",{}).get("parameter","")
                if re.fullmatch(r"[A-Z0-9_.]+",code): print("Apple error code:",code)
                if re.fullmatch(r"[a-zA-Z0-9_\[\],.-]+",parameter): print("Apple parameter:",parameter)
        except Exception: pass
        raise SystemExit(1)
    except (AssertionError,KeyError,ValueError,subprocess.CalledProcessError) as e:
        print("APNs signing verification failed:",str(e) if isinstance(e,AssertionError) else type(e).__name__)
        raise SystemExit(1)
