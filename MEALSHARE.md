# MealShare / FoodSaver

MealShare is a community surplus-food coordination app. Donors list food, receivers request it, and participants coordinate collection. The interface currently uses the name **FoodSaver**. There is no payment flow.

Live site: [mealshare-lac.vercel.app](https://mealshare-lac.vercel.app/)

## How it works

1. A user signs in and chooses an available role when setting up a new profile.
2. A donor creates a listing with a description, quantity, pickup details and donor-provided food-safety information.
3. Receivers browse listings, search or filter them, and request collection. A location can be obtained from the browser or selected on the map; the discovery location is saved on that device until cleared.
4. The donor reviews requests. Participants can use the request, messaging and pickup screens to coordinate a handover.
5. Handover codes support coordination. They do **not** certify the food's safety. Food descriptions, storage and allergen information come from donors and are not independently verified.

## Roles

| Role | Intended responsibilities |
| --- | --- |
| Donor | Publish and manage food listings, review requests and coordinate collection. |
| Receiver | Discover and request food, and coordinate collection with the donor. |
| Community courier | Accept available courier jobs and help with a pickup when the relevant backend capability is available. |
| Administrator | Review reports through the administrative workflow, where access is provisioned. |

Existing accounts have a server-stored role. Changing between donor and receiver is **not currently enabled in production**; a candidate migration exists but requires staging, deployment and verification. Never grant administrative access through a signup form.

## Main screens

- **Discover Food:** search, category and distance filters, saved listings, location selection and listing requests. Available listing summaries can be shared through the browser's share sheet or copied to the clipboard; they do not deliberately include the pickup address or coordinates. The shared link opens the app rather than a specific listing, and availability may have changed.
- **Live Map:** explore available listings on an OpenStreetMap-backed map. If browser geolocation fails, choose an area on the map or enter coordinates.
- **My Requests / Food Requests:** track receiver requests or review them as a donor.
- **My Donations:** donor listing creation and management.
- **Messages, Live Tracking and Notifications:** coordinate requests and see updates. Courier and location-sharing controls depend on the corresponding server capabilities.
- **Account:** view and edit profile information.

## Architecture

The frontend is a React and TypeScript single-page application built with Vite and Tailwind CSS. Firebase Authentication supplies Google sign-in for the configured production build. The Supabase client sends the Firebase identity token to the database API; Postgres RPC functions validate the caller and enforce role and ownership rules. A separate Supabase Auth path exists in the code. Leaflet renders the maps.

```text
Browser → React/Vite UI → Firebase Authentication
                       ↘ Supabase API → Postgres RPCs and data
                       ↘ OpenStreetMap tiles → Leaflet map
```

Public browser configuration uses `VITE_` environment variables. These values are included in the client build and must never contain a Supabase service-role key, database password, Firebase service-account key or other secret. See `.env.example` for variable names. Vercel environment changes require a new build.

## Run locally

Prerequisites: Node.js and npm. Use the project's existing Supabase and Firebase configuration, or an isolated environment configured for development.

```bash
npm install
```

Copy `.env.example` to `.env.local` and fill in the appropriate **public** client configuration. For Firebase sign-in, configure the Firebase Web settings and `VITE_AUTH_PROVIDER=firebase`; the Firebase project must authorize the local hostname and its Supabase identity integration must be configured.

```bash
npm run dev
```

Open the URL printed by Vite. If port 3000 is busy, Vite selects another port. Opening `tests/browser/harness.html` directly is not how to start the app: it is an automated test fixture that needs Vite and intercepted test responses.

## Checks

```bash
npm test
npm run lint
npm run build
```

The browser test uses Playwright and a local Vite server. On Windows it defaults to the standard Chrome installation path. Set `MEALSHARE_BROWSER_PATH` to another Chrome/Chromium executable if needed, and `MEALSHARE_TEST_URL` if Vite uses a different port. The role-switch scenario requires a test server started with `VITE_ROLE_SWITCH_ENABLED=true` and uses a mocked API.

```bash
npm run test:browser
node tests/browser/layout-qa.cjs
```

These tests use simulated API responses. They are not evidence that real Google sign-in, every role, or every production database transition has been tested end to end.

## Database and deployment cautions

The SQL in `supabase/migrations` is **not a complete rebuildable baseline**. The role-switch and structured-safety migrations are staging candidates, not proof that those changes are deployed. Read `supabase/README.md` before applying anything. Reconcile the existing database schema and migration history and test changes in an isolated environment before production; do not fabricate missing historical food-safety data.

The current live discovery API has previously been observed returning precise listing coordinates to signed-in users. A coarse-location candidate exists but has not been deployed or fully audited. Avoid publishing private meeting points until the server-side privacy work is complete. Review authorization, food-safety guidance and operations before treating the service as ready for real-world launch.

The GitHub `main` branch is connected to Vercel. A push can trigger a production build. Firebase Hosting configuration also exists in the repository, but the current deployment workflow uses Vercel.
