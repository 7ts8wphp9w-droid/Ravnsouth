import ActivityKit
import Foundation

@available(iOS 16.2, *)
struct RavnActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        let startedAt: Date
        let endsAt: Date
    }
    // Generic activity kind and opaque local reference only; never names or message content.
    let kind: String
    let reference: String
    let accountBinding: String
}
