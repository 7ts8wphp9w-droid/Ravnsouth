// Ravnsouth APNs worker. Requests authorized by a short-lived database HMAC.
// No customer names, message text, tokens, keys, or APNs errors are ever logged.
const topic="com.ravnsouth.repbook", team="2889S293KN";
const project=Deno.env.get("SUPABASE_URL")||"";
const role=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const te=new TextEncoder();
function reply(status:number,body:Record<string,unknown>){return Response.json(body,{status,headers:{"Cache-Control":"no-store"}})}
function b64url(bytes:Uint8Array){let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replaceAll("+","-").replaceAll("/","_").replaceAll("=","")}
function json64(v:unknown){return b64url(te.encode(JSON.stringify(v)))}
async function makeProviderJWT(){
  const kid=Deno.env.get("RAVN_APNS_KEY_ID")?.trim(), raw=Deno.env.get("RAVN_APNS_PRIVATE_KEY")?.replaceAll("\\n","\n").trim();
  if(!kid||!raw||!/^[A-Z0-9]{10}$/.test(kid))return null;
  const encoded=raw.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("pkcs8",bytes,{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const token=json64({alg:"ES256",kid})+"."+json64({iss:team,iat:Math.floor(Date.now()/1000)});
  const sig=new Uint8Array(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,te.encode(token)));
  if(sig.length!==64)throw Error("Invalid provider signature");
  return token+"."+b64url(sig);
}
let cached:{jwt:string;until:number}|null=null;
async function providerJWT(){
  if(cached&&cached.until>Date.now())return cached.jwt;
  const token=await makeProviderJWT();
  if(token)cached={jwt:token,until:Date.now()+45*60*1000};
  return token;
}
async function rpc(name:string,body:Record<string,unknown>){
  if(!project||!role)throw Error("Missing runtime configuration");
  const headers:Record<string,string>={"Content-Type":"application/json","apikey":role};
  if(role.split(".").length===3)headers.Authorization="Bearer "+role;
  const res=await fetch(project+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error("RPC "+res.status);
  return res.json();
}
type Job={job_id:string;device_token:string;notification_kind:string;job_binding:string};
async function send(job:Job,jwt:string):Promise<"accepted"|"invalid"|"retry"|"failed">{
  if(!/^[0-9a-f]{32,512}$/.test(job.device_token))return "invalid";
  const isTest=job.notification_kind==="test";
  const messages:Record<string,string>={follow:"You have a new follower.",feed:"Someone you follow posted in the Repbook feed.",reel:"Someone you follow posted a new Reel.",story:"Someone you follow posted a new Story.",mention:"You were tagged or mentioned in Repbook.",rep:"Someone gave your content a Rep.",comment:"Someone commented on your content.",reply:"Someone replied to your comment.",tag_invite:"You've been challenged in Arena. Open Ravnsouth to respond before the deadline.",tag_response:"Your Tag Challenge has a response.",tag_result:"Your Tag Challenge result is ready.",challenge:"A new Arena challenge has been posted.",award:"You've earned a Ravnsouth reward.",expiry:"Your timed content has expired.",wings:"You have a new Wings message.",wings_invite:"You've received a Wings invitation.",wings_response:"Your Wings invitation has a response."};
  const category=Object.hasOwn(messages,job.notification_kind)?job.notification_kind:"activity";
  const urgent=["tag_invite","tag_response","tag_result","wings","wings_invite","wings_response"].includes(category);
  const title=isTest?"Ravnsouth push test":category.startsWith("tag_")?"Arena — Tag Challenge":category.startsWith("wings")?"Wings Messenger":"Ravnsouth";
  const body=isTest?"This is a real Apple push notification delivered from the Ravnsouth server.":messages[category]||"You have new activity. Open Ravnsouth to see it.";
  const payload={aps:{alert:{title,body},sound:"default","thread-id":isTest?"ravnsouth-test":"ravnsouth-"+category}};
  try{
    // APNs requires HTTP/2; Deno fetch negotiates h2 via TLS ALPN.
    const res=await fetch("https://api.push.apple.com/3/device/"+job.device_token,{
      method:"POST",headers:{authorization:"bearer "+jwt,"apns-topic":topic,"apns-push-type":"alert","apns-priority":"10","apns-expiration":String(Math.floor(Date.now()/1000)+(category=== "tag_invite" || category=== "wings_invite" ? 86400 : 3600)),"apns-id":job.job_id,"apns-collapse-id":isTest?"ravnsouth-owner-test":urgent?job.job_id:"ravnsouth-"+category,"content-type":"application/json"},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(7000)
    });
    if(res.status===200)return "accepted";
    let reason="";try{reason=(await res.json()).reason||""}catch{/* no body */}
    if(res.status===410||(res.status===400&&["BadDeviceToken","DeviceTokenNotForTopic"].includes(reason)))return "invalid";
    if(res.status===403){cached=null;return "retry"}
    if(res.status===429||res.status>=500)return "retry";
    return "failed";
  }catch{return "retry"}
}
Deno.serve(async req=>{
  if(req.method!=="POST")return reply(405,{ok:false});
  const ts=req.headers.get("x-ravn-ts")||"", signature=req.headers.get("x-ravn-signature")||"";
  if(!/^\d{10}$/.test(ts)||!/^[0-9a-f]{64}$/.test(signature)||Math.abs(Date.now()/1000-Number(ts))>120)return reply(403,{ok:false});
  let token:string|null=null;try{token=await providerJWT()}catch{/* malformed or missing secret */}
  let jobs:Job[];
  try{
    jobs=await rpc("ravn_ios_push_claim",{p_ts:Number(ts),p_signature:signature,p_ready:!!token});
  }catch{return reply(403,{ok:false})}
  if(!token)return reply(503,{ok:false,ready:false});
  let accepted=0,other=0;
  for(let i=0;i<jobs.length;i+=5){
    await Promise.all(jobs.slice(i,i+5).map(async job=>{
      const result=await send(job,token!);
      try{
        await rpc("ravn_ios_push_finish",{p_job:job.job_id,p_binding:job.job_binding,p_result:result});
        if(result==="accepted")accepted++;else other++;
      }catch{other++}
    }));
  }
  // Only counts, never APNs tokens or identifiers. Acceptance is not proof of display.
  return reply(200,{ok:true,accepted,other});
});
