# Live food-sharing experience implementation plan

**Goal:** Implement the full pasted map and realtime upgrade request, preserving authorization and donor-provided food information.

**Architecture:** Add a minimal RLS-protected invalidation table to Realtime rather than publishing raw messages, OTPs, addresses, or tracking rows. Clients re-fetch existing authorization-checked RPC projections when invalidated. Add private preference, disclosure, read-marker, and arrival storage with narrow public RPC wrappers.

**Tech stack:** React/TypeScript, Leaflet, Supabase PostgreSQL/Realtime, Playwright, PGlite; local QR encoding.

## Requirements and verification

- Remove only Leaflet's prefix; keep linked OpenStreetMap attribution. Verify rendered map.
- Live listing insert/update/claim invalidation, reconnect refresh and offline fallback; preserve atomic server claim checks. Verify events and browser refresh.
- Empty-state 15 km expansion and nearby alerts; live expiry badges on cards and map pins. Verify radius and clock.
- Active pickup map by default, pickup pin and opt-in live position; on-my-way/arrival actions, donor notifications, six-digit QR and immediate verified feedback. Verify participant-only RPCs and UI transitions.
- Separate conversation inbox with participant names, preview, timestamp, read markers and navigation unread count; streaming chat and three quick replies. Verify read authorization and incoming events.
- Live request stepper and unread notification bell; saved vegetarian/nut-free/radius preferences in Account; exclude unknown declarations and generate matching nearby notifications server-side. Verify preference isolation and distance/disclosure matching.

## Work

1. Inspect hosted functions/schema/publication and document changes; no incomplete baseline migration is applied.
2. Implement additive SQL in `migrations/review/live_experience.sql`, validate against local fixtures including unauthorized access, then deploy only this feature migration and verify hosted policy/publication/function definitions.
3. Add shared realtime lifecycle handling, discovery preference/disclosure helpers and expiry formatting; test cleanup, fallback, filtering and reconnect.
4. Update listings/maps, donor declarations, Account preferences, inbox/chat, request progress, pickups/QR and header badges using the existing design tokens.
5. Run meaningful SQL/service tests, TypeScript and production build; exercise desktop/mobile browser flows and two-client hosted realtime using rollback or isolated test records. Inspect rendered output and audit each requirement before marking complete.
