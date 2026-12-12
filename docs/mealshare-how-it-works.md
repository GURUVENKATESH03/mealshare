# MealShare — How the App Works, From Login to Handover

MealShare helps people share surplus food for free. A donor posts what is available, a receiver requests it, and the donor decides who can collect it. The receiver can collect the food or request a community courier. For courier deliveries, the donor verifies collection and the receiver separately confirms receipt. The browser title, sign-in screens, and workspace use **FoodSaver**. Project documentation uses **MealShare**. The repository does not explain the history of the two names. Sources: `index.html:6`, `metadata.json:2`, `src/AccountApp.tsx:141`, `src/FirebaseAccountApp.tsx:73`, `src/components/AccountHome.tsx:36,59–64`, `migrations/review/README.md:1–5`.

This guide follows the checked-in browser entry point. **Client** means behavior visible in source. **Review SQL** means changes the repository records as applied directly during development, outside tracked migration history. **Candidate** means staging SQL that the repository says is pending deployment. **Caller only** means the client sends a known request, but the repository lacks the corresponding server body or wrapper. Hosted configuration, live account data, and multi-user browser behavior were outside this source walkthrough. Sources: `migrations/review/README.md:3–7`, `supabase/README.md:3–9`.

## 1. Where the app starts and what each role sees

`index.html:18–19` loads `src/main.tsx`. At `src/main.tsx:1–6`, React mounts `FirebaseAccountApp` when `VITE_AUTH_PROVIDER` is exactly `firebase`; otherwise it mounts `AccountApp`. Both render `AccountHome` after obtaining an application profile (`src/AccountApp.tsx:4,134`, `src/FirebaseAccountApp.tsx:7,69`). The workspace starts on Discover Food and uses one React `page` state value for navigation (`src/components/AccountHome.tsx:15–19,33–44,101–109`).

`src/App.tsx:2–19,797–801` is a separate prototype entry component with a `StoreProvider`, demo UI, and separate modals. Its store imports mock fixtures and restores/saves state in browser storage (`src/domain/store.tsx:15–24,125,152,219–224`). The mounted account apps import `AccountHome`, whose children follow the service/RPC paths described below. For example, `AvailableListings` reuses the pure distance helper from `domain/rules.ts` without mounting the prototype store (`src/components/AvailableListings.tsx:1–5,69–79`). Prototype screens such as `DonationDetailModal`, `AuthModal`, `PickupTrackingModal`, and `AdminDashboard` therefore do not describe the current workspace.

| Role | Workspace and job |
| --- | --- |
| Donor (`DONOR`) | Post and manage listings in **My Donations**, review incoming **Food Requests**, verify a collector's code in **Live Tracking**, and read donor feedback. |
| Receiver (`RECEIVER`) | Browse food, choose self collection or request a courier, follow **My Requests**, manage handover in **Live Tracking**, and rate a completed request. |
| Community courier (`RUNNER`, displayed as `COURIER` in the header) | Find and accept an approved, unassigned job through **Courier Jobs**, collect the food, and coordinate delivery. **Messages** also mounts the pickup panel for this role. |
| Administrator (`ADMIN`) | Review and resolve reports or remove an available reported listing in **Safety reports**. The shared UI also displays **My Requests** and **Live Tracking**, with no receiver or donor actions on those panels. `AccountHome` supports this role and Supabase profile lookup accepts it. Public role pickers exclude it and the Firebase profile parser rejects an `ADMIN` response. |

All four role branches share **Discover Food**, **Live Map**, **Messages**, **Account**, and the notification bell. UI visibility is a separate question from server permission. Sources: `src/components/AccountHome.tsx:36–46,101–109`, `src/components/ClaimsPanel.tsx:66–73`, `src/components/PickupsPanel.tsx:102–118`, `src/services/auth.ts:4–5,55–62`, `src/services/firebaseAccount.ts:19–22`.

## 2. Sign in, create a profile, and enter the workspace

The first thing you see is **Checking your session…**. A returning user with a usable session and an application profile lands on Discover Food. Otherwise the app shows sign-in or asks how you want to participate. The public choices are **Receive food**, **Donate food**, and **Help as a community courier**, with Receive food selected initially. A provider session identifies the user. A MealShare profile supplies the name and role used by the workspace. Sources: `src/AccountApp.tsx:9–50,134–176`, `src/FirebaseAccountApp.tsx:9–37,69–84`, `src/components/AccountHome.tsx:17–19`.

```mermaid
sequenceDiagram
    participant U as Browser / user
    participant A as Account entry component
    participant P as Auth provider
    participant D as Supabase RPC
    U->>A: Load app and select configured provider
    alt Supabase Auth
        A->>P: Restore session or submit email credentials
        opt Continue with Google
            A->>P: Check Google setting and redirect to Google
            P-->>U: Return to app origin and restore session
        end
        alt Email sign-up returns no session
            A-->>U: Ask user to confirm email and sign in
        else Session available
            A->>D: Look up profile or ensure profile
            D-->>A: Profile or profile setup needed
        end
    else Firebase Auth
        A->>P: Restore session or open Google popup
        P-->>A: User with verified email and ID token access
        A->>D: Resolve Firebase account using token
        D-->>A: Profile or role selection needed
    end
    opt First-time profile setup shown
        U->>A: Submit name and public role
        A->>D: Save or resolve profile
        D-->>A: Application profile
    end
    opt Application profile available
        A-->>U: AccountHome opens on Discover Food
    end
```

### Supabase Auth

The Supabase client uses `sessionStorage`, auto-refresh, and URL session detection. On mount `restoreSession` calls `getSessionUser` and `getProfile`. An existing profile opens the workspace. For an email-provider session with usable sign-up metadata, `ensureProfile` can create or retrieve the application profile. Other missing profiles lead to **Complete your profile** with a name prefilled when available. An initialization failure appears in the sign-in/profile area after the loading state clears. The metadata supplies a requested name/role to the backend. The role list and response parsing are visible locally. The deployed profile RPC bodies and server role checks are absent from the repo. Sources: `src/services/supabase.ts:5–12,29–37`, `src/AccountApp.tsx:22–50,144–163`, `src/services/auth.ts:15–24,55–75`.

