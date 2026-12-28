# Ravnsouth ios 1.0.10 build 26

Separate store candidate from the existing Tag Challenge build 25. Web snapshot 5513c711e8607410a865c64274936ce53dd70796. Adds the approved data-only visual settings reader; approved Tag Challenge layout unchanged; no change to billing, auth, notifications, permissions or native feature implementations. This requires the normal store release before remote settings are supported. Test only until device verification. See main UI-PATCHES.md for the bounded settings and rollback procedure.

Expanded schema 2 covers safe Tag Challenge adjustments, notification count tones, navigation glass brightness, People directory spacing, compact reel controls and feed text. All default to standard.

Comprehensive schema 3 includes validated static PNG icon artwork, bubble shell/shape, counter sizes, card corners/rims, presence glow, feed/media spacing and one duplicate Journal shortcut. Defaults preserve the existing design. New features and essential-control removal still require normal signed release.

## iOS 1.0.10 build 27 subscription recovery candidate

Based on the submitted build 26 branch. Removes the Restore Purchases and Refresh membership controls from the plan comparison page. The explicit recovery mechanism moves to Ravnsouth Account settings > Subscriptions, next to Apple's native subscription management sheet. StoreKit current entitlements are reconciled silently on ordinary signed-in refreshes; manual pull remains a read-only status refresh. Genuine StoreKit prices are kept separate from backend readiness. No Stripe fallback, price changes, production verification flag change, Android change, or App Review submission. Production billing remains blocked pending completed Apple metadata, approval, and end-to-end entitlement checks.