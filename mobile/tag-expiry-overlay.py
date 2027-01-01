"""Keep Android Arena focused on live Tag Challenges; saved outcomes and awards stay intact."""
from pathlib import Path
www=Path(__file__).resolve().parent/'www'
f=www/'vault-social.3ef5f6b6.js'
s=f.read_text()
def replace(old,new):
    global s
    assert s.count(old)==1, (old,s.count(old))
    s=s.replace(old,new)
replace('window.ravnTagMatches=()=>{\n const recent=[...tagMatches.values()].filter(match=>!match.resolved_at||Date.parse(match.resolved_at)>Date.now()-7*DAY)', '''function tagChallengeEndsAt(match){
 const deadlines=[match.creator_expires_at,match.response_id?match.response_expires_at:match.reply_deadline]
  .map(value=>Date.parse(value)).filter(Number.isFinite);
 return deadlines.length?Math.max(...deadlines):0;
}
function activeTagChallenge(match,now=Date.now()){return !match.resolved_at&&tagChallengeEndsAt(match)>now;}
window.ravnTagMatches=()=>{
 const now=Date.now();
 const recent=[...tagMatches.values()].filter(match=>activeTagChallenge(match,now))''')
replace(" const timed=[...data.stories,...data.posts.filter(p=>p.type==='reel')];\n if(!timed.length)return;\n const next=timed.reduce((min,p)=>Math.min(min,p.at+DAY),Infinity);", """ const now=Date.now(),timed=[...data.stories,...data.posts.filter(p=>p.type==='reel')];
 const matchDeadlines=[...tagMatches.values()].filter(match=>activeTagChallenge(match,now)).map(tagChallengeEndsAt);
 const next=Math.min(timed.reduce((min,p)=>Math.min(min,p.at+DAY),Infinity),...matchDeadlines);
 if(!Number.isFinite(next))return;""")
replace(" scheduleExpiry();\n data.likes=live.likes", " data.likes=live.likes")
replace(" tagMatches=new Map(live.tagMatches.map(row=>[row.challenge_id,row]));", " tagMatches=new Map(live.tagMatches.map(row=>[row.challenge_id,row]));\n scheduleExpiry();")
f.write_text(s)
print('PASS: Android Tag Challenge expiry overlay applied; saved results and awards retained.')