| Control and availability | What happens and where to trace it |
| --- | --- |
| **Email**, **Password** on both email modes; **Full name**, **I want to** on sign-up only | Required browser fields. Email uses email input and password uses a password input. The fields update component state only. The role selector offers the three public choices above. Sign-up trims name/email and checks the public role before sending. `src/AccountApp.tsx:166–172`, `src/services/auth.ts:33–47`. |
| **New here? Create an account** / **Already have an account? Sign in** | Switches local `mode`; clears the password, status, and error; keeps the other field state. The heading and submit label change. No provider call. `src/AccountApp.tsx:160–176`. |
| **Create account** / **Please wait…** | `submit` disables the submit and Google buttons while busy. `auth.signUp` calls Supabase `signUp` with email/password and `full_name`/`requested_role` metadata. If a session is returned, `ensureProfile(name, role)` calls `mealshare_ensure_profile(requested_name, requested_role)` and opens the workspace. Otherwise the form switches to sign-in and says to check email, confirm, then return. The email link lives in the provider's email outside this UI. On error the password clears, the handler attempts provider sign-out, and the alert shows the error or an email send limit message. Retry after correcting input or waiting for the limit. `src/AccountApp.tsx:73–114,164–176`, `src/services/auth.ts:38–53,64–75`. |
| **Sign in** / **Please wait…** | Same busy gate. `submit` → `auth.signIn` → `signInWithPassword` with trimmed email → `getProfile` → `mealshare_get_profile()`. A missing profile is passed to `ensureProfile` if the returned metadata has a name and public role. Otherwise the form shows the profile migration error. Enter the password again to retry after a failure. `src/AccountApp.tsx:89–114,173`, `src/services/auth.ts:33–36,55–75`. |
| **Continue with Google** on both modes, disabled while busy | `signInWithGoogle` checks `/auth/v1/settings` via `isGoogleSignInEnabled`. When Google is enabled it calls Supabase `signInWithOAuth` for Google with the site origin plus `/` as the return URL. The return load uses `restoreSession`, then opens the workspace or profile setup. Missing configuration, a failed settings request, or a disabled provider shows an alert and leaves the button available to retry. `src/AccountApp.tsx:22–60,164`, `src/services/googleAuth.ts:2–7`, `src/services/auth.ts:25–31`. |
| **Full name**, **I want to**, **Continue** / **Please wait…** in **Complete your profile** | Fields are local until `finishProfile` submits. Browser requires a name; `ensureProfile` trims it and checks the role, then calls the profile RPC above. Success opens Discover Food. Failure leaves the form open with an alert. Continue disables while busy. `src/AccountApp.tsx:63–70,148–156`, `src/services/auth.ts:64–75`. |
| **Use a different account** in profile setup / **Sign out** in the workspace | Both invoke `signOut` → Supabase `auth.signOut`. Disabled while busy. On success the profile and setup flag clear, the workspace unmounts, and the auth screen reports **You have signed out.** On failure the component sets an error and becomes retryable. In the workspace, the early `AccountHome` return does not pass the error through to the header, so the failure alert is visible only on the auth/profile screen. `src/AccountApp.tsx:117–134,150–163`, `src/services/auth.ts:51–54`, `src/components/AccountHome.tsx:46`. |

### Firebase Auth

Firebase initializes its web app from public configuration and uses browser session persistence. On mount it waits for `authStateReady`. If a user is present, `resolve` requires a verified email, then asks Supabase to map the Firebase identity to a MealShare profile. The shared Supabase client gets an ID token through `getFirebaseIdToken` for requests in this mode. `resolveFirebaseAccount(null)` sends null `full_name` and `requested_role`; an existing supported profile opens Discover Food. A `USER` result that needs a role, or a null result, opens profile setup and prefills the name from the result or Google display name. Successful use depends on Google being enabled in Firebase and the Supabase Firebase integration accepting the identity. The repository contains the client contract for `mealshare_firebase_account`, without its server body. Sources: `src/FirebaseAccountApp.tsx:19–37`, `src/services/firebaseAuth.ts:21–54`, `src/services/supabase.ts:16–37`, `src/services/firebaseAccount.ts:5–22`.

| Control and availability | What happens and where to trace it |
| --- | --- |
| **Continue with Google** / **Please wait…** when there is no current user | `signIn` clears the error and disables the button while `signInWithFirebaseGoogle` opens a Google popup via Firebase `signInWithPopup`. The returned user is retained while `resolve` checks email and calls the account RPC. Success goes to the workspace or profile setup. A popup/provider failure sets the sign-in alert. If Firebase succeeded but account resolution failed, the retained user makes the retry/account switch controls available. This branch has no email/password form. `src/FirebaseAccountApp.tsx:19–24,39–49,75–84`, `src/services/firebaseAuth.ts:47–49`. |
| **Retry account connection** with a retained user and no profile/setup screen | Calls `resolve(user)` again with the existing Firebase identity. Opens workspace or setup when successful. Failure shows the retry alert. The button uses the shared `busy` gate, although this retry handler does not set busy itself. `src/FirebaseAccountApp.tsx:19–24,75–84`. |
| **Full name**, **I want to**, **Continue** / **Please wait…** in profile setup | Name and role change locally. `finishProfile` sends the trimmed name and whitelisted role to `mealshare_firebase_account(full_name, requested_role)`. It requires a returned profile that no longer needs a role. On success it opens Discover Food. On failure the alert and form remain for retry. Continue is disabled while busy. `src/FirebaseAccountApp.tsx:51–60,78–81`, `src/services/firebaseAccount.ts:7–22`. |
| **Use a different account** in connection retry or setup / **Sign out** in workspace | Calls `signOutFirebase` → Firebase `signOut`. Disabled while busy. Success clears user, profile, and setup flags and returns to the Google sign-in button. Failure sets a retryable error, with the same workspace alert limitation because the early `AccountHome` return does not render it. `src/FirebaseAccountApp.tsx:62–84`, `src/services/firebaseAuth.ts:57–59`, `src/components/AccountHome.tsx:46`. |

## 3. Workspace navigation and discovery

After login, use Discover Food to browse the cards or Live Map to see the same results plotted. The shared `AccountHome.refresh` increments `revision` after successful actions such as creating a listing or approving a request. Mounted panels that depend on it refetch. Other users see changes when their own screen next loads, polls, or refreshes. Navigation is local component state and can mount a panel with fresh local filters. Sources: `src/components/AccountHome.tsx:17–33,101–109`, `src/components/AvailableListings.tsx:61–65`, `src/components/ClaimsPanel.tsx:19–26`, `src/components/PickupsPanel.tsx:22–35`.

| Workspace control | Handler, destination, and conditions |
| --- | --- |
| **FoodSaver home** (logo), **Discover Food** | Set `page` to `discover`, where `AvailableListings` follows the introductory panel. All roles. `src/components/AccountHome.tsx:33–37,49–101`. |
| **Live Map**, **Explore Live Map** | Set `page` to `map`. `AvailableListings` receives `openMap={1}` to show the map. All roles. `src/components/AccountHome.tsx:38,67–73,102`. |
| **Food Requests** / **My Requests** | `page = requests` mounts `ClaimsPanel`. Donor sees Food Requests; receiver and administrator see My Requests. Courier has no tab. `src/components/AccountHome.tsx:39,103`. |
| **My Donations**, **+ Post Surplus Food** | Donor only. `page = donations` displays `DonorListings`, `DonationForm`, and `DonorFeedback` together. `src/components/AccountHome.tsx:40,75–81,109`. |
| **Browse Available Food** | Non-donor hero action. Smoothly scrolls to `available-heading` if it exists. No navigation or request. `src/components/AccountHome.tsx:82–91`. |
| **Messages** | All roles. `page = messages` reuses `PickupsPanel` for couriers and `ClaimsPanel` for everyone else. The tab itself does not open a conversation. `src/components/AccountHome.tsx:41,104`. |
| **Courier Jobs** / **Live Tracking** | All roles. `page = pickups` mounts `PickupsPanel`; courier sees the Courier Jobs tab and Available jobs. `src/components/AccountHome.tsx:42,105`, `src/components/PickupsPanel.tsx:97–105`. |
| **Account**, **Safety reports** | Account mounts `AccountOverview` for all roles. Safety reports is rendered only for `ADMIN` and mounts `ModerationPanel`. `src/components/AccountHome.tsx:43–44,107–108`. |
| **View notifications** (bell) | `page = notifications`; mounts `NotificationsPanel`. Opening the page loads the list, and marking a row read is a separate action. `src/components/AccountHome.tsx:46,106`, `src/components/NotificationsPanel.tsx:12–24,39–41`. |
| **Listing and hero images** | Images use the normal layout; the hero is hidden on narrow screens for layout. The map and its tiles have separate controls. |
| **Sign out** | Calls the selected provider callback described in section 2. `src/components/AccountHome.tsx:46`, `src/AccountApp.tsx:134`, `src/FirebaseAccountApp.tsx:69`. |

