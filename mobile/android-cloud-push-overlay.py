"""Apply Firebase Android-only receiver after existing build-22 overlays.

Requires the real project client config (non-secret identifiers) at mobile/firebase/google-services.json.
A missing, wrong-package or wrong-project config fails closed, never silently creates a broken build.
No service account credentials are ever accepted or copied into the client.
"""
from pathlib import Path
import json, shutil
base=Path(__file__).resolve().parent
www=base/'www'
android=base/'android'
java=android/'app/src/main/java/com/ravnsouth/repbook'
def replace(path,old,new):
    p=base/path
    s=p.read_text()
    assert s.count(old)==1,(path,old,s.count(old))
    p.write_text(s.replace(old,new))
config=base/'firebase/google-services.json'
data=json.loads(config.read_text())
assert data['project_info']['project_id']=='ravnsouth-android-push'
assert any(c['client_info']['android_client_info']['package_name']=='com.ravnsouth.repbook' for c in data['client'])
assert 'private_key' not in data and 'client_email' not in data
shutil.copyfile(config, android/'app/google-services.json')
# Capacitor's generated root build.gradle already includes Google services;
# the generated app build.gradle conditionally applies it when google-services.json exists.
root=(android/'build.gradle').read_text()
app=(android/'app/build.gradle').read_text()
assert 'com.google.gms:google-services' in root and 'com.google.gms.google-services' in app
replace('android/app/build.gradle','dependencies {',"""dependencies {
    implementation platform('com.google.firebase:firebase-bom:35.3.0')
    implementation 'com.google.firebase:firebase-messaging'""")
for name in ('RavnCloudPushPlugin.java','RavnCloudPushState.java','RavnCloudPushService.java'):
    shutil.copyfile(base/'store-billing'/name, java/name)
replace('android/app/src/main/java/com/ravnsouth/repbook/MainActivity.java',
        'registerPlugin(RavnNotificationsPlugin.class);',
        'registerPlugin(RavnNotificationsPlugin.class);\n        registerPlugin(RavnCloudPushPlugin.class);')
replace('android/app/src/main/AndroidManifest.xml','</application>', '''    <service android:name=".RavnCloudPushService" android:exported="false">
            <intent-filter><action android:name="com.google.firebase.MESSAGING_EVENT" /></intent-filter>
        </service>
        <meta-data android:name="firebase_messaging_auto_init_enabled" android:value="false" />
        <meta-data android:name="firebase_analytics_collection_enabled" android:value="false" />
    </application>''')
# Only suppress local alerts for a valid cloud-delivery binding of the current opt-in member.
replace('android/app/src/main/java/com/ravnsouth/repbook/RavnNotificationsPlugin.java',
        'String activity = call.getString("activity");',
        'String activity = call.getString("activity");\n            if (RavnCloudPushState.bound(getContext(),member)) { call.resolve(); return; }')
shutil.copyfile(base/'store-billing/android-cloud-push.js',www/'android-cloud-push.js')
replace('www/index.html','<script defer src="./android-notifications.js"></script>',
        '<script defer src="./android-notifications.js"></script><script defer src="./android-cloud-push.js"></script>')
replace('www/android-notifications.js','Choose whether new Repbook activity can show a device alert while the app is active. This version does not send background push notifications.',
        'Choose whether new Repbook activity can show device alerts, including when Ravnsouth is in the background. Android notification settings and device restrictions apply.')
replace('www/android-notifications.js',"if(enabled())localStorage.removeItem(current);",
        "if(enabled()){localStorage.removeItem(current);await window.ravnCloudPush?.clear();}")
replace('www/android-notifications.js',"finally{requesting=false;paint()}",
        "finally{requesting=false;paint();if(enabled())void window.ravnCloudPush?.sync(true);}")
replace('www/android-notifications.js',"catch{permission='unknown'}paint()}",
        "catch{permission='unknown'}paint();if(enabled())void window.ravnCloudPush?.sync();else if(permission==='denied')void window.ravnCloudPush?.clear();}")
print('PASS: opt-in native Android Cloud Messaging receiver staged; no iOS or backend changes.')
