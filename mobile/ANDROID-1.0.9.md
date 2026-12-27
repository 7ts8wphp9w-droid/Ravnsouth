# Ravnsouth Android 1.0.9 build 16 — isolated internal test candidate

Based on Android 1.0.8 build 15 (successful signed candidate) and the approved
iOS build 24 section-counter UI only. Stages the same immutable website 1.0.8
snapshot, then applies Android compatibility and section-count overlays,
and reports Android app version 1.0.9. No iOS source or web deployment changes.

- Existing login, account storage, owner directory, payment verification,
  all five Google Play products, one-time Repbook access, safe areas, Journal
  shortcut and pull-to-refresh remain.
- Central bell removed; muted counts on existing Feed, Reels, People, Profile,
  Arena challenges and Wings; individual media/chat counts, member isolation
  and scoped read acknowledgements. Uses already-deployed authenticated
  section activity and read RPCs. No change to database or customer records.
- Android device notification preferences and foreground local notifications
  remain. Remote/background push is not included: Android needs separate FCM
  configuration and a real end-to-end delivery test, not Apple's APNs.
- Package ID and existing upload key retained. CI checks and signs only with
  previously configured matching owner upload certificate.

Play Console on 27 Dec 2026 showed production build 14, version 1.0.4 and no
newer uploaded bundles. Build 16 intentionally supersedes private build 15.

Release gate: CI must succeed, AAB must be signed, upload to internal testing,
then physical Android phone/tablet checks and real Google Play license-tester
checkout, restore, cancellation and verified entitlement checks before a
production rollout. No automatic publish in CI.
