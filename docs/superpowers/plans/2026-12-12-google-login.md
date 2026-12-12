# Google login implementation plan

**Goal:** Separate Google authentication from FoodSaver profile connection and retain actionable backend diagnostics.

**Architecture:** Keep Firebase as the identity provider and the existing Supabase RPC as the account boundary. Never bypass authentication or create substitute profiles when the backend is unavailable.

**Tech Stack:** React, Firebase Auth, Supabase JS, node:test.

1. Confirm project availability and inspect the account RPC where accessible. The configured project is INACTIVE; restoring it is blocked by the owner's active free project limit. No schema changes are justified without access.
2. Add `src/services/loginErrors.ts` with stage-specific user messages and allowlisted diagnostic fields (`code`, `message`, `details`, `hint`). Cover plain Supabase errors, network failures, and Firebase popup errors in `loginErrors.test.ts`.
3. Update `src/FirebaseAccountApp.tsx` so Google popup failures and account resolution failures use separate handlers. Use the same account handler for session restoration, retry, and profile setup. Retain the Firebase identity for retry.
4. Run focused tests, TypeScript, production build, and browser scenarios for failed and successful account resolution. Resume live verification once the project is ACTIVE_HEALTHY; inspect the account RPC and integration before claiming end-to-end success.