### Browse, filter, save, and report food

Listing details appear directly on each card: title, image when enabled, donor name/rating when present, description, category, city, amount, use-by time, and conditional pickup times and distance. There is no separate detail button in this path. `getAvailableListings` reads `mealshare_list_available()` and checks for an array. The client checks expiry and optional pickup-end time on a 30-second local clock; this clock filters already-loaded data. The review query checks for an active mapped caller, returns up to 100 available and unexpired listings from active donors, joins categories and donor ratings, and returns exact coordinates without the pickup address. It does not return structured pickup times. The staging-only coarse query rounds coordinates, includes structured times where available, and filters closed pickup windows. Images render only from HTTPS URLs without embedded credentials, and a failed image is hidden. Sources: `src/components/AvailableListings.tsx:31–34,48–79,130–143`, `src/services/listings.ts:4–47`, `migrations/review/listing_donor_details.sql:1–9`, `scripts/coarse_listing_location.sql:1–11`, `supabase/README.md:5–9`.

| Discovery control | Handler, result, and recovery |
| --- | --- |
| **Refresh** | `refresh` → `getAvailableListings` → `mealshare_list_available()`; disabled while loading. Updates cards or shows an alert and allows retry. Saved IDs load separately on mount, so this button refreshes listings only. Empty states distinguish no available food, no match, and no saved match. `src/components/AvailableListings.tsx:36–65,111–131`, `src/services/listings.ts:43–47`. |
| **Search food** | `setSearch` matches trimmed, case-insensitive text against title, description, city, and donor name. Card count/results and map points update locally as you type. `src/components/AvailableListings.tsx:67–79,124–129`. |
| **All Food (count)** and **category name (count)** | `setCategory('')` or `setCategory(name)` changes local filtering and the pressed state. Counts are based on current displayable listings before the other filters. Choices come from the listings, independently of the donor form's category RPC. `src/components/AvailableListings.tsx:67–79,127`. |
| **Use my current location** / **Refresh location** | `useMyLocation` requests a browser position with a 15-second timeout and stores it in local state. It applies a radius without changing the current sort. Unsupported/denied/unavailable positioning shows an alert and leaves browsing available. This discovery action sends no device position to the app database. `src/components/AvailableListings.tsx:19–21,69–84,120–122`. |
| **Within**, **Clear location** | When position is present, choose **3 km**, **5 km**, **10 km**, or **25 km** (default 10). Haversine filtering excludes points without coordinates. Clear drops position and resets sort to expiry. Both operate locally. `src/components/AvailableListings.tsx:19–21,69–79,122`, `src/domain/rules.ts:50`. |
| **Sort by**, **Clear filters** | **Expiring soon** (default) sorts by expiry; **Nearest (requires location)** enables with position. **Clear filters** appears with search/category/location/saved filtering and clears those inputs, restoring expiry sort. The stored-in-state radius choice stays as selected. `src/components/AvailableListings.tsx:74–79,125`. |
| **Show map** / **Hide map** | Toggles local `showMap` on Discover Food. Live Map always supplies `openMap`, so this toggle is absent there. The lazy component shows **Loading map…** and plots filtered results. `src/components/AvailableListings.tsx:7,46,124,129`. |
| Map **Zoom in**, **Zoom out**, marker, **Close popup**, map gestures, and **Leaflet** attribution link | Leaflet handles zoom, panning, and map keyboard controls. Selecting an unlabeled circle marker opens a popup with the listing title as text; dismissing it changes map UI only. The attribution link opens the Leaflet site. The same controls apply to the tracking map. Maps request OpenStreetMap tiles and fit the supplied coordinates; no points gives a world view. There is no map action that submits a request or changes database state. `src/components/ListingMap.tsx:9–28`, `package-lock.json:3129`. |
| **Show saved food** / **Showing saved food** | Toggles local `savedOnly`, intersecting the loaded available cards with account saved IDs. `mealshare_saved_listing_ids()` loads saved IDs on mount; a load failure shows an alert. An unavailable saved listing can be absent from the results even while its ID remains saved. `src/components/AvailableListings.tsx:26–28,36–44,69–79,126,131`, `migrations/review/saved_listings.sql:10–18`. |
| **Save food** / **Remove from saved** | All roles. `toggleSaved` calls `mealshare_set_saved_listing(donation_id, saved)` and disables all card save buttons during the request. Success updates saved IDs and the button, or removes the card from the saved-only view. Failure keeps previous state and shows an alert. Review SQL scopes to the active mapped profile and inserts an available unexpired listing idempotently or deletes that profile's existing saved row. `src/components/AvailableListings.tsx:102–108,136`, `migrations/review/saved_listings.sql:1–8,19–36`. |
| **Pickup for {listing title}** | Receiver only. Select **I will collect** (`SELF`, default) or **Request a courier** (`RUNNER`) in local per-card state. Choosing courier displays the availability caveat. `src/components/AvailableListings.tsx:15,142`. |
| **Request food** / **Requesting…** | Receiver only. `claim` → `claimDonation` validates a numeric listing ID and sends `mealshare_claim_for_pickup(donation_id, pickup_mode)`. Request buttons disable while any request is pending. Success says your request was sent to the donor and refreshes listings through `onRequested`; failure shows an alert and clears busy state. See section 5 for server evidence. `src/components/AvailableListings.tsx:86–90,142`, `src/services/marketplace.ts:41–45`, `src/components/AccountHome.tsx:32,101–102`. |
| **Report listing** | On non-donor cards, opens that card's inline form and clears old reason/details, with no request yet. `src/components/AvailableListings.tsx:143`. |
| **What happened?**, **More information (optional)**, **Cancel** | The required dropdown offers **Food safety concern**, **Food was not as described**, **Food was not available**, and **Other listing concern**. Optional text is capped at 200 characters. Cancel closes the form and clears both fields locally. `src/components/AvailableListings.tsx:143`. |
| **Submit report** | `report` joins the category and trimmed notes with `: ` and calls `mealshare_report_listing(donation_id, reason)`. Submit disables while sending. Success closes and clears the form and says a person must review the report. Failure retains the form for retry. Review SQL requires an active mapped caller, 10–250 characters, and another user's available unexpired listing; inserts an `OPEN` report without changing listing status. `src/components/AvailableListings.tsx:92–100,143`, `migrations/review/account_and_reports.sql:24–42`. |

## 4. Donor workspace: publish, edit, and cancel listings

In **My Donations**, donors can describe the food, specify when and where it can be collected, and publish it. Existing listings show their status and expiry. Edit and cancellation controls appear for `AVAILABLE` rows. Donor feedback appears below the form. The form collects donor statements about ingredients, storage, and handling. Publication and later handover do not certify food safety. Sources: `src/components/AccountHome.tsx:109`, `src/components/DonorListings.tsx:49–56`, `src/components/DonationForm.tsx:50–71`, `src/components/DonorFeedback.tsx:17`.

