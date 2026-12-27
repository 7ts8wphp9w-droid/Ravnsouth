"""Boot an iPhone simulator, launch the assembled app, check the actual native bridge."""
import json, subprocess, pathlib, plistlib, time, sys
app=pathlib.Path(sys.argv[1])
def sim(*args): return subprocess.check_output(['xcrun','simctl',*args],text=True).strip()
devices=json.loads(sim('list','devices','available','-j'))['devices']
iphones=[d for runtime,rows in devices.items() if 'iOS' in runtime for d in rows if 'iPhone' in d['name']]
assert iphones,'No available iPhone simulator'
device=next((d for d in iphones if d['state']=='Booted'),iphones[-1])
udid=device['udid']
if device['state']!='Booted': sim('boot',udid)
sim('bootstatus',udid,'-b')
sim('install',udid,str(app))
sim('launch',udid,'com.ravnsouth.repbook','--ravn-bridge-probe')
folder=pathlib.Path(sim('get_app_container',udid,'com.ravnsouth.repbook','data'))
prefs=folder/'Library/Preferences/com.ravnsouth.repbook.plist'
for attempt in range(75):
    try: result=plistlib.loads(prefs.read_bytes()).get('RavnSimulatorBridgeProbe')
    except (FileNotFoundError,ValueError): result=None
    if result=='pass':
        print('PASS: actual iPhone simulator root resolves notification status, registers StoreKit and invokes Live Activity native status from the real bundled webpage.')
        sys.exit(0)
    if result=='fail': raise SystemExit('Native JavaScript bridge probe failed')
    time.sleep(1)
raise SystemExit('Native JavaScript bridge probe timed out; no TestFlight upload')
