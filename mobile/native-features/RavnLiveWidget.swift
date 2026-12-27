import ActivityKit
import WidgetKit
import SwiftUI

@available(iOSApplicationExtension 16.2, *)
struct RavnLiveWidget: Widget {
    private let plum = Color(red: 0.14, green: 0.06, blue: 0.20)
    private let lilac = Color(red: 0.86, green: 0.73, blue: 0.96)
    private func label(_ context: ActivityViewContext<RavnActivityAttributes>) -> String {
        context.attributes.kind == "arena" ? "ARENA · TAG CHALLENGE" : "TRAINING SESSION"
    }
    private func icon(_ context: ActivityViewContext<RavnActivityAttributes>) -> String {
        context.attributes.kind == "arena" ? "bolt.fill" : "dumbbell.fill"
    }
    private func timer(_ context: ActivityViewContext<RavnActivityAttributes>) -> some View {
        Text(timerInterval: context.state.startedAt...context.state.endsAt,
             countsDown: context.attributes.kind == "arena", showsHours: true)
            .monospacedDigit().foregroundStyle(lilac)
    }
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RavnActivityAttributes.self) { context in
            HStack(spacing: 14) {
                Image(systemName: icon(context)).font(.title2).foregroundStyle(lilac)
                VStack(alignment: .leading, spacing: 4) {
                    Text("RAVNSOUTH").font(.caption2.weight(.semibold)).foregroundStyle(lilac)
                    Text(label(context)).font(.caption.weight(.semibold)).foregroundStyle(.white)
                    Text(context.attributes.kind == "arena" ? "Time remaining" : "Elapsed time").font(.caption2).foregroundStyle(.white.opacity(0.7))
                }
                Spacer(minLength: 8)
                timer(context).font(.title2.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7)
            }.padding(14).activityBackgroundTint(plum).activitySystemActionForegroundColor(lilac)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: icon(context)).foregroundStyle(lilac)
                }
                DynamicIslandExpandedRegion(.trailing) { timer(context).font(.headline) }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(label(context)).font(.caption.weight(.medium)).foregroundStyle(.white)
                }
            } compactLeading: {
                Image(systemName: icon(context)).foregroundStyle(lilac)
            } compactTrailing: {
                timer(context).font(.caption2).lineLimit(1).frame(maxWidth: 56)
            } minimal: {
                Image(systemName: icon(context)).foregroundStyle(lilac)
            }.keylineTint(lilac)
        }
    }
}
@available(iOSApplicationExtension 16.2, *)
@main
struct RavnsouthLiveWidgets: WidgetBundle {
    var body: some Widget { RavnLiveWidget() }
}
