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
                        return
                    }
                    center.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
                        DispatchQueue.main.async { RavnNotificationsPlugin.asking = false }
                    }
                }
            }
        }
    }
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
