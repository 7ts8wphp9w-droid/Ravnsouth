# Android 1.0.13 (build 23) — website hotfixes

Based on published Android 1.0.12 (22), commit b34dd84dfac04d5bbeb0f865d45fd446d062c23a.
The Android-only overlay takes selected UI from the verified public website revision
1709c5c22bd86fc50440d90df5cee451c6c6c6f0. It retains the existing native local notification,
exact authenticated notification destinations, Feed artwork, free registration,
Google Play billing, Tag Challenge expiry, pull-to-refresh and login safeguards.

- People you may know and suggested profiles, capped, discoverable and account-filtered.
- Acknowledge only the authenticated, ready member's rendered own Profile.
- Distinct Wings invitations envelope and group people symbol.
- New private chat compose control, one-member picker, existing conversation reuse;
  Add members is group-only. Existing native notification and inbox routes preserved.

Firebase closed-app delivery is NOT included; its work stays in the separate candidate branch.

Release gate: all offline tests, staged browser mocks, manifest and bundle checks,
Android emulator smoke, verified existing upload certificate and signed AAB.
Actual signed-in physical-device and licensed Google Play payment tests remain
necessary before production review. No iOS changes or review interruption.
