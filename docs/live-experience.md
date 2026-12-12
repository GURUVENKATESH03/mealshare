# Live experience implementation and deployment

## Ready in the workspace

- Leaflet's prefix is removed while linked OpenStreetMap attribution remains.
- A shared Realtime channel invalidates authorized RPC projections for listings, requests, pickups, inbox, notifications, and discovery preferences. Reconnection/focus refresh and a 30-second reconciliation timer recover missed events. Sign-out removes the channel.
- Discovery offers expiry countdowns on cards and map pins, a 15 km expansion when the current radius is narrower, and opt-in nearby inbox alerts.
- Messages has its own participant-named inbox, last-message previews, timestamps, unread counts, streaming chat, and quick replies.
- Active pickup maps open automatically with pickup pins and fresh shared positions. Live location remains opt-in. Existing start-pickup behavior is exposed as “On my way”; arrival is idempotent and notifies the donor. QR codes contain only the existing six-digit code and are encoded locally.
- Request progress reflects approval, travel, and collection. Header badges show unread messages and notifications.
- Receivers can save vegetarian/no-nuts declaration filters and alert radius. Only explicit donor declarations match. Unknown declarations are excluded; they are never inferred from descriptions. Donors can provide declarations when publishing; editing the title/description clears stale declarations.

## Hosted deployment

The Supabase project was confirmed `ACTIVE_HEALTHY` on 12 December 2026. Before deployment, existing RPC definitions, schema, and Realtime publication were inspected; no tables were published to `supabase_realtime`.

After explicit user approval, the following targeted migrations were applied successfully to project `bapmpayrabbdmnijglqz`:

| Version | Migration |
| --- | --- |
| `20261212105502` | `mealshare_live_experience` |
| `20261212110036` | `mealshare_live_location_clear` |
| `20261212110711` | `mealshare_live_claim_lock` |

The second migration supplies the previously missing location-clear RPC, so stopping location sharing removes the saved position. It permits only the current pickup holder to clear that pickup's location. No incomplete baseline migration was applied.

The deployment artifacts are [live_experience.sql](../migrations/review/live_experience.sql), [live_location_clear.sql](../migrations/review/live_location_clear.sql), and [live_claim_lock.sql](../migrations/review/live_claim_lock.sql). These are targeted feature migrations for the existing schema, not the incomplete database baseline described in `supabase/README.md`.

It adds:

| Object | Purpose |
| --- | --- |
| `public.mealshare_live_signals` | RLS-protected invalidations containing only topic, recipient, and version |
| Private preference/disclosure tables | Receiver-owned alert settings and donor-declared dietary information |
| Private read-marker/arrival tables | Per-participant unread counts and idempotent pickup arrival |
| Narrow RPC wrappers | Validated reads and writes using existing identity mapping and account checks |
| Change triggers | Invalidate participant data and generate matching-food, chat, and arrival notifications |

Raw business tables are not published. Existing authentication and donor approval/claim functions remain authoritative. A database trigger locks the donation row before a first request is inserted, rejecting another pending/approved request across every API entry point. Live discovery excludes pending/approved requests immediately; cancellation or rejection releases the listing. Existing historical competing requests are not altered by this migration; the donor approval transaction continues to select one and reject competing requests safely.

For compatibility with environments that have not deployed the migrations, the frontend falls back to existing listing, claim, and pickup RPCs only on `PGRST202` (missing new RPC). Publishing with explicit dietary declarations does not fall back and discard those declarations.

## Verification

```bash
npm test
npm run lint
npm run build
node tests/browser/live-experience-qa.cjs
node tests/browser/run-qa.cjs manual-qa.cjs layout-qa.cjs
```

The live-experience browser suite covers desktop/mobile, incoming listing changes and claimed-item removal, attribution, expiry labels, radius expansion, opt-in alerts, inbox/chat/quick replies, progress, pickup map/arrival/verification, preferences, unknown-declaration exclusion, reconnection refresh, one shared channel, and channel removal on sign-out.

Local SQL tests cover identity/participant isolation, RLS, inability to forge invalidations, unread-message races, matching alerts by distance and explicit declarations, and idempotent arrival. These are fixture tests, not hosted integration evidence.

Hosted verification used four temporary identities (donor, receiver, outsider, courier), real Supabase Auth sessions, public RPCs, and Realtime subscriptions. Two browser sessions exercised the actual frontend against the hosted database without mocked business responses. The test covers listing/nearby notifications, requests/approval, two simultaneous receivers competing for one listing, cancellation releasing the lock, live chat/read markers, outsider isolation, location sharing/clearing, idempotent arrival, instant handover confirmation, courier collection, and one-tap pickup start from Live Tracking.

Firebase claim compatibility was tested at the SQL authorization boundary in a rolled-back transaction. This verifies identity mapping and the new RPCs; it does not automate a real Google account popup.

Supabase security, performance, and health checks completed with no issues. Publication membership and RLS/ACLs were inspected. The hosted verification removes its temporary test accounts, sessions, and application records; cleanup was confirmed by database queries.

To deliberately rerun hosted verification from PowerShell (requires authorized database credentials in `.env.local`):

```powershell
$env:MEALSHARE_HOSTED_QA='1'
node tests/browser/hosted-live-qa.mjs
```

The current frontend source and production build include these changes. This task applied backend migrations and verified the frontend locally; it did not publish a new frontend hosting deployment.

Screenshots from controlled UI checks are written under `artifacts/live-experience/`.

## Latest local results

- All 64 automated tests passed.
- TypeScript checking and production build passed; Vite retains its large-bundle advisory.
- Desktop and mobile live-experience scenarios passed, including sign-out cleanup and reconnection.
- The generated handover PNG decoded to exactly `123456` using an independent QR decoder.
- The general browser regression suite passed.
- All 56 layout cases (eight screens across seven viewport widths) passed without unexpected browser errors or horizontal overflow.
- Desktop and mobile chat screenshots were visually inspected.

Hosted results are recorded separately in `artifacts/hosted-live-qa/results.json`, with real-browser screenshots in that directory. All ten hosted scenarios passed, including real event delivery, concurrent request arbitration, and participant/outsider isolation.

## Requirement audit

| Requirement | Evidence |
| --- | --- |
| Remove Leaflet label, retain map credit | Rendered desktop/mobile attribution assertions; `ListingMap.tsx` |
| Live feed and claim locks | Real subscriptions, insert/approval events, simultaneous-request test and cancellation release |
| Expand empty discovery to 15 km and nearby alerts | Controlled desktop/mobile actions; real radius/declaration notification checks |
| Card and map-pin countdowns | Expiry unit tests and browser assertions; countdown-driven map tooltips |
| Default active pickup map and live position | Browser region assertions; real location update and holder-only clear RPC checks |
| On-my-way and arrival actions | Actual Live Tracking browser start; idempotent donor-arrival notification checks |
| QR plus code and instant confirmation | Independent QR decode; two-browser verification event and confirmation screenshot |
| Inbox names, previews, timestamps and unread badge | Real inbox projection/read-marker assertions, browser inbox/chat screens and header badge |
| Streaming messages and three quick replies | Two real browser sessions exchanging a quick reply without reload; controlled incoming-message tests |
| Live request progress and notification count | Realtime activity/notification tests, `RequestProgress.tsx`, and browser notification badge |
| Saved dietary preferences, radius and alerts | Preference save UI; SQL isolation/unknown-declaration tests; actual matching-food notifications |
| Cleanup and security checks | Zero remaining QA accounts/profiles/listings; complete Supabase advisors with no issues |
