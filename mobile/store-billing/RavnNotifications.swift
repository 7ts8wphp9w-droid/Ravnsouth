import Capacitor
import Foundation
import UIKit
import UserNotifications

// Native Apple permissions, APNs registration and foreground presentation.
@objc(RavnNotificationsPlugin)
public class RavnNotificationsPlugin: CAPPlugin, CAPBridgedPlugin, UNUserNotificationCenterDelegate {
    public let identifier = "RavnNotificationsPlugin"
    public let jsName = "RavnNotifications"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remoteToken", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "alert", returnType: CAPPluginReturnPromise)
    ]
    private let prefix = "ravnsouth.local.activity."
    private weak var previousDelegate: UNUserNotificationCenterDelegate?

    override public func load() {
        let center = UNUserNotificationCenter.current()
        previousDelegate = center.delegate
        center.delegate = self
        RavnNotificationsPlugin.installActivationObserver()
        RavnNotificationsPlugin.requestSystemPermissionIfNeeded()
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
        RavnNotificationsPlugin.requestSystemPermissionIfNeeded()
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            DispatchQueue.main.async { call.resolve(["permission": self.permission(settings.authorizationStatus), "registration": RavnNotificationsPlugin.registrationStage()]) }
        }
    }
    // The operating system, not the embedded webpage, owns permission.
    // Called on activation/appearance even if the JS bridge is unavailable.
    private static var asking = false
    private static var activationObserver: NSObjectProtocol?
    // UIApplicationDelegate activation is not called on scene-based iOS applications.
    // The launch observer also works when a scene/controller is replaced.
    static func installActivationObserver() {
        DispatchQueue.main.async {
            guard activationObserver == nil else { return }
            activationObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
            ) { _ in RavnNotificationsPlugin.requestSystemPermissionIfNeeded() }
        }
    }
    private static func isForegroundActive() -> Bool {
        let app = UIApplication.shared
        return app.applicationState == .active || app.connectedScenes.contains { $0.activationState == .foregroundActive }
    }
    // Tokens are never written to disk or printed. Refresh through APNs on activation.
    private static var deviceToken: String?
    private static var registrationFailure: Int?
    private static var lastRegistrationRequest = Date.distantPast
    private static func registrationStage() -> String {
        if deviceToken != nil { return "apns_token_ready" }
        if let error = registrationFailure { return error == 3000 ? "apns_failed_entitlement" : "apns_failed_other" }
        if UIApplication.shared.isRegisteredForRemoteNotifications { return "apns_registered_no_token" }
        return lastRegistrationRequest == .distantPast ? "apns_idle" : "apns_requesting"
    }
    private static func registerForApplePush() {
        let elapsed = Date().timeIntervalSince(lastRegistrationRequest)
        guard elapsed >= (deviceToken == nil ? 8 : 60) else { return }
        lastRegistrationRequest = Date()
        registrationFailure = nil
        UIApplication.shared.registerForRemoteNotifications()
    }
    static func receivedRemoteToken(_ data: Data) {
        DispatchQueue.main.async {
            RavnNotificationsPlugin.registrationFailure = nil
            RavnNotificationsPlugin.deviceToken = data.map { String(format: "%02x", $0) }.joined()
        }
    }
    static func failedRemoteRegistration(_ error: Error) {
        let code = (error as NSError).code
        DispatchQueue.main.async { RavnNotificationsPlugin.deviceToken = nil; RavnNotificationsPlugin.registrationFailure = code }
    }
    @objc func remoteToken(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            DispatchQueue.main.async {
                guard self.permission(settings.authorizationStatus) == "granted",
                      let token = RavnNotificationsPlugin.deviceToken else {
                    if self.permission(settings.authorizationStatus) == "granted" { RavnNotificationsPlugin.registerForApplePush() }
                    call.resolve(["ready": false, "registration": RavnNotificationsPlugin.registrationStage()]); return
                }
                call.resolve(["ready": true, "token": token, "registration": "apns_token_ready"])
            }
        }
    }
    static func requestSystemPermissionIfNeeded() {
        // A scene can enter viewDidAppear before foreground activation; defer to the next active turn.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            guard RavnNotificationsPlugin.isForegroundActive(), !RavnNotificationsPlugin.asking else { return }
            RavnNotificationsPlugin.asking = true
            let center = UNUserNotificationCenter.current()
            center.getNotificationSettings { settings in
                DispatchQueue.main.async {
                    guard RavnNotificationsPlugin.isForegroundActive() else {
                        RavnNotificationsPlugin.asking = false
                        return
                    }
                    if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional || settings.authorizationStatus == .ephemeral {
                        RavnNotificationsPlugin.registerForApplePush()
                        RavnNotificationsPlugin.asking = false
                        return
                    }
                    guard settings.authorizationStatus == .notDetermined else {
                        RavnNotificationsPlugin.asking = false
                        return
                    }
                    center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                        DispatchQueue.main.async {
                            RavnNotificationsPlugin.asking = false
                            if granted { RavnNotificationsPlugin.registerForApplePush() }
                        }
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
        if notification.request.identifier.hasPrefix(prefix) || notification.request.trigger is UNPushNotificationTrigger { completionHandler([.banner, .list, .sound]); return }
        if previousDelegate?.userNotificationCenter?(center, willPresent: notification, withCompletionHandler: completionHandler) == nil { completionHandler([]) }
    }
    public func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                       withCompletionHandler completionHandler: @escaping () -> Void) {
        if response.notification.request.identifier.hasPrefix(prefix) || response.notification.request.trigger is UNPushNotificationTrigger { completionHandler(); return }
        if previousDelegate?.userNotificationCenter?(center, didReceive: response, withCompletionHandler: completionHandler) == nil { completionHandler() }
    }
}

