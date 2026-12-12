# MealShare — FoodSaver

A community food-sharing website that connects people with surplus food to people who can use it. Donors publish available food, receivers request it, and community couriers can help coordinate collection and delivery.

The project is named **MealShare**; the website currently displays the name **FoodSaver**. There is no payment flow.

## Features

- Google sign-in and account profile setup.
- Donor, receiver, and community courier roles, with a separate provisioned administrator role.
- Food listings with descriptions, quantities, expiry times, and pickup information.
- Search, category and distance filters, saved listings, and listing sharing.
- Map-based food discovery and browser location selection.
- Donor listing management and food-request review.
- Request messaging, pickup coordination, notifications, and donor feedback.
- Account editing and administrative report review.
- Responsive layouts for desktop and mobile.

Courier workflows, location sharing, and other database-backed features require the corresponding server functions. Role switching is gated by a feature flag and a database migration; it should remain disabled until that migration is deployed and verified.

## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, TypeScript |
| Development and builds | Vite 8, npm |
| Styling | Tailwind CSS 4 |
| Authentication | Firebase Authentication with Google Sign-In; an alternate Supabase Auth flow is also implemented |
| Database and API | Supabase, PostgreSQL, database RPC functions |
| Maps | Leaflet, OpenStreetMap tiles |
| Icons and animation | Lucide React, Motion |
| Automated checks | Node.js test runner, tsx, Playwright, PGlite |
| Hosting | Static production build; Firebase Hosting configuration is included |

Express and the Google Gemini SDK are also declared dependencies. They are not required to describe the primary browser-to-Supabase login and food-sharing flow.

## How the app works

1. A user signs in with Google through Firebase Authentication.
2. The frontend supplies the Firebase ID token to the Supabase client.
3. The `mealshare_firebase_account` RPC resolves the identity to an application profile.
4. A new user enters a name and selects a public role.
5. The user enters the workspace to discover food, manage donations, or coordinate pickups according to their role.

PostgreSQL functions and database authorization enforce access to application data. A successful Google login alone does not mean the FoodSaver profile connection has succeeded.

## Local setup

### Prerequisites

- A Node.js version supported by the installed Vite release and npm.
- An active Supabase project with the MealShare schema and required RPC functions.
- A Firebase Web application with Google authentication enabled when using the Firebase login flow.

### Install dependencies

From the project directory:

```bash
npm ci
```

### Configure the environment

Copy `.env.example` to `.env.local`. In PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Set the public client configuration for your environment:

```dotenv
VITE_AUTH_PROVIDER=firebase
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
VITE_FIREBASE_API_KEY=YOUR_FIREBASE_WEB_API_KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=YOUR_FIREBASE_PROJECT_ID
VITE_FIREBASE_APP_ID=YOUR_FIREBASE_WEB_APP_ID
VITE_ROLE_SWITCH_ENABLED=false
```

The example environment defaults to `VITE_AUTH_PROVIDER=supabase`; change it to `firebase` for the Google-through-Firebase flow described here. The alternate Supabase Auth flow needs its own provider configuration.

Variables starting with `VITE_` are embedded in the browser bundle. Use only public client configuration there. Database passwords, Supabase secret/service-role keys, and Firebase service-account credentials must stay out of frontend variables. `.env.local` is ignored by Git.

`GEMINI_API_KEY` and `APP_URL` in the example file relate to the original AI Studio configuration; they are not needed by the primary Firebase/Supabase login flow.

### Configure Google and Supabase authentication

For the Firebase flow:

1. Enable Google as a sign-in provider in Firebase Authentication.
2. Add the local and deployed application hostnames to Firebase's authorized domains.
3. Configure Supabase's Firebase third-party authentication integration for the same Firebase project.
4. Configure the Firebase token claims required by that integration, including the authenticated database role.
5. Ensure the database includes the account RPC, identity mapping, grants, and access policies used by this application.

The browser cannot provision backend integration settings or privileged token claims. The SQL files in this repository are not a complete database bootstrap; see the database section below.

### Start the website

```bash
npm run dev
```

Open the address printed by Vite, normally `http://localhost:3000`. If the port is occupied, Vite may select another one.

