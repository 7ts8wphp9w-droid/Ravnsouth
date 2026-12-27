"""Prototype native features after the normal iOS-only assembly, before simulator build."""
from pathlib import Path
import shutil, plistlib, subprocess
base=Path(__file__).resolve().parent
app=base.parent/'ios/App'
features=app/'RavnsouthNativeFeatures';features.mkdir(exist_ok=False)
for file in ('RavnNativeFeatures.swift','RavnActivityAttributes.swift'):
    shutil.copyfile(base/file,features/file)
widget=app/'RavnsouthLiveActivities';widget.mkdir(exist_ok=False)
shutil.copyfile(base/'RavnLiveWidget.swift',widget/'RavnLiveWidget.swift')
(widget/'Info.plist').write_bytes(plistlib.dumps({'CFBundleDisplayName':'Ravnsouth Live Activities','CFBundleName':'$(PRODUCT_NAME)','CFBundleInfoDictionaryVersion':'6.0','CFBundleDevelopmentRegion':'$(DEVELOPMENT_LANGUAGE)','CFBundleIdentifier':'$(PRODUCT_BUNDLE_IDENTIFIER)','CFBundleExecutable':'$(EXECUTABLE_NAME)','CFBundlePackageType':'XPC!','CFBundleShortVersionString':'$(MARKETING_VERSION)','CFBundleVersion':'$(CURRENT_PROJECT_VERSION)','NSExtension':{'NSExtensionPointIdentifier':'com.apple.widgetkit-extension'}}))
p=app/'App/Info.plist';data=plistlib.loads(p.read_bytes());data['NSSupportsLiveActivities']=True
data['BGTaskSchedulerPermittedIdentifiers']=list(dict.fromkeys(data.get('BGTaskSchedulerPermittedIdentifiers',[])+['com.ravnsouth.repbook.refresh']))
data['UIBackgroundModes']=list(dict.fromkeys(data.get('UIBackgroundModes',[])+['fetch']))
for key in ('NSCameraUsageDescription','NSMicrophoneUsageDescription','NSPhotoLibraryUsageDescription'):
    assert data.get(key),key
p.write_bytes(plistlib.dumps(data,sort_keys=False))
p=app/'App/AppDelegate.swift';source=p.read_text();old='        RavnNotificationsPlugin.installActivationObserver()'
assert source.count(old)==2 or source.count(old)==1,'Unexpected activation wiring'
source=source.replace(old,old+'\n        RavnBackgroundRefresh.install()',1)
old='        bridge?.registerPluginInstance(RavnNotificationsPlugin())';assert source.count(old)==1
source=source.replace(old,old+'\n        bridge?.registerPluginInstance(RavnNativeFeaturesPlugin())');p.write_text(source)
subprocess.run(['ruby',str(base/'install-widget.rb'),str(app/'App.xcodeproj')],check=True)