### Share food form

Fields below are native form inputs. Edits stay in the form until `DonationForm.submit` reads a `FormData` snapshot. The submit handler trims text, converts local date/time values to ISO timestamps, includes the browser's time zone (or `UTC`), and folds the safety and pickup text into the description as well as sending structured fields. Required fields and native bounds run before submit. The helper checks that pickup start precedes end, end is in the future and at or before the use-by time, optional preparation time is valid and not future, and the composed description is at most 5,000 characters. Sources: `src/components/DonationForm.tsx:32–48,52–71`, `src/domain/foodSafety.ts:10–29`.

| Control | Input, state, and handling |
| --- | --- |
| **Title**, **Category**, **Description** | Required. Title max 160, description max 5,000 before composition. Category options come from `getCategories` → `mealshare_categories()` (caller only, array expected). The disabled placeholder changes from **Loading categories…** to **Choose a category**. Failure shows **Could not load food categories.** The form cannot publish without categories and has no category-only retry button; reopen the page to reload. `src/components/DonationForm.tsx:16–20,53–55,71`, `src/services/marketplace.ts:26–31`. |
| **Food type**, **Prepared at (if known)** | Required type offers **Prepared food**, **Packaged food**, **Fresh produce**, and **Other**. Preparation time is optional; converted to ISO when supplied. `src/components/DonationForm.tsx:42–44,56–57`, `src/domain/foodSafety.ts:22–28`. |
| **Ingredients and allergens**, **Storage instructions** | Required and capped at 1,000 and 500 characters respectively. Each placeholder offers “unknown” if needed. Both fields appear in donor-provided description text and structured submit fields. `src/components/DonationForm.tsx:43–44,58–59`, `src/domain/foodSafety.ts:22–28`. |
| **Pickup starts**, **Pickup ends**, **Do not use after (donor-provided)** | Required local date/time inputs. Submit enforces a future use-by time and the window rules above. Validation failures show an alert and keep the inputs for correction. `src/components/DonationForm.tsx:39–48,60,67`, `src/domain/foodSafety.ts:10–18`. |
| **Quantity**, **Unit**, **City**, **Pickup address** | Required. Quantity is an integer of at least 1; unit max 50, city max 100, address max 250. Submit maps these to `quantity`, `quantity_unit`, `city`, and `pickup_address`. The form warns about map visibility and advises against including private details in the description. `src/components/DonationForm.tsx:44,61–64`. |
| **Latitude**, **Longitude**, **Use my current location** / **Finding location…** | Required numeric fields with bounds ±90 and ±180 and any precision. `useMyLocation` requests a browser position and fills the two inputs through refs without publishing. Button disables while locating. Unsupported access or a failed 15-second request shows an error; manual entry remains available. Coordinates are sent when the form is published. `src/components/DonationForm.tsx:11–13,22–30,44,65–66`. |
| **Food image URL (optional)** | Native URL entry. A blank field becomes `null`; there is no upload control. Discovery separately validates URLs before rendering. The candidate SQL accepts an optional HTTPS URL of up to 255 characters. `src/components/DonationForm.tsx:44,68`, `src/services/listings.ts:33–40`, `supabase/migrations/20261201175306_mealshare_listing_safety.sql:48`. |
| **I have described the food and its storage honestly. I understand that FoodSaver does not inspect or certify food.** | Required checkbox. `FormData.has('handling_acknowledged')` becomes the boolean in the draft. `src/components/DonationForm.tsx:44,69`. |
| **Publish food** / **Publishing…** | Disabled while busy, while categories load, or when empty. `submit` → `createDonation` → `mealshare_create_donation(details)`. The draft contains the fields above, with `prepared_at`/`image_url` nullable. The service expects the new ID as a string. Success resets the form, reports publication, and calls `onCreated` to refresh lists/feedback in this workspace. Failure displays an alert and keeps the form for retry. The candidate private function requires an active mapped donor, validates the draft, inserts an `AVAILABLE` row into `donations`, and inserts matching private safety data in the same operation. Hosted enforcement of those structured fields is outside the checked-in baseline. `src/components/DonationForm.tsx:32–48,70–71`, `src/services/marketplace.ts:4–24,34–38`, `src/components/AccountHome.tsx:32,109`, `supabase/migrations/20261201175306_mealshare_listing_safety.sql:3–54`, `supabase/README.md:3–7`. |

### Your listings and Feedback

`DonorListings` loads on mount or revision change via `getMyDonations` → `mealshare_my_donations()` (caller only, list of id/title/status/expiry expected). It shows loading, a no-listings message, or a load alert. `DonorFeedback` has no interactive controls. It loads `mealshare_donor_feedback()` on mount/revision and shows ratings, optional written feedback, loading, empty, or failure. Its review SQL requires an active mapped donor and reads up to 100 recent ratings for that donor, joined to listing titles. Sources: `src/components/DonorListings.tsx:13–20,49–56`, `src/services/marketplace.ts:60–66`, `src/components/DonorFeedback.tsx:8–17`, `migrations/review/ratings.sql:18–31`.

| Control, on an available listing | Handler, result, and recovery |
| --- | --- |
| **Edit listing** | `beginEdit` calls `mealshare_donation_for_edit(donation_id)`. Disabled while busy. Review SQL reads title, description, expiry only for the active donor's own `AVAILABLE` listing with no `PENDING`/`APPROVED` requests. If successful the handler converts expiry to local time and opens inline editing. Failure reports the eligibility rule and leaves the action available. `src/components/DonorListings.tsx:28–38,55`, `migrations/review/edit_donation.sql:14–29`. |
| **Title**, **Food details**, **Available until**, **Cancel** | Local edit fields are required, with title max 160 and details max 5,000. Date uses `datetime-local`. Cancel discards the edit state and closes the form. This editor exposes only these three listing values. `src/components/DonorListings.tsx:33–35,55`. |
| **Save changes** | `saveEdit` validates a future expiry; sends `mealshare_edit_donation(donation_id, details)` with title, description, ISO expiry. Disabled while busy. Review SQL locks and rechecks the donor-owned available listing and absence of active requests, then updates those fields and the timestamp. Success closes the form and refreshes; failure leaves it open for correction or cancellation. `src/components/DonorListings.tsx:39–46,55`, `migrations/review/edit_donation.sql:1–13,26–29`. |
| **Cancel listing**, **Keep listing** | Open or close an inline confirmation locally. The prompt says cancellation rejects pending requests. Keep disables while busy. `src/components/DonorListings.tsx:22–27,56`. |
| **Confirm cancellation** | `cancel` → `cancelDonation` checks numeric ID and calls `mealshare_cancel_donation(donation_id)`. Disabled while busy. Success closes the confirmation and refreshes. Failure says only available listings can be cancelled and keeps the confirmation for retry. The server body is missing locally, so request rejection is the UI's stated behavior, and exact writes are unverified. `src/components/DonorListings.tsx:22–27,56`, `src/services/marketplace.ts:69–73`. |

## 5. Requests, acceptance, and the two handover paths

