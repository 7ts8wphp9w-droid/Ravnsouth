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

## Expanded schema 2 (build 26 onward)

The new schema uses a separate fixed public endpoint, /ui-patch-v2.json. Schema 1 remains unchanged for backward compatibility. The new reader accepts all schema 1 Tag Challenge controls plus the following independently per platform: `counterTone` (standard/muted/brighter), `glassTone` (standard/soft/brighter for existing navigation glass), `peopleSpacing` (standard/compact/relaxed), `reelControls` (standard/compact), `feedText` (standard/large). The default values are standard and do not alter existing approved styles. Settings are presentational only and cannot change counts, visibility, content, controls, access, money or feature logic. For legacy clients that consume schema 1, apply any Tag Challenge adjustments to both compatible endpoints, not new fields in v1. Test with node --test tests/ui-patch-v2.cjs and node tests/ui-appearance-layout.cjs as well as the Tag Challenge tests. Rollback restores standard values in the correct file for each platform. No remote code. Arbitrary new layouts still need a signed update.
