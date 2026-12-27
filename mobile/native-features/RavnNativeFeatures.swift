import Capacitor
import ActivityKit
import CryptoKit
import Foundation
import UIKit
import BackgroundTasks
import Security

@available(iOS 16.2, *)
private enum RavnActivityController {
    static func binding(_ account: String) -> String {
        SHA256.hash(data: Data(account.utf8)).map { String(format: "%02x", $0) }.joined()
    }
    static func active(_ owner: String) async -> [Activity<RavnActivityAttributes>] {
        let key = binding(owner)
        for activity in Activity<RavnActivityAttributes>.activities where activity.attributes.accountBinding != key || activity.content.state.endsAt <= Date() {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        return Activity<RavnActivityAttributes>.activities.filter { $0.attributes.accountBinding == key && $0.content.state.endsAt > Date() }
    }
    static func stopAll() async {
        for activity in Activity<RavnActivityAttributes>.activities { await activity.end(nil, dismissalPolicy: .immediate) }
    }
}

@objc(RavnNativeFeaturesPlugin)
public class RavnNativeFeaturesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RavnNativeFeaturesPlugin"
    public let jsName = "RavnNativeFeatures"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "liveStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configureRefresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]
    private func validOwner(_ call: CAPPluginCall) -> String? {
        guard let owner=call.getString("owner"), UUID(uuidString: owner) != nil else { return nil }
        return owner.lowercased()
    }
    @objc func liveStatus(_ call: CAPPluginCall) {
        guard let owner=validOwner(call), #available(iOS 16.2, *) else { call.resolve(["supported": false]); return }
        Task { @MainActor in
            let activities=await RavnActivityController.active(owner)
            call.resolve(["supported": true,"enabled": ActivityAuthorizationInfo().areActivitiesEnabled,
                "activities": activities.map { activity -> [String:Any] in ["kind": activity.attributes.kind,"reference": activity.attributes.reference,"startedAt": activity.content.state.startedAt.timeIntervalSince1970*1000,"endsAt": activity.content.state.endsAt.timeIntervalSince1970*1000] }])
        }
    }
    @objc func startLive(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let owner=validOwner(call), let kind=call.getString("kind"), ["arena","training"].contains(kind), let reference=call.getString("reference"), reference.count<=120 else { call.reject("Live Activities unavailable"); return }
        Task { @MainActor in
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.reject("Live Activities are disabled in iPhone Settings"); return }
            let now=Date()
            let end:Date
            if kind=="arena" {
                guard UUID(uuidString:reference) != nil, let ms=call.getDouble("end"), ms.isFinite else { call.reject("Invalid challenge"); return }
                end=Date(timeIntervalSince1970:ms/1000)
                guard end>now, end.timeIntervalSince(now)<=8*3600 else { call.reject("Track an Arena challenge during its final eight hours"); return }
            } else { end=now.addingTimeInterval(8*3600) }
            do {
                for activity in await RavnActivityController.active(owner) where activity.attributes.kind==kind {
                    await activity.end(nil,dismissalPolicy:.immediate)
                }
                let attributes=RavnActivityAttributes(kind:kind,reference:reference,accountBinding:RavnActivityController.binding(owner))
                let content=ActivityContent(state:RavnActivityAttributes.ContentState(startedAt:now,endsAt:end),staleDate:end)
                _ = try Activity.request(attributes:attributes,content:content,pushType:nil)
                call.resolve(["started":true])
            } catch { call.reject("Unable to start Live Activity") }
        }
    }
    @objc func endLive(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let owner=validOwner(call),let kind=call.getString("kind"),["arena","training"].contains(kind) else { call.resolve(); return }
        Task { @MainActor in
            for activity in await RavnActivityController.active(owner) where activity.attributes.kind==kind {
                await activity.end(nil,dismissalPolicy:.immediate)
            }
            call.resolve()
        }
    }
    @objc func updateLive(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *), let owner=validOwner(call), let reference=call.getString("reference"), let ms=call.getDouble("end"), ms.isFinite else { call.resolve(); return }
        let end=Date(timeIntervalSince1970:ms/1000)
        guard end>Date(),end.timeIntervalSince(Date())<=8*3600 else { call.reject("Challenge tracking deadline unavailable");return }
        Task { @MainActor in
            for activity in await RavnActivityController.active(owner) where activity.attributes.kind=="arena" && activity.attributes.reference==reference {
                let start=min(activity.content.state.startedAt,Date())
                await activity.update(ActivityContent(state:RavnActivityAttributes.ContentState(startedAt:start,endsAt:end),staleDate:end))
            }
            call.resolve()
        }
    }
    @objc func configureRefresh(_ call: CAPPluginCall) {
        guard let owner=validOwner(call),let token=call.getString("token"),token.range(of:"^[0-9a-f]{64}$",options:.regularExpression) != nil,let expires=call.getDouble("expiresAt"),expires.isFinite,expires>Date().timeIntervalSince1970*1000,expires<Date().addingTimeInterval(8*86400).timeIntervalSince1970*1000 else { call.reject("Invalid refresh grant");return }
        DispatchQueue.main.async {
            call.resolve(["configured": RavnBackgroundRefresh.configure(owner:owner, token:token, expiry:expires)])
        }
    }
    @objc func refreshStatus(_ call: CAPPluginCall) {
        guard let owner=validOwner(call) else { call.resolve(["available":false]); return }
        DispatchQueue.main.async { call.resolve(RavnBackgroundRefresh.status(owner:owner)) }
    }
    @objc func clear(_ call: CAPPluginCall) {
        Task { @MainActor in
            RavnBackgroundRefresh.clear()
            if #available(iOS 16.2, *) { await RavnActivityController.stopAll() }
            call.resolve()
        }
    }
}