A receiver requests a listing with a pickup mode. The donor reviews it under **Food Requests**. A receiver who chose self collection starts pickup after approval. For a courier request, the receiver waits for a courier to accept it in **Courier Jobs**. The person collecting shows the handover code to the donor. If a courier collected the food, the request waits for the receiver to confirm delivery. There is no change-pickup-mode control in the request panel. If nobody accepts, the app supplies messaging and pre-pickup cancellation; the operations guide describes manual coordination and says the app has no automatic courier timeout. Sources: `src/components/AvailableListings.tsx:142`, `src/components/ClaimsPanel.tsx:63–74`, `src/components/PickupsPanel.tsx:102–118`, `docs/operations/pilot-and-incident-playbook.md:32–35`.

### Food Requests, My Requests, and Messages when it uses the requests panel

`ClaimsPanel` loads on mount/revision with `getMyClaims` → `mealshare_my_claims()` (caller only, array expected). It displays loading, errors, and distinct no-requests/no-matches messages. Row fields include status, mode, time, and donor-only receiver name. The server-returned `pickup_started` and `runner_assigned` drive helper text and buttons. The shared `processing` state disables request mutations and feedback submission while a mutation is pending. Sources: `src/components/ClaimsPanel.tsx:7–26,53–74`, `src/services/marketplace.ts:47–56,127–131`.

| Control | Actor, behavior, and handler |
| --- | --- |
| **Show** | Visible when rows finished loading and at least one exists. **All requests** includes all rows; **Active** is `PENDING`/`APPROVED`; **Completed** is `COMPLETED`; **Cancelled or rejected** is `CANCELLED`/`REJECTED`. `setStatusFilter` changes only local rendering. `src/components/ClaimsPanel.tsx:16–17,57–59`. |
| **Messages** / **Hide messages** | Toggles the selected claim ID locally on any returned claim row, including closed rows. Mounts `ClaimChat` with `claimId` and listing title; `onClose` clears the ID. See section 7 for RPC evidence and recovery. `src/components/ClaimsPanel.tsx:66–67`. |
| **Approve**, **Reject** | Donor, `PENDING` only. `review` → `reviewClaim` checks numeric claim ID, calls `mealshare_review_claim(claim_id, decision)` with `APPROVE`/`REJECT`. Success says **Request approved.** or **Request rejected.** and refreshes. Failure shows an alert and re-enables actions. Candidate transitions and role checks are below. `src/components/ClaimsPanel.tsx:28–33,71–74`, `src/services/marketplace.ts:134–138`. |
| **Start pickup** | Receiver, approved `SELF`, `pickup_started` false. `start` → `startPickup` validates numeric claim ID and calls `mealshare_start_pickup(claim_id)`. Success refreshes and directs the collector to Live Tracking for the code. Failure alerts and leaves the action available if still eligible. `src/components/ClaimsPanel.tsx:34–39,69`, `src/services/marketplace.ts:82–86`. |
| **Cancel request** | Receiver, `PENDING` or `APPROVED`, `pickup_started` false. `cancel` → `cancelClaim` checks the numeric claim ID and calls `mealshare_cancel_claim(claim_id)`. Success says **Request cancelled.** and refreshes; failure says an active pickup cannot be cancelled here. `src/components/ClaimsPanel.tsx:40–45,70`, `src/services/marketplace.ts:88–92`. |
| **Give feedback**, **Rating**, **Feedback (optional)**, **Cancel** | Receiver, `COMPLETED` only. Opens inline editing with **5 of 5** selected and empty text. Options run down to **1 of 5**; optional text max 1,000. Changes stay in local state; Cancel closes. `src/components/ClaimsPanel.tsx:13–15,68`. |
| **Save feedback** | `rate` calls `mealshare_rate_completed_claim(claim_id, score, review_text)`. Review SQL checks active receiver, ownership of the completed request, and valid content; it inserts/updates one `ratings` row per request. Success shows **Feedback saved.**, closes and resets the form. Failure shows **Could not save feedback.** and allows retry. Donor sees it on a subsequent Feedback load; donor aggregates can also show on discovery cards. `src/components/ClaimsPanel.tsx:46–51,68`, `migrations/review/ratings.sql:1–16,18–31`, `migrations/review/listing_donor_details.sql:6–7`. |

### Self-pickup lifecycle

The notation below tracks the request and pickup separately. The first three transitions show the behavior in the staging candidate where the tracked baseline is missing. The last transition comes from the recorded courier-delivery SQL, which also covers self collection.

```mermaid
flowchart LR
    A[Available listing] -->|Receiver requests SELF| B[Request PENDING]
    B -->|Owning donor approves| C[Request APPROVED and listing RESERVED]
    B -->|Owning donor rejects| R[Request REJECTED]
    B -->|Requesting receiver cancels before pickup| X[Request CANCELLED]
    C -->|Requesting receiver cancels before pickup| X
    C -->|Requesting receiver starts pickup| D[Pickup EN_ROUTE]
    D -->|Owning donor verifies code| E[Pickup VERIFIED, request COMPLETED, listing PICKED_UP]
```

### Courier delivery lifecycle

Courier acceptance uses the same `startPickup` service as self collection. The courier is the code holder. Donor verification returns a successful `VERIFIED` **response** in both paths, but stores `COLLECTED` as the pickup status for courier delivery. The request stays `APPROVED` until the receiver confirms receipt.

```mermaid
flowchart LR
    A[Available listing] -->|Receiver requests RUNNER| B[Request PENDING]
    B -->|Owning donor approves| C[Request APPROVED and listing RESERVED]
    B -->|Owning donor rejects| X[Request REJECTED]
    B -->|Requesting receiver cancels before pickup| Y[Request CANCELLED]
    C -->|Requesting receiver cancels before pickup| Y
    C -->|Unassigned job accepted by courier| D[Courier assigned and pickup EN_ROUTE]
    D -->|Owning donor verifies courier code| E[Pickup COLLECTED and listing PICKED_UP]
    E -->|Requesting receiver confirms receipt| F[Pickup DELIVERED and request COMPLETED]
```

| Actor and transition | Preconditions and effects shown by SQL |
| --- | --- |
| Receiver requests `SELF` or `RUNNER` | **Candidate.** Active mapped receiver, valid mode, `AVAILABLE` donation, future expiry, open structured pickup end when present, no duplicate `PENDING`/`APPROVED` request by this receiver. Reads/locks the donation, inserts `PENDING` into `donation_requests`, and adds a donor notification. `supabase/migrations/20261201175306_mealshare_listing_safety.sql:109–124`. |
| Donor approves or rejects a pending request | **Candidate.** Active mapped owner and `PENDING` row, with the donation and target request locked during review. Approval also requires available food before the deadline; it makes the donation `RESERVED`, approves one request, rejects competing pending requests, and notifies the affected receivers. Explicit rejection closes that request and notifies its receiver. `supabase/migrations/20261201175306_mealshare_listing_safety.sql:126–153`. |
| Receiver cancels before pickup | **Candidate.** Own `PENDING`/`APPROVED` request, with tracking checks in the function; updates the request to `CANCELLED` and notifies the donor. If releasing an approved reservation, the candidate returns the donation to `AVAILABLE` while the deadline remains open or sets it to `EXPIRED`. The UI hides cancellation after `pickup_started`. `supabase/migrations/20261201175306_mealshare_listing_safety.sql:57–77`, `src/components/ClaimsPanel.tsx:70`. |
| Receiver starts own self-pickup or courier accepts an unassigned courier job | **Candidate.** Active mapped caller; matching mode and actor; `APPROVED` request; `RESERVED` listing with future expiry/open pickup end; no tracking row. Locks donation and request, assigns runner when needed, creates `EN_ROUTE` tracking and a six-digit code for that collector, and notifies the donor. Candidate issued-code validity is 30 minutes. Current hosted issuance and rotation timing were not verified. `supabase/migrations/20261201175306_mealshare_listing_safety.sql:79–105`. |
| Donor verifies at handover | **Review SQL.** Active mapped donor must own the donation. Locks donation/request/tracking, checks for `EN_ROUTE`, unconsumed and unexpired code, and fewer than five failures. Wrong codes increment attempts and the fifth locks it. A match consumes and clears the code, marks the donation `PICKED_UP`, and notifies the receiver. For `SELF` the pickup becomes `VERIFIED` and the request `COMPLETED`; for `RUNNER` the pickup becomes `COLLECTED` and the request stays `APPROVED`. `migrations/review/courier_delivery.sql:2–29`. |
| Receiver confirms courier delivery | **Review SQL.** Active mapped owner of the `RUNNER` request, request `APPROVED`, tracking `COLLECTED`. Locks rows, updates tracking to `DELIVERED`, clears tracking coordinates and timestamp, marks request `COMPLETED`, and notifies the courier. The donation already became `PICKED_UP` at collection. `migrations/review/courier_delivery.sql:31–52`. |

