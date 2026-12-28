# Ravnsouth UI hotfix procedure (schema 1)

The approved Tag Challenge layout is bundled: below-video tagged handles and an accessible 44px glass fist above Reps. The default settings below deliberately leave that layout unchanged.

Public read-only data: https://ravnsouth.com/ui-patch-v1.json. The bundled reader requests this fixed HTTPS endpoint when the app opens, on foreground/focus (30s throttle) and every five visible minutes. No account data or auth tokens are sent by the web reader. Native HTTPS uses only the existing Capacitor HTTP bridge for this fixed endpoint; no global HTTP interception. No downloaded code, arbitrary CSS/HTML, URLs, or access control. The new app builds must go through the stores before they can consume this data.

Allowed controls per platform (web, ios, android):
- tagSpacing: standard / compact / relaxed
- tagFist: standard / large
- tagGlass: standard / soft

Every platform and key is required. Unknown keys, unknown values, malformed JSON, wrong schema, non-200 responses or wrong native endpoint are ignored. Each launch begins with bundled standard settings; on failure, keep the last validated settings in the current session. No persistent override. An explicit all-standard config rolls back adjustments. Never increase the scope of schema 1 by changing remote data.

For a patch: create a branch, change only the intended platform's values, run node --test tests/ui-patch-v1.cjs and test Tag Challenge plus normal Reels on small/large screens, then merge to main and deploy the existing static service. Verify the exact public JSON; test real devices when available. Roll back by restoring the known-good JSON and redeploying. Never include secrets, user information or payment logic.

Backend bugs use verified server-side changes; unsupported UI changes, executable JS/CSS updates, native features, payments or auth require a normal store release. Keep iOS and Android builds separate. Store review is not bypassed.