// Background App Refresh is a best-effort, read-only check using a restricted, revocable grant.
// No Supabase auth token, feed text, messages, media or device token is stored for this purpose.
enum RavnBackgroundRefresh {
    static let identifier = "com.ravnsouth.repbook.refresh"
    private static let service = "com.ravnsouth.repbook.background-refresh"
    private static let accountKey = "refresh-grant"
    private static let cacheKey = "ravnsouth.bg-summary"
    private struct Grant: Codable { let owner: String; let token: String; let expiry: Double }
    private struct Summary: Codable { let unread: Int; let latest: String? }
    private static var installed=false
    private static var observer:NSObjectProtocol?
    private static var activeRequest:URLSessionDataTask?
    private static var generation=0
    private static var query:[String:Any] {
        [kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:service,kSecAttrAccount as String:accountKey]
    }
    private static func readGrant() -> Grant? {
        var q=query;q[kSecReturnData as String]=true;q[kSecMatchLimit as String]=kSecMatchLimitOne
        var data:CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&data)==errSecSuccess,let bytes=data as? Data,let grant=try? JSONDecoder().decode(Grant.self,from:bytes),grant.expiry>Date().timeIntervalSince1970*1000 else { return nil }
        return grant
    }
    static func configure(owner:String,token:String,expiry:Double) -> Bool {
        if readGrant()?.owner != owner { clear() }
        guard let bytes=try? JSONEncoder().encode(Grant(owner:owner,token:token,expiry:expiry)) else { return false }
        let q=query
        let attributes:[String:Any]=[kSecValueData as String:bytes,kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let updated=SecItemUpdate(q as CFDictionary,attributes as CFDictionary)
        if updated != errSecSuccess {
            guard updated==errSecItemNotFound else { return false }
            var insert=q;for (k,v) in attributes { insert[k]=v }
            guard SecItemAdd(insert as CFDictionary,nil)==errSecSuccess else { return false }
        }
        schedule()
        return true
    }
    static func install() {
        guard !installed else { return }
        installed=BGTaskScheduler.shared.register(forTaskWithIdentifier:identifier,using:nil) { task in
            guard let refresh=task as? BGAppRefreshTask else { task.setTaskCompleted(success:false);return }
            DispatchQueue.main.async { run(refresh) }
        }
        observer=NotificationCenter.default.addObserver(forName:UIApplication.didEnterBackgroundNotification,object:nil,queue:.main){ _ in schedule() }
    }
    private static func schedule() {
        guard installed,UIApplication.shared.backgroundRefreshStatus == .available, readGrant() != nil else { return }
        let request=BGAppRefreshTaskRequest(identifier:identifier)
        request.earliestBeginDate=Date().addingTimeInterval(15*60)
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier:identifier)
        try? BGTaskScheduler.shared.submit(request)
    }
    static func clear() {
        generation+=1;activeRequest?.cancel();activeRequest=nil
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier:identifier)
        SecItemDelete(query as CFDictionary)
        UserDefaults.standard.removeObject(forKey:cacheKey)
    }
    static func status(owner:String)->[String:Any] {
        if let grant=readGrant(),grant.owner != owner { clear() }
        let available=UIApplication.shared.backgroundRefreshStatus == .available
        guard let grant=readGrant(),grant.owner==owner else { return ["available":available,"configured":false,"pending":false] }
        let cached=UserDefaults.standard.dictionary(forKey:cacheKey) ?? [:]
        // Foreground consumes only the summary revision, not a stale private feed.
        let pending=cached["pending"] as? Bool ?? false
        if pending { var next=cached;next["pending"]=false;UserDefaults.standard.set(next,forKey:cacheKey) }
        return ["available":available,"configured":true,"expiresAt":grant.expiry,"pending":pending,"unread":cached["unread"] as? Int ?? 0,"lastCheck":cached["checkedAt"] as? Double ?? 0]
    }
    private static func run(_ task:BGAppRefreshTask) {
        schedule()
        guard UIApplication.shared.backgroundRefreshStatus == .available,let grant=readGrant() else { task.setTaskCompleted(success:false);return }
        let ticket=generation
        var completed=false
        let finish:(Bool)->Void={ success in if !completed { completed=true;task.setTaskCompleted(success:success) } }
        task.expirationHandler={ DispatchQueue.main.async { activeRequest?.cancel();activeRequest=nil;finish(false) } }
        var request=URLRequest(url:URL(string:"https://boalacuzelujpifbbptm.supabase.co/rest/v1/rpc/ravn_background_summary")!)
        request.httpMethod="POST";request.timeoutInterval=12
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.setValue("sb_publishable_WkJOLNBIHKTrU7Jyr1aLvg_tIt1JVtI",forHTTPHeaderField:"apikey")
        request.httpBody=try? JSONEncoder().encode(["p_token":grant.token])
        let config=URLSessionConfiguration.ephemeral;config.requestCachePolicy = .reloadIgnoringLocalCacheData;config.timeoutIntervalForRequest=12;config.timeoutIntervalForResource=16
        let session=URLSession(configuration:config)
        activeRequest=session.dataTask(with:request){ data,response,_ in
            DispatchQueue.main.async {
                session.finishTasksAndInvalidate()
                guard !completed,generation==ticket,readGrant()?.owner==grant.owner,let http=response as? HTTPURLResponse,http.statusCode==200,let data=data,let summary=try? JSONDecoder().decode(Summary.self,from:data),summary.unread>=0 else { finish(false);return }
                let previous=UserDefaults.standard.dictionary(forKey:cacheKey) ?? [:]
                let latest=summary.latest ?? ""
                let changed=(previous["latest"] as? String ?? "") != latest || (previous["unread"] as? Int ?? -1) != summary.unread
                UserDefaults.standard.set(["latest":latest,"unread":summary.unread,"checkedAt":Date().timeIntervalSince1970*1000,"pending":changed || (previous["pending"] as? Bool ?? false)],forKey:cacheKey)
                activeRequest=nil;finish(true)
            }
        }
        activeRequest?.resume()
    }
}