Candidate deadline checks use the donor's expiry and, when present, the structured pickup **end**, with legacy rows using expiry alone. They do not enforce a wait until pickup start for claim/approval/start. The browser filters a card when its applicable deadline passes, which is a display change. No automatic hosted expiry or cleanup job is established by this repo. Sources: `src/services/listings.ts:23–29`, `supabase/migrations/20261201175306_mealshare_listing_safety.sql:94–96,117–120,140–143`, `supabase/README.md:5–9`, `docs/operations/security-audit-2026-12-01.md:11–13`.

## 6. Live Tracking and Courier Jobs

Open **Live Tracking** (or **Courier Jobs** as a courier) to see pickups returned for your account. While en route, a returned pickup can show an address. The collector shows their code to the donor. A courier can continue sharing location after collection while coordinating the final drop-off. The receiver then confirms receipt. The panel loads at mount, after revisions, and every 20 seconds. A load failure shows **Could not load pickup information.** and the next poll or page reopen retries. The map is optional. Sources: `src/components/PickupsPanel.tsx:22–43,97–120`.

`getMyPickups` calls `mealshare_my_pickups()` and expects an array. The review private body selects the latest 100 rows involving the active mapped caller as receiver, courier, or donor. It sends the code and its expiry to its holder while `EN_ROUTE`, permits donor verification while `EN_ROUTE`, and returns location and sharing eligibility only for active tracking states. The body can return the address on other statuses; text and link are displayed only when `EN_ROUTE`. Couriers additionally call `getRunnerJobs` → `mealshare_runner_jobs()` and see title/city for each returned job. That server body is absent here, so job list eligibility outside the `start_pickup` candidate is unverified. Sources: `src/services/marketplace.ts:58–59,75–79,106–110`, `migrations/review/courier_location.sql:14–23`, `src/components/PickupsPanel.tsx:25,102–118`.

| Control and availability | What happens and where to trace it |
| --- | --- |
| **Accept pickup** | Courier only, one action per returned available job, disabled while busy. `accept` → `startPickup` → `mealshare_start_pickup(claim_id)` with the job ID. Success reports acceptance and refreshes for the code. Failure says it may already have been assigned and re-enables actions. The candidate checks role, mode, reservation, deadline, and unassigned status as described above. `src/components/PickupsPanel.tsx:62–67,102`, `src/services/marketplace.ts:82–86`, `supabase/migrations/20261201175306_mealshare_listing_safety.sql:81–105`. |
| **Show pickup map** / **Hide pickup map** | Local `showMap` toggle when pickup data has loaded, even if no rows exist. Passes `EN_ROUTE` and `COLLECTED` rows to lazy `ListingMap`, accessible as **Map of active pickup locations**. Only finite coordinates become markers. See map controls in section 3. `src/components/PickupsPanel.tsx:5,101–105`, `src/components/ListingMap.tsx:7–28`. |
| **Messages** / **Hide messages** on pickup rows | Courier only. Toggles a claim ID locally, mounts `ClaimChat` with the pickup's `claim_id` and title, and clears the selection on close. Donors and receivers open the same conversation through the request panel. `src/components/PickupsPanel.tsx:108`, `src/components/ClaimsPanel.tsx:66–67`. |
| **Open pickup location** | Visible with a returned address on an `EN_ROUTE` row. Opens a new OpenStreetMap search tab using the encoded address and city. This sends the address to the map site as part of that search. No marketplace write. `src/components/PickupsPanel.tsx:109–110`. |
| **Share my live location** | Appears when the backend returns `can_share_location`. `startSharing` stops any existing watch, selects this pickup locally, and requests a high-accuracy browser watch. It sends at most one update per 15 seconds and suppresses overlapping requests. `updatePickupLocation` checks numeric tracking ID and finite bounded coordinates, then calls `mealshare_update_pickup_location(tracking_id, latitude, longitude)`. The review SQL locks the tracking row, requires the active mapped code holder and `EN_ROUTE`/`COLLECTED`, and updates coordinates and timestamp. Client success reloads pickup data. Missing browser support alerts; access denial/unavailable position alerts and stops the watch; RPC failure alerts and later watch callbacks can retry. `src/components/PickupsPanel.tsx:37–60,115–116`, `src/services/marketplace.ts:100–104`, `migrations/review/courier_location.sql:1–12`. |
| **Stop sharing location** | Shown for the selected pickup while its watch is active. `stopSharing` clears the browser watch and local selection; there is no stop RPC. Unmount or lost eligibility also stops the watch. A previously sent position can remain visible and is marked **(stale)** after two minutes when rendered. Delivery clears the stored courier position in review SQL. `src/components/PickupsPanel.tsx:37–48,115–116`, `migrations/review/courier_delivery.sql:44`. |
| **Issue a new code** | Shown when the response includes the collector's code, with expiry shown if supplied. `renew` → `renewPickupCode` checks numeric tracking ID and calls `mealshare_rotate_pickup_code(tracking_id)`. Disabled while busy; success shows a new-code notice and refreshes. Failure says locked or completed pickups cannot be renewed. This RPC is caller only, so exact authorization, lockout recovery, rotation writes, and new expiry are unverified. `src/components/PickupsPanel.tsx:84–89,117`, `src/services/marketplace.ts:94–98`. |
| **Handover code**, **Verify pickup** | Shown when `donor_can_verify` is true. Required six-digit input stays in the form. `verify` reads it with `FormData` and calls `verifyPickup`, which checks tracking ID and code format before `mealshare_verify_pickup(tracking_id, entered_code)`. Submit disables while busy. `VERIFIED` response resets the form and refreshes. `INVALID` shows attempts remaining, `LOCKED` and `EXPIRED` show separate alerts, and other responses say no longer available; request errors show **Could not verify the pickup.** The donor can correct a mistyped code while attempts remain. Server checks and writes are in section 5. `src/components/PickupsPanel.tsx:69–83,118`, `src/services/marketplace.ts:113–119`, `migrations/review/courier_delivery.sql:2–29`. |
| **Confirm food received** | Receiver only, on returned `COLLECTED` rows. `confirmReceipt` → `confirmDelivery` checks numeric tracking ID and calls `mealshare_confirm_delivery(tracking_id)`. Disabled while busy. Success says **Delivery confirmed.** and refreshes; failure shows a retry alert. Review SQL requires the requesting receiver and a collected courier job, and completes the request as described above. `src/components/PickupsPanel.tsx:90–95,112–114`, `src/services/marketplace.ts:121–125`, `migrations/review/courier_delivery.sql:31–52`. |

