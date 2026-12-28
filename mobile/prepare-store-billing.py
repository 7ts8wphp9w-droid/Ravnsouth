"""Apply mobile-only compatibility changes after copying the 1.0.10 web snapshot."""
from pathlib import Path
import plistlib
from PIL import Image, ImageDraw
base=Path(__file__).resolve().parent
www=base/'www'
def replace(path,old,new,count=1):
    p=base/path
    b=p.read_bytes()
    if b.count(new.encode())==count and old.encode() not in b:
        return
    assert b.count(old.encode())==count, (path,b.count(old.encode()),count)
    p.write_bytes(b.replace(old.encode(),new.encode()))
# Apply the iOS UI, auth, billing and notification overlay, with strict assertions.
import subprocess, sys
subprocess.run([sys.executable,str(base/'ios-web-patches.py')],check=True)
replace('ios/App/App.xcodeproj/project.pbxproj','CURRENT_PROJECT_VERSION = 1;','CURRENT_PROJECT_VERSION = 27;',2)
replace('ios/App/App.xcodeproj/project.pbxproj','MARKETING_VERSION = 1.0;','MARKETING_VERSION = 1.0.10;',2)
# Sign the app with the production APNs entitlement (distribution profile verified in CI).
project=base/'ios/App/App.xcodeproj/project.pbxproj'
text=project.read_text()
assert text.count('CURRENT_PROJECT_VERSION = 27;')==2
text=text.replace('CURRENT_PROJECT_VERSION = 27;','CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n\t\t\t\tCURRENT_PROJECT_VERSION = 27;')
project.write_text(text)
entitlements=base/'ios/App/App/App.entitlements'
entitlements.write_bytes(plistlib.dumps({'aps-environment':'production'}))
p=base/'ios/App/App/Info.plist'
data=plistlib.loads(p.read_bytes())
data.update(NSCameraUsageDescription="Take photos or record videos to share in Repbook when you choose to use the camera.",NSMicrophoneUsageDescription="Record sound with videos you choose to share in Repbook.",NSPhotoLibraryUsageDescription="Choose your profile photo and the photos or videos you want to share in Repbook.")
# Build 16 changes only navigation CSS, retaining build 15's approved encryption classification.
data["ITSAppUsesNonExemptEncryption"] = False
p.write_bytes(plistlib.dumps(data,sort_keys=False))
icon=Image.open(base/'branding/approved-launcher.png').convert('RGB')
ios=base/'ios/App/App/Assets.xcassets'
icon.resize((1024,1024),Image.Resampling.LANCZOS).save(ios/'AppIcon.appiconset/AppIcon-512@2x.png')
# Dark launch screens with the original approved company artwork, centered with ample crop clearance.
logo=Image.open(www/'assets/ravn-angular-logo.png').convert('RGB')
for p in list((ios/'Splash.imageset').glob('*.png')):
    w,h=Image.open(p).size
    canvas=Image.new('RGB',(w,h),logo.getpixel((0,0)))
    max_width=int(min(w,h)*.45); height=round(max_width*logo.height/logo.width)
    mark=logo.resize((max_width,height),Image.Resampling.LANCZOS)
    canvas.paste(mark,((w-mark.width)//2,(h-mark.height)//2)); canvas.save(p,optimize=True)

# Separate iOS build: no Android project creation or upload.
app=base/'ios/App/App'
# Request the native system permission on activation independently of the web bridge.
delegate=app/'AppDelegate.swift'
source=delegate.read_text()
import re
source,n=re.subn(r'(func applicationDidBecomeActive\(_ application: UIApplication\)\s*\{)',r'\1\n        RavnNotificationsPlugin.requestSystemPermissionIfNeeded()',source)
assert n==1, 'Expected one native activation hook'
# Capacitor's scene-based template does not call applicationDidBecomeActive.
# Install the app-wide observer at launch and also wire the foreground scene directly.
source,n=re.subn(r'(func application\([^{]{0,500}didFinishLaunchingWithOptions[^{]{0,250}->\s*Bool\s*\{)',r'\1\n        RavnNotificationsPlugin.installActivationObserver()',source)
assert n==1, 'Expected one native launch hook'
scene=app/'SceneDelegate.swift'
assert scene.exists(), 'Expected Capacitor scene lifecycle'
scene_source=scene.read_text()
# Capacitor 8.5+ creates its visible window in SceneDelegate. A storyboard
# custom class alone silently leaves the active web view without our plugins.
scene_source,n=re.subn(r'(window\?\.rootViewController\s*=\s*)CAPBridgeViewController\(\)',r'\1RavnBillingViewController()',scene_source)
assert n==1, 'Expected exactly one programmatic Capacitor window root'
# Prevent an obsolete scene storyboard from creating a second, unused bridge.
scene_plist=app/'Info.plist'
data=plistlib.loads(scene_plist.read_bytes())
for configs in data.get('UIApplicationSceneManifest',{}).get('UISceneConfigurations',{}).values():
    for cfg in configs:
        cfg.pop('UISceneStoryboardFile',None)
scene_plist.write_bytes(plistlib.dumps(data,sort_keys=False))
scene_source,n=re.subn(r'(func sceneDidBecomeActive\(\s*_\s+\w+\s*:\s*UIScene\s*\)\s*\{)',r'\1\n        RavnNotificationsPlugin.requestSystemPermissionIfNeeded()',scene_source)
if n==0:
    assert 'sceneDidBecomeActive' not in scene_source, 'Unexpected scene activation signature'
    scene_source+='\nextension SceneDelegate { @objc func sceneDidBecomeActive(_ scene: UIScene) { RavnNotificationsPlugin.requestSystemPermissionIfNeeded() } }\n'
else:
    assert n==1, 'Expected one scene activation hook'
scene.write_text(scene_source)
# Wire APNs token callbacks regardless of whether the generated Capacitor template has them.
def wire_callback(pattern, callback_name, statement, fallback):
    global source
    updated,n=re.subn(pattern,lambda m: m.group(0)+'\n        '+statement.format(arg=m.group(1)),source)
    if n==0:
        assert callback_name not in source, 'Unexpected native callback signature'
        # Put delegate selectors directly in the class, not an optional extension.
        body=fallback.removeprefix('extension AppDelegate { ').removesuffix(' }')
        updated,n=re.subn(r'(\n[ \t]*func applicationDidBecomeActive\()',lambda m:'\n    '+body+'\n'+m.group(0),source,count=1)
        assert n==1, 'Cannot add native callback inside AppDelegate'
    else:
        assert n==1
    source=updated
wire_callback(r'func application\(_ application: UIApplication,\s*didRegisterForRemoteNotificationsWithDeviceToken\s+(\w+): Data\)\s*\{','didRegisterForRemoteNotificationsWithDeviceToken','RavnNotificationsPlugin.receivedRemoteToken({arg})','extension AppDelegate { @objc func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) { RavnNotificationsPlugin.receivedRemoteToken(deviceToken) } }')
wire_callback(r'func application\(_ application: UIApplication,\s*didFailToRegisterForRemoteNotificationsWithError\s+(\w+): Error\)\s*\{','didFailToRegisterForRemoteNotificationsWithError','RavnNotificationsPlugin.failedRemoteRegistration({arg})','extension AppDelegate { @objc func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) { RavnNotificationsPlugin.failedRemoteRegistration(error) } }')
delegate.write_text(source)
with delegate.open('a') as f:
    f.write('\n'+(base/'store-billing/RavnStoreBilling.swift').read_text())
    f.write('\n'+(base/'store-billing/RavnNotifications.swift').read_text())
story=app/'Base.lproj/Main.storyboard'
import re
s=story.read_text()
s,n=re.subn(r'customClass="CAPBridgeViewController"(?: customModule="Capacitor")?', 'customClass="RavnBillingViewController" customModule="App" customModuleProvider="target"',s)
assert n==1,s
story.write_text(s)
assert 'CURRENT_PROJECT_VERSION = 27;' in (base/'ios/App/App.xcodeproj/project.pbxproj').read_text()

