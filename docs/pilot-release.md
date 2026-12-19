# Safe pickup pilot

The practice handover at `/?practice=pickup` uses fictional data and runs entirely in the browser. Use it to rehearse donor approval and verification while live collection remains under review.

## Staging

Use the npm lockfile. Run `npm ci`, `npm run lint`, `npm test` and `npm run build`. The test suite builds disposable PostgreSQL fixtures with PGlite. It exercises competing requests, deadline checks, publication rollback and restoration of a synthetic approved pickup.

Before applying SQL to a hosted project, capture a schema-only baseline with roles, grants, extensions and RPC signatures. Recreate it twice in isolation. Compare the restored catalog and row counts, then record recovery time and data age against the operator's limits. The synthetic test covers a subset of the application schema.

On the reconciled staging baseline, apply the listing safety contract, live experience and its claim-lock revision before the pilot contracts. Review the following changes together in a transaction:

- `scripts/coarse_listing_location.sql` provides the versioned discovery RPC and the legacy coarse listing implementation.
- `migrations/review/pilot_pickup_privacy.sql` limits access to the active meeting point and suspends device tracking.
- `migrations/review/pilot_contracts.sql` checks persisted declarations before publication commits and exposes supported actions.

Check every externally callable legacy endpoint with unrelated, pending, approved and former participants. Confirm access ends at closure and expiry. Check both authentication providers with consented staging accounts. Exercise simultaneous approvals on separate connections. The browser closes versioned discovery, pickup reads and publication when a contract is missing.

## Operator handoff

Set `VITE_SAFETY_EMAIL` to a monitored mailbox. Send a fictional message report, have the primary responder acknowledge its request and message identifiers, and repeat with the backup. Record the response time and disposition. Keep the cohort closed until this drill, a hosted restore and the local food safety review pass.

For Supabase email accounts, allowlist the same-origin `/?account=reset` callback and verify delivery, expiration and password change before setting `VITE_EMAIL_RECOVERY_ENABLED=true`. The Firebase build uses its Google sign-in flow.

Measure verified on-time collections per eligible published offer. Record no-shows and support minutes without collecting coordinates in analytics. Reconsider guest discovery, media uploads and courier rollout after the pilot produces evidence for them.
