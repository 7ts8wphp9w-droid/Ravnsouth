"""Create/retrieve only the Ravnsouth WidgetKit extension bundle/profile using the existing distribution certificate."""
import base64, importlib.util, os, pathlib, tempfile, sys
base=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("apple_push_signing",base.parent/"tests/apple-push-signing.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
BUNDLE=m.BUNDLE+".liveactivities"
NAME="Ravnsouth Live Activities App Store 20261227"
with tempfile.TemporaryDirectory() as d:
    folder=pathlib.Path(d)
    old=m.decode_profile(base64.b64decode(os.environ["OLD_PROFILE"]),folder,"old.mobileprovision")
    m.validate_profile(old,old,False)
    key=folder/"asc.p8";key.write_text(os.environ["ASC_KEY"].replace("\\n","\n"));key.chmod(0o600)
    a=m.Apple(m.jwt(key))
    parent=[r for r in a.all("/v1/bundleIds",{"filter[identifier]":m.BUNDLE}) if r["attributes"]["identifier"]==m.BUNDLE]
    assert len(parent)==1,"Expected exact existing Ravnsouth host ID"
    matches=[r for r in a.all("/v1/bundleIds",{"filter[identifier]":BUNDLE}) if r["attributes"]["identifier"]==BUNDLE]
    assert len(matches)<=1,"Duplicate extension identifiers"
    if not matches:
        matches=[a.call("/v1/bundleIds",body={"data":{"type":"bundleIds","attributes":{"identifier":BUNDLE,"name":"Ravnsouth Live Activities","platform":"IOS"}}})["data"]]
    bundle=matches[0]["id"]
    wanted=set(old["DeveloperCertificates"])
    certs=[c for c in a.all("/v1/certificates",{}) if c["attributes"].get("certificateContent") and base64.b64decode(c["attributes"]["certificateContent"]) in wanted and c["attributes"].get("activated",True) and c["attributes"]["certificateType"] in ("DISTRIBUTION","IOS_DISTRIBUTION")]
    assert len(certs)==1,"Existing distribution certificate was not uniquely matched"
    profiles=[r for r in a.all("/v1/bundleIds/"+bundle+"/profiles",{}) if r["attributes"]["name"]==NAME]
    assert len(profiles)<=1,"Duplicate extension profiles"
    if not profiles:
        profiles=[a.call("/v1/profiles",body={"data":{"type":"profiles","attributes":{"name":NAME,"profileType":"IOS_APP_STORE"},"relationships":{"bundleId":{"data":{"type":"bundleIds","id":bundle}},"certificates":{"data":[{"type":"certificates","id":certs[0]["id"]}]}}}})["data"]]
    p=a.call("/v1/profiles/"+profiles[0]["id"],{})["data"]["attributes"]
    assert p["profileState"]=="ACTIVE" and p["profileType"]=="IOS_APP_STORE"
    raw=base64.b64decode(p["profileContent"]);new=m.decode_profile(raw,folder,"widget.mobileprovision")
    ent=new["Entitlements"]
    assert ent["application-identifier"]==m.TEAM+"."+BUNDLE and not ent.get("get-task-allow",False)
    assert new["DeveloperCertificates"] and set(new["DeveloperCertificates"])<=wanted
    out=pathlib.Path(sys.argv[1]);out.write_bytes(raw);out.chmod(0o600)
    print("Dedicated Live Activities extension profile verified. Existing certificate reused; no certificate revoked, app submitted, or host profile changed.")
