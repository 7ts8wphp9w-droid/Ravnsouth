import Capacitor
import Foundation
import UIKit
import UserNotifications

// Native local activity alerts. Remote APNs delivery requires separate provider registration and server delivery.
@objc(RavnNotificationsPlugin)
public class RavnNotificationsPlugin: CAPPlugin, CAPBridgedPlugin, UNUserNotificationCenterDelegate {
    public let identifier = "RavnNotificationsPlugin"
    public let jsName = "RavnNotifications"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "alert", returnType: CAPPluginReturnPromise)
    ]
    private let prefix = "ravnsouth.local.activity."
    private weak var previousDelegate: UNUserNotificationCenterDelegate?

    override public func load() {
        let center = UNUserNotificationCenter.current()
        previousDelegate = center.delegate
        center.delegate = self
    }
    private func permission(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .authorized, .provisional, .ephemeral: return "granted"
        case .denied: return "denied"
        case .notDetermined: return "prompt"
        @unknown default: return "unknown"
        }
    }
    @objc func status(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            call.resolve(["permission": self.permission(settings.authorizationStatus)])
        }
    }
    // The operating system, not the embedded webpage, owns permission.
    // Called on activation/appearance even if the JS bridge is unavailable.
    private static var asking = false
    static func requestSystemPermissionIfNeeded() {
        DispatchQueue.main.async {
            guard UIApplication.shared.applicationState == .active, !RavnNotificationsPlugin.asking else { return }
            RavnNotificationsPlugin.asking = true
            let center = UNUserNotificationCenter.current()
            center.getNotificationSettings { settings in
                DispatchQueue.main.async {
                    guard settings.authorizationStatus == .notDetermined,
                          UIApplication.shared.applicationState == .active else {
                        RavnNotificationsPlugin.asking = false
                        #if RAVN_NOTIFICATION_PROBE
                        RavnNotificationsPlugin.offerDiagnosticIfAllowed()
                        #endif
                        return
                    }
                    center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                        DispatchQueue.main.async {
                            RavnNotificationsPlugin.asking = false
                            #if RAVN_NOTIFICATION_PROBE
                            if granted { RavnNotificationsPlugin.offerDiagnosticIfAllowed() }
                            #endif
                        }
                    }
                }
            }
        }
    }

    #if RAVN_NOTIFICATION_PROBE
    // Only compiled into the isolated TestFlight diagnostic build, never the
    // public release candidate. A user must explicitly schedule the test.
    private static var diagnosticOffered = false
    private static func offerDiagnosticIfAllowed() {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            guard settings.authorizationStatus == .authorized ||
                  settings.authorizationStatus == .provisional else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) {
                guard UIApplication.shared.applicationState == .active,
                      !RavnNotificationsPlugin.diagnosticOffered else { return }
                let windows = UIApplication.shared.connectedScenes
                    .compactMap { $0 as? UIWindowScene }
                    .filter { $0.activationState == .foregroundActive }
                    .flatMap { $0.windows }
                guard let root = windows.first(where: { $0.isKeyWindow })?.rootViewController,
                      root.viewIfLoaded?.window != nil,
                      root.presentedViewController == nil else { return }
                RavnNotificationsPlugin.diagnosticOffered = true
                let dialog = UIAlertController(
                    title: "iPhone notification test",
                    message: "Schedule one real iOS notification for 20 seconds from now. Tap Schedule test, then return to the Home Screen and lock your iPhone. This verifies device alerts, not remote push.",
                    preferredStyle: .alert
                )
                dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel))
                dialog.addAction(UIAlertAction(title: "Schedule test", style: .default) { _ in
                    let content = UNMutableNotificationContent()
                    content.title = "Ravnsouth notification test"
                    content.body = "This is a test of your iPhone notification alerts."
                    content.sound = .default
                    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 20, repeats: false)
                    let request = UNNotificationRequest(identifier: "ravnsouth.local.activity.diagnostic", content: content, trigger: trigger)
                    UNUserNotificationCenter.current().add(request) { error in
                        guard error != nil else { return }
                        DispatchQueue.main.async {
                            let failure = UIAlertController(title: "Test was not scheduled", message: "Check iPhone notification permissions and try again after reopening Ravnsouth.", preferredStyle: .alert)
                            failure.addAction(UIAlertAction(title: "OK", style: .default))
                            if root.presentedViewController == nil { root.present(failure, animated: true) }
                        }
                    }
                })
                root.present(dialog, animated: true)
            }
        }
    }
    #endif
    @objc func alert(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            guard self.permission(settings.authorizationStatus) == "granted" else { call.reject("Notifications not allowed"); return }
            let content = UNMutableNotificationContent()
            content.title = "Ravnsouth"
            content.body = "You have new activity. Open Ravnsouth to see it."
            content.sound = .default
            // Generic message, no member content or identifiers on the lock screen.
            let request = UNNotificationRequest(identifier: self.prefix + UUID().uuidString, content: content, trigger: nil)
            center.add(request) { error in
                if error != nil { call.reject("Unable to show alert") } else { call.resolve() }
            }
        }
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                       withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if notification.request.identifier.hasPrefix(prefix) { completionHandler([.banner, .list, .sound]); return }
        if previousDelegate?.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler) == nil { completionHandler([]) }
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                       withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.notification.request.identifier.hasPrefix(prefix) { completionHandler(); return }
        if previousDelegate?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler) == nil { completionHandler() }
    }
}