## 7. Messages and notifications

**Messages** takes you to your requests or courier pickups. Open the relevant row's **Messages** button to coordinate that specific collection or delivery. The bell shows account notifications, such as collection and delivery updates recorded in the SQL. Chat and notifications use separate polls. Sources: `src/components/AccountHome.tsx:41,46,104–106`, `src/components/ClaimChat.tsx:16–29`, `src/components/NotificationsPanel.tsx:12–28`, `migrations/review/courier_delivery.sql:27,46`.

### Coordination Messages dialog

`ClaimChat` calls `mealshare_claim_messages(claim_id)` on open and every 15 seconds. It expects an array with sender, text, and `mine` flags, and shows loading, no messages, or a load alert. Both chat RPCs are caller only. The repository shows which UI passes the claim ID and which payloads it sends, but does not contain their storage and participant authorization code. Sources: `src/components/ClaimsPanel.tsx:66–67`, `src/components/PickupsPanel.tsx:108`, `src/components/ClaimChat.tsx:6–29,45–50`.

| Dialog control | Result and code path |
| --- | --- |
| **Refresh** | Increments local chat revision, shows loading, and reissues `mealshare_claim_messages` for the same claim. Useful after a failed fetch. `src/components/ClaimChat.tsx:14–30,46`. |
| **Message**, **Send** / **Sending…** | Text input is required and capped at 2,000 characters. Draft changes are local. `send` trims it and skips blank text; sends `mealshare_send_claim_message(claim_id, message_text)` and disables Send while pending. Success clears the draft and refreshes; failure shows **Could not send the message.** and retains the draft. `src/components/ClaimChat.tsx:32–42,50`. |
| **Close**, Escape, backdrop, Tab / Shift+Tab | Close calls the parent's `onClose`; Escape and a mouse-down on the backdrop also call it. Unmount stops chat polling and discards the local draft. `ModalShell` focuses the dialog on open, traps tab focus, locks background scrolling, and restores focus/scrolling on close. `src/components/ClaimChat.tsx:27–30,45–51`, `src/components/ModalShell.tsx:33–68,70–89`. |

### Notifications

`NotificationsPanel` loads `mealshare_my_notifications()` on open, revision change, and every 30 seconds. It expects title, message, timestamp, and `is_read`, then renders loading, empty, or an alert when loading fails. There is no row navigation or mark-all action. The listing and mark-read RPC bodies are missing locally. Some notification inserts can be verified separately in review SQL and the staging candidate. Sources: `src/components/NotificationsPanel.tsx:4–28,38–41`, `migrations/review/courier_delivery.sql:27,46`, `migrations/review/moderation.sql:39–40`, `supabase/migrations/20261201175306_mealshare_listing_safety.sql:76,104,123,146–151`.

| Control | Result and code path |
| --- | --- |
| **Refresh** | Available to every signed-in role, disabled while loading. Increments local `refresh` and reloads notifications. `src/components/NotificationsPanel.tsx:12–24,39`. |
| **Mark as read** | On unread rows labeled **New**; disables all mark buttons while one update is pending. `markRead` calls `mealshare_mark_notification_read(notification_id)`. Success refetches to reflect the read flag and remove the button. Failure shows **Could not update the notification.** and allows another attempt. The server ownership check and exact write are unverified. `src/components/NotificationsPanel.tsx:29–41`. |

## 8. Account and safety moderation

**Account** shows the current role, profile fields, and a recent activity count for public roles. Donors and receivers count returned `COMPLETED` claims, while couriers count `VERIFIED` or `DELIVERED` pickup rows. The screen describes the recent set as up to 200 requests or 100 pickups, respectively; the local claims RPC body is absent. Administrators do not see that activity card. The fields appear once `mealshare_account_details()` returns details, or the screen shows a load alert. Review SQL reads only the active mapped caller's profile. Sources: `src/components/AccountOverview.tsx:15–23,33–47`, `src/services/marketplace.ts:106–110,127–131`, `migrations/review/courier_location.sql:18–23`, `migrations/review/account_and_reports.sql:2–11,38`.

| Account control | Result and code path |
| --- | --- |
| **Full name**, **City**, **Organization**, **Phone number** | Editable by all roles after details load. Only name is required; max lengths are 150, 100, 150, and 30. Each change updates local `details` and clears the saved notice. The role itself has no edit control. `src/components/AccountOverview.tsx:43–47`. |
| **Save profile** / **Saving…** | `save` sends `mealshare_update_account(details)` with those four fields. Disabled while pending; success says **Profile saved.** Failure leaves inputs and shows a retry alert. Review SQL resolves the active caller, trims values, converts blank optional values to null, validates lengths, and updates that profile. The header keeps the app's existing `profile` object until it is reloaded by the auth path; there is no save callback to update it. `src/components/AccountOverview.tsx:24–32,46`, `src/components/AccountHome.tsx:46,107`, `migrations/review/account_and_reports.sql:13–22,39`. |

### Safety reports

Administrators can open **Safety reports**, see reported listing titles, reasons, statuses, and dates, then resolve an open report or remove its listing. Submitting a report alone leaves the listing visible. `ModerationPanel` calls `mealshare_moderation_reports()` at mount and after its local revision changes. Review SQL checks for an active mapped `ADMIN` and returns the latest 200 reports joined with listing titles. A failed load shows **Could not load reports.** and reopening the page reloads it. Sources: `src/components/AccountHome.tsx:44,108`, `src/components/ModerationPanel.tsx:11–19,32`, `migrations/review/moderation.sql:1–9,22`, `migrations/review/account_and_reports.sql:24–34`.

| Control on an `OPEN` report | Result and code path |
| --- | --- |
| **Mark resolved** | `resolve` calls `mealshare_resolve_report(report_id)`. The active admin check runs in review SQL, which updates the report to `RESOLVED` and adds an audit entry without changing the listing. Success refreshes the queue. Failure shows **Could not resolve this report.** and allows retry; mutation buttons are disabled while busy. `src/components/ModerationPanel.tsx:20–25,32`, `migrations/review/moderation.sql:10–25`. |
| **Remove listing**, **Keep listing** | Set or clear `confirmId` locally. The confirmation asks whether to remove the listing and reject pending requests. `src/components/ModerationPanel.tsx:10,32`. |
| **Confirm removal** | `remove` calls `mealshare_remove_reported_listing(report_id)`, disabled during a mutation. Review SQL requires an active admin, an open report, and a listing still `AVAILABLE`. It locks and rechecks rows, sets the listing `CANCELLED`, rejects pending requests, resolves all open reports for that listing, notifies the donor and affected receivers, and writes an audit entry. Success closes the prompt and refreshes. Failure explains that only available listings can be removed here, and keeps the confirmation for retry or dismissal. `src/components/ModerationPanel.tsx:26–32`, `migrations/review/moderation.sql:27–50`. |