On Windows, `Start-MealShare.cmd` is an alternative launcher that opens the app on `http://127.0.0.1:5173`.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | Run TypeScript checking with `tsc --noEmit` |
| `npm test` | Run domain, service, and database fixture tests |
| `npm run build` | Generate the production website in `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run test:browser` | Run the general browser QA suite against a running development server |
| `node tests/browser/layout-qa.cjs` | Run layout browser checks |
| `node tests/browser/login-qa.cjs` | Run controlled login scenarios; starts its own local server by default |
| `node tests/browser/live-experience-qa.cjs` | Run desktop/mobile live-experience UI checks against controlled responses |
| `node tests/browser/run-qa.cjs manual-qa.cjs layout-qa.cjs` | Start a local QA server and run the general and layout suites |

Browser checks use Playwright and default to Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`. Set `MEALSHARE_BROWSER_PATH` to another Chrome/Chromium executable if necessary. Set `MEALSHARE_TEST_URL` when targeting an existing test server.

Browser QA intercepts API responses. It verifies frontend behavior without proving that real Google authentication or the hosted database works end to end.

## Project structure

```text
src/
  main.tsx                 Selects the configured authentication flow
  FirebaseAccountApp.tsx   Firebase Google login and profile setup
  AccountApp.tsx           Alternate Supabase Auth flow
  components/              Workspace screens and reusable UI
  services/                Authentication and database API clients
  domain/                  Application rules and domain tests
  db/                      Database fixture tests
tests/browser/             Browser QA scripts and fixtures
supabase/                  Candidate migrations and database guidance
migrations/review/         Records of database changes made during development
scripts/                   SQL helpers and manual-test data
docs/                      Additional project documentation
public/                    Public static assets
firebase.json              Firebase Hosting configuration
```

## Database setup and changes

Read [Supabase database guidance](supabase/README.md) and [database change records](migrations/review/README.md) before applying SQL.

The repository does **not** contain a complete, rebuildable database baseline. Candidate migrations include structured food-safety data and role switching; their presence does not establish that they are deployed. Reconcile the hosted schema and migration history and validate changes in an isolated environment before applying them to an existing project.

PGlite tests use selected SQL and minimal fixtures. They do not replace hosted authentication, RLS, concurrency, or migration verification.

## Build and hosting

```bash
npm run build
npm run preview
```

Deploy the generated `dist/` directory to a static host. Configure single-page application fallback to `index.html` and supply the public environment variables at build time. Rebuild after changing those variables.

The included `firebase.json` serves `dist/` and rewrites routes to `index.html`. Existing project documentation also describes a Vercel deployment workflow; confirm the connected project and target before publishing.

## Action notifications

User-triggered database changes show compact success or error toasts with a status icon, close button, and five-second auto-dismissal. Timers pause during hover, keyboard focus, and hidden tabs. Toasts appear at the bottom-left and fit mobile screens.

`src/services/databaseActionFeedback.ts` maps interactive RPCs to user-facing feedback through the shared Supabase client's fetch hook. Background reads, automatic read receipts, and recurring location updates stay quiet. Add new interactive RPCs to that map; retain contextual form errors and check semantic responses such as handover verification before reporting success. `ActionToaster` is mounted once in `src/main.tsx` so feedback survives navigation.

Run `node tests/browser/toast-qa.cjs` for desktop/mobile toast checks, with screenshots saved under `artifacts/toasts/`.

## Login troubleshooting

| Symptom | What to check |
| --- | --- |
| Google popup is blocked | Allow popups for the website and retry |
| Google login fails before account connection | Firebase Google provider, authorized domains, public Web configuration, and network access |
| Google succeeds but the profile does not load | Supabase project availability, Firebase integration, token claims, account RPC, and database permissions |
| Account service cannot be reached | Network/DNS connectivity and whether the Supabase project is paused |
| Backend error details are needed | Browser console entries named `FoodSaver account connection failed` or `FoodSaver profile setup failed` |

Account diagnostics retain the backend's `code`, `message`, `details`, and `hint` without logging the full user or authentication token. Account retry retains the current Google identity.

An earlier investigation on **12 December 2026** found the configured Food Saver Supabase project paused. It was subsequently confirmed `ACTIVE_HEALTHY`. Google authentication and account/profile access must still be verified independently.

The realtime, inbox, nearby-alert, and dietary-preference migrations were applied to the existing Supabase project after approval and verified with real clients. See [live experience deployment notes](docs/live-experience.md) for their scope, test results, and setup requirements for other environments.

## Food and location information

Food descriptions, allergen information, storage instructions, and pickup details are supplied by donors. Handover codes support coordination; they do not certify food safety. Review the existing location-privacy work before using private meeting points in a real deployment.

For more detail, see [the project overview](MEALSHARE.md) and [the application walkthrough](docs/mealshare-how-it-works.md).
