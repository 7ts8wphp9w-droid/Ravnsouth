"""Inject an opt-in runtime bridge probe into the generated simulator app only."""
from pathlib import Path
p=Path(__file__).resolve().parent.parent/'ios/App/App/AppDelegate.swift'
s="import WebKit\n"+p.read_text()
anchor='        RavnNotificationsPlugin.requestSystemPermissionIfNeeded()\n    }\n}'
# Target the actual custom view controller, not an app lifecycle method.
i=s.index('@objc(RavnBillingViewController)')
j=s.index(anchor,i)
s=s[:j]+s[j:].replace(anchor,'''        RavnNotificationsPlugin.requestSystemPermissionIfNeeded()
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.arguments.contains("--ravn-bridge-probe") {
            runBridgeProbe()
        }
        #endif
    }
    #if targetEnvironment(simulator)
    private var probeAttempts = 0
    private func runBridgeProbe() {
        guard probeAttempts < 50, let web = webView else { return }
        probeAttempts += 1
        let js = """
        (function () {
          if (!window.iosNotifications || !window.Capacitor || !window.ravnNativeFeatures) return "waiting";
          if (!window.__ravnBridgeProbeStarted) {
            window.__ravnBridgeProbeStarted = true;
            (async () => {
              try {
                const permission = await window.iosNotifications.refresh();
                const cap = window.Capacitor;
                const p = cap.Plugins?.RavnNativeFeatures;
                const native = typeof p?.liveStatus === "function"
                  ? await p.liveStatus({owner:"11111111-1111-1111-1111-111111111111"})
                  : await cap.nativePromise("RavnNativeFeatures","liveStatus",{owner:"11111111-1111-1111-1111-111111111111"});
                const billing = cap.isPluginAvailable("RavnStoreBilling");
                window.__ravnBridgeProbeResult = (["granted","denied","prompt"].includes(permission) && native.supported === true && billing) ? "pass" : "fail";
              } catch (_) { window.__ravnBridgeProbeResult = "fail"; }
            })();
          }
          return window.__ravnBridgeProbeResult || "waiting";
        })()
        """
        web.evaluateJavaScript(js) { value, _ in
            if let result = value as? String, result == "pass" || result == "fail" {
                UserDefaults.standard.set(result, forKey: "RavnSimulatorBridgeProbe")
                UserDefaults.standard.synchronize()
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.runBridgeProbe() }
            }
        }
    }
    #endif
}''',1)
p.write_text(s)
