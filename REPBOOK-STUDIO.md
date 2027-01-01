# Repbook Studio — feature preview, not a production release

## Phase 1: built-in, local-only Reel editing

The Studio opens from a new Reel, Reel Challenge or Tag Challenge composer. Existing photo/video upload, challenge rules, captions, tags, session and storage validation stay in the normal composer. No new database schema, backend service, deployment, paid SDK or licence is required by this preview.

- Add, trim, reorder and remove up to 10 local clips or photos; 60-second portrait timeline.
- AutoCut distributes the chosen length over clips and approximately synchronises feasible boundaries to the beat phase of a selected audio section, including loop resets. Includes manual BPM and first-beat offset, a visual cut strip, and Undo AutoCut.
- One editable text overlay with font, colour, position, size, in/out times and animation; filters and cut/fade transitions.
- Optional user-supplied audio with permission confirmation; local waveform, precise start/end selection, selected-section audition, looping, fade in/out, and audio/original sound volume controls. The output uses a shared audio clock for timing and compression for mixed sound. The files never leave the device during editing.
- Preview and export a playable 720 x 1280 video on browsers supporting Canvas capture, MediaRecorder and Web Audio. Existing media MIME, duration and 25 MB limits are checked again by the composer. Posting remains a separate explicit action.
- Existing Reel upload remains available if Studio export isn't supported. Native iOS and Android WebView testing is mandatory before broad release. Keep the feature branch private from the current release pipeline; no merge or deployment until approval.

The browser recording pipeline exports in real time. AutoCut is heuristic, not scene-detection AI, and timing can vary by device. The beat grid is an estimate, not a guarantee that all boundaries can align; clip availability, trim offsets and the chosen total can constrain the result. Do not market advanced AI editing until it has been validated on supported devices.

## Phase 2: licensed audio

There is deliberately no bundled third-party catalogue or unlicensed music in the preview. Obtain a written integration and UGC synchronisation licence before enabling any catalogue; retail subscriptions or platform-only licences are insufficient. Ask any provider (Soundstripe, MassiveMusic or other rights-aware platform provider) for:
- UK and intended international markets (territory-by-territory rights), catalogue size, preview and trim rights, personal and commercial/creator posts, embedded distribution and external sharing policy.
- Licence fees, usage reporting, revenue/royalty obligations, content expiry/revocation, claims and takedown process.
- API access and secure signed media delivery, explicit-content filtering, search, track metadata, artist credits, clips, usage events and renewal.
- Ownership/control of the audio catalogue, permitted client-side analysis and processing, caching restrictions, copyright fingerprinting or other upload checks. Platform should log attribution and licensing events and remove/disable expired tracks per contract.

Do not expose provider credentials to browsers, store/rehost raw tracks without permission, or pass a licensed preview URL to an unrestricted public endpoint. A future catalogue integration requires backend authorization and rights enforcement. Automatic speech captions, multi-layer text, more advanced scene-aware beat cutting, templates and native rendering remain future work.

## Validation

Run:
```
node --test tests/repbook-studio-unit.cjs
node tests/repbook-studio-browser.cjs
node tests/repbook-studio-edge-browser.cjs
```

The unit suite includes 5,000 seeded AutoCut scenarios and fractional BPM/phase checks at 12 tempos. Browser tests use synthetic images, non-musical calibration signals and a generated source video to measure soundtrack isolation, original audio mixing, looping, fades, video-to-photo cuts, cancellation/retry, input recovery and responsive layout; it does not access Supabase or post to Repbook. Also perform physical-device testing on iOS and Android for media permissions, audio, screen-size layout, video file integrity, original upload, Reel Challenge and Tag Challenge reply, and interruptions. Never submit app releases as part of this isolated preview.
