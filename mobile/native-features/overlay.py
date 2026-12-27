"""iOS only; add activity controls where the user actually starts a workout or tracks a challenge."""
from pathlib import Path
import shutil
base=Path(__file__).resolve().parent
www=base.parent/'www'
def replace(file,old,new,count=1):
    p=www/file;s=p.read_text();assert s.count(old)==count,(file,old,s.count(old),count);p.write_text(s.replace(old,new))
shutil.copyfile(base/'ravn-native-features.js',www/'ravn-native-features.js')
replace('index.html','<script defer src="./central-bell.js"></script>','<script defer src="./central-bell.js"></script><script defer src="./ravn-native-features.js"></script>')
replace('fitness.js','   <p>${guidance}</p>\n   <div class="f-exercise-list">','   <p>${guidance}</p>\n   ${recovery?\'\':(window.ravnNativeFeatures?.trainingButton(plan.id,day)||\'\')}\n   <div class="f-exercise-list">')
f='vault-social.3ef5f6b6.js'
replace(f,'</ul><p class="mini">${tagRules}</p>${canRespond?', '</ul><p class="mini">${tagRules}</p>${window.ravnNativeFeatures?.arenaButton(match)||\'\'}${canRespond?')
replace(f,' tagMatches=new Map(live.tagMatches.map(row=>[row.challenge_id,row]));',' tagMatches=new Map(live.tagMatches.map(row=>[row.challenge_id,row]));void window.ravnNativeFeatures?.syncArena(live.tagMatches);')
replace('member-entrance.js','if(account)void window.iosNotifications?.syncRemote(true);if(account)','if(account){void window.iosNotifications?.syncRemote(true);void window.ravnNativeFeatures?.sync();}if(account)')
replace('member-entrance.js','await window.iosNotifications?.unregister(); const {error}=await community.client.auth.signOut','await window.ravnNativeFeatures?.clear(); await window.iosNotifications?.unregister(); const {error}=await community.client.auth.signOut')
replace(f,'await window.iosNotifications?.unregister(); const {error}=await community.client.auth.signOut','await window.ravnNativeFeatures?.clear(); await window.iosNotifications?.unregister(); const {error}=await community.client.auth.signOut')
replace(f,'await window.iosNotifications?.unregister(); await community.client.auth.signOut','await window.ravnNativeFeatures?.clear(); await window.iosNotifications?.unregister(); await community.client.auth.signOut')
