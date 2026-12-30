# Android 1.0.10 build 20 — Wings local notification tap candidate

Isolated from the signed build 19 internal test candidate. No iOS, website, production billing, database, Play track or publishing change.

- Conversation-specific local Android notification intents; private generic text, no message body.
- Verify the authenticated recipient and refreshed authorised inbox before opening a direct or group chat.
- Never interpret a conversation ID as a member ID or create new direct conversations from an alert.
- Retain existing per-member alert setting and section counters; suppress duplicated generic Wings alerts.
- Existing regression tests plus focused browser tests using fake authenticated inbox/RPC/native bridge. Build workflow compiles an unsigned release AAB and debug APK; does not sign or upload to Play.

This does not implement remote/background push for messages received while the WebView is suspended or closed. Firebase Cloud Messaging Android app registration, secure server credentials, recipient token registration/revocation, message delivery and device-level testing remain required. Actual Google Play license-test purchase and entitlement/refund/renewal verification remains required before production billing. 