## 9. What the repository verifies

The browser uses Supabase RPCs for shared state in both modes. Reviewed local implementations map the current identity to a MealShare profile, check active/unlocked status, and apply actor or ownership checks where the operation requires them. The public RPC wrappers in the review files delegate to those private functions. Presence of the client or a wrapper does not establish the currently deployed server body. The December 1 audit is a dated inventory, and the migration README states that this checkout lacks the complete hosted baseline. Sources: `src/services/supabase.ts:16–37`, `migrations/review/account_and_reports.sql:2–42`, `migrations/review/README.md:3–7`, `supabase/README.md:3–9`, `docs/operations/security-audit-2026-12-01.md:3–13`.

| Server evidence | RPCs and source |
| --- | --- |
| Caller only: profile lookup/creation and Firebase mapping | `mealshare_get_profile`, `mealshare_ensure_profile`, `mealshare_firebase_account`. Request inputs and client response checks in `src/services/auth.ts:55–75`, `src/services/firebaseAccount.ts:7–22`. The dated audit records a Firebase issuer/identity check without providing a complete bridge definition (`docs/operations/security-audit-2026-12-01.md:9–11`). |
| Caller only: categories, donor list and listing cancellation, jobs, code rotation, request list | `mealshare_categories`, `mealshare_my_donations`, `mealshare_cancel_donation`, `mealshare_runner_jobs`, `mealshare_rotate_pickup_code`, `mealshare_my_claims`. See `src/services/marketplace.ts:26–31,62–79,94–98,127–131`. |
| Caller only: messages and notification inbox | `mealshare_claim_messages`, `mealshare_send_claim_message`, `mealshare_my_notifications`, `mealshare_mark_notification_read`. See `src/components/ClaimChat.tsx:16–42`, `src/components/NotificationsPanel.tsx:12–36`. |
| Private review body, public wrapper absent here | `mealshare_list_available`, `mealshare_verify_pickup`, `mealshare_my_pickups`, `mealshare_update_pickup_location`. See `migrations/review/listing_donor_details.sql:1–9`, `migrations/review/courier_delivery.sql:2–29`, `migrations/review/courier_location.sql:1–23`. The review SQL for `mealshare_confirm_delivery` contains its public wrapper as well (`migrations/review/courier_delivery.sql:31–52`). |
| Candidate private bodies, hosted definitions unverifiable here | `mealshare_create_donation`, `mealshare_claim_for_pickup`, `mealshare_review_claim`, `mealshare_start_pickup`, `mealshare_cancel_claim`. The frontend calls these public names. The candidate replaces the relevant private functions. See `src/services/marketplace.ts:34–45,82–92,134–138`, `supabase/migrations/20261201175306_mealshare_listing_safety.sql:18–153`, `supabase/README.md:3–9`. |

The local test sources check the following. The test suite and hosted services were not run for this document.

| Test sources | What they cover |
| --- | --- |
| `src/services/auth.test.ts:6–27`, `src/services/googleAuth.test.ts:5–13`, `src/services/firebaseAuth.test.ts:5–12`, `src/services/firebaseAccount.test.ts:6–22` | Public role validation, metadata passed at sign-up, redirect input, Google settings, Firebase web configuration, and expected account responses with stubbed dependencies. They do not sign in to the hosted providers. |
| `src/services/listings.test.ts:6–28`, `src/services/marketplace.test.ts:6–28`, `src/domain/foodSafety.test.ts:7–27` | Presentation expiry, image URL and result validation, selected service payloads and ID validation, and local safety formatting and time rules. |
| `src/db/listingSafetyMigration.test.ts:40–148`, `src/db/coarseListingLocation.test.ts:29–56` | PGlite fixtures for candidate listing/safety writes and validation, deadlines, competing claims, access to safety rows, start/cancellation, and coarse discovery. No proof of deployment or concurrent use by two live accounts. |
| `src/domain/rules.test.ts:19–293` | Shared pure helpers including distance, plus prototype-only lifecycle helpers. Prototype OTP and claim tests are not evidence about the hosted RPCs. |

The review README records rolled-back transition checks and separate labeled manual-test records. Those are historical repository notes, and the test listings do not represent real food offers. Provider settings, production sign-in, the full multi-role browser journey, and completeness of database grants or migration history were not verified by this static trace. Sources: `migrations/review/README.md:3–7`, `supabase/README.md:3–9`, `docs/operations/security-audit-2026-12-01.md:7–13`.

## 10. Coverage by role and screen

The table covers the screen branches from `src/main.tsx:1–6` and `src/components/AccountHome.tsx:33–46,101–109` and the reachable child controls described above. “Yes” means the client renders the screen or control for that role when its stated conditions are met. Individual RPC permissions and evidence are documented in the corresponding section.

| Screen or interaction | Signed out / setup | Donor | Receiver | Courier | Admin | Control inventory |
| --- | --- | --- | --- | --- | --- | --- |
| Supabase Auth sign-in, sign-up and profile setup | Provider selected; session/profile conditions apply | Public signup role | Public signup role | Public signup role | Existing profile can be returned | §2, `src/AccountApp.tsx:144–176` |
| Firebase sign-in, connection retry and profile setup | Provider selected; session/profile conditions apply | Public profile role | Public profile role | Public profile role | Rejected by Firebase parser | §2, `src/FirebaseAccountApp.tsx:75–84`, `src/services/firebaseAccount.ts:19–22` |
| Shared header and sign-out | — | Yes | Yes | Yes | Yes, when profile accepted | §2–3, `src/components/AccountHome.tsx:33–46` |
| Discover Food and Live Map | — | Browse/save and donor hero | Browse/save/report/request | Browse/save/report | Browse/save/report | §3, `src/components/AccountHome.tsx:67–102`, `src/components/AvailableListings.tsx:111–144`, `src/components/ListingMap.tsx:9–28` |
| My Donations, listing editor, Share food, Feedback | — | Yes | — | — | — | §4, `src/components/DonorListings.tsx:49–56`, `src/components/DonationForm.tsx:50–71`, `src/components/DonorFeedback.tsx:17` |
| Food Requests / My Requests | — | Review, filter, chat | Start/cancel, filter, chat, rate | — | Shared filter/chat if rows are returned | §5, `src/components/ClaimsPanel.tsx:53–75` |
| Live Tracking / Courier Jobs | — | Tracking and verify if eligible | Tracking, code/share or delivery confirmation if eligible | Jobs, tracking, code/share and chat if eligible | Shared panel if rows returned | §6, `src/components/PickupsPanel.tsx:97–120` |
| Messages tab and Coordination Messages dialog | — | Via requests | Via requests | Via pickup rows, with Available jobs also rendered | Via returned requests, if any | §5–7, `src/components/AccountHome.tsx:104`, `src/components/ClaimsPanel.tsx:66–67`, `src/components/PickupsPanel.tsx:108`, `src/components/ClaimChat.tsx:45–51`, `src/components/ModalShell.tsx:33–89` |
| Notifications | — | Yes | Yes | Yes | Yes | §7, `src/components/NotificationsPanel.tsx:38–41` |
| Account | — | Profile and impact | Profile and impact | Profile and impact | Profile | §8, `src/components/AccountOverview.tsx:43–47` |
| Safety reports | — | — | — | — | Yes | §8, `src/components/ModerationPanel.tsx:32` |
