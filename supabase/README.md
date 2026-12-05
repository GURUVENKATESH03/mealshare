# Database migration work

The migration in this folder is an isolated staging candidate. This directory is **not** a complete database baseline and must not be pushed to the existing project or used to create a new environment as-is. The hosted project has historical migrations plus subsequent changes recorded in `migrations/review`.

Before applying the candidate, recover and reconcile the complete schema and migration history, rebuild an isolated Supabase environment, and test both Firebase and Supabase identity paths, role privileges, existing records, client compatibility, lifecycle transitions, and rollback. New structured safety fields are not enforced by the currently deployed database. Existing listings must not be backfilled with fabricated safety information.

The separate `scripts/coarse_listing_location.sql` candidate depends on this safety migration. It is not currently deployed. Existing listings without structured safety rows retain their existing expiry behavior; new listings get pickup-window enforcement in the candidate claim, approval, pickup-start, and cancellation functions.

The PGlite tests exercise selected SQL against minimal fixtures. They do not replace a full Supabase deployment, multi-connection concurrency tests, RLS audits, or end-to-end tests.

The role-switch migration is also a staging candidate. It has local PostgreSQL fixture coverage but has not been applied to the hosted database. After staging, deploying, and verifying it, set `VITE_ROLE_SWITCH_ENABLED=true` in the frontend build environment and redeploy to expose the account switch.
