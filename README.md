# Resident Parking Manager

A lightweight, privacy-first, bilingual (**FI / EN**) guest parking board and interactive courtyard map for a housing community — designed for effortless all-ages use on phones and desktops, and built to run for **€0 on the Firebase Spark plan** (with Cloud Firestore hosted in **Finland, `europe-north1`**).

## Features

- **All-Ages Mobile-First UI:** Persistent 4-tab navigation (**Book / Requests / Bookings / My Space** · **Varaa / Pyynnöt / Varaukset / Oma paikka**), large readable text (`>=16px`), `>=48px` tap targets, confirmation dialogs on destructive actions, and plain everyday Finnish & English copy.
- **Interactive 29-Bay Courtyard Map + List View:**
  - House-front bays use apartment labels (`A1-1`, `A1-2`, `B2`–`I17`, `J18-1`–`K19-2`); central courtyard island bays use numbered labels (`22`–`29`).
  - Colorblind-safe live states: **Free** (`✓`), **Reserved** (car icon), **Closed** (dashed private bay), and **Your spot** (`★`).
- **Auto-Approved Free Windows & Partial Bookings:** Owners keep spots closed by default and can open a free window whenever they are away so neighbors can book all or part of it instantly — zero WhatsApp messages needed.
- **Demand-Driven Requests + WhatsApp Share (`wa.me`):** Post a request and share a pre-filled deep link (`/r/<id>`) to the community WhatsApp group. The first willing neighbor offers their default spot in one tap and reacts 👍 in WhatsApp.
- **One-Tap Reclaim:** If an owner's plans change, tapping **Reclaim spot** immediately returns the spot, re-opens the neighbor's request automatically, and prepares a ready-made WhatsApp message to notify them.
- **16+ Character Community Password Gate:** Residents enter a shared **16+ character community password** once per phone/browser (with Show/Hide toggle and browser password-manager autofill). **The password is never stored in this Git repository.**
- **Privacy by Design (GDPR / *Tietosuojalaki*):**
  - **Zero analytics & zero tracking:** Google Analytics is disabled and no Analytics SDK is bundled.
  - **Zero cookies:** Firebase Hosting static files, Cloud Firestore, and Firebase Auth (IndexedDB/localStorage persistence) do not set HTTP cookies.
  - **Zero external CDNs or fonts:** All UI assets and the tree-shaken Firebase App/Auth/Firestore SDK (`public/vendor/firebase-sdk.js`) are self-hosted on your own domain, enforced by strict `Content-Security-Policy` and `X-Robots-Tag: noindex, nofollow`.
  - **Zero PII collected:** No resident names, personal emails, phone numbers, or license plates.
  - **Database hosted in Finland (`europe-north1`):** All parking data in Cloud Firestore lives in Hamina, Finland.
  - **Automatic 7-day retention cleanup:** Past records older than 7 days are automatically purged.

---

## Hosting on Firebase (100% Free Spark Plan — No Credit Card)

This app uses **only Spark-plan services** (Firebase Hosting + Cloud Firestore + Firebase Authentication). **No Cloud Functions, no Secret Manager, and no credit card / billing account are required**, so you cannot be accidentally billed.

### 1. Create a Firebase Project (No Analytics, Spark Plan)

1. Open [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. Enter a project name (e.g. `my-community-parking`).
3. **Turn Google Analytics OFF** when prompted (no tracking or analytics).
4. Keep the project on the default **Spark (No-cost)** plan — do **not** link a Cloud Billing account or credit card.

### 2. Create Cloud Firestore in Finland (`europe-north1`)

1. In the Firebase Console, open **Build → Firestore Database** and click **Create database**.
2. Choose **Standard edition** and select location **`europe-north1` (Finland)**.
3. Start in **Production mode** (our `firestore.rules` will be deployed in step 5).

### 3. Enable Email/Password Sign-In (No Personal Accounts)

1. In the Firebase Console, open **Build → Authentication → Get started**.
2. Under **Sign-in method**, enable **Email/Password** (keep *Email link (passwordless sign-in)* **OFF**) and click **Save**.

### 4. Generate & Set Your 16+ Character Community Password (Now or Later)

**Never put the password in Git or in any file in this repository.** You can generate and set it now, or anytime later, directly in the Firebase Console:

1. Generate a strong random password (at least 16 characters) on your computer or in a password manager:

   ```bash
   # Option A (macOS / Linux / Git Bash — generates 22 random characters):
   openssl rand -base64 16

   # Option B (Node.js — generates 24 URL-safe random characters):
   node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"
   ```

2. In the Firebase Console, go to **Build → Authentication → Users** and click **Add user**:
   - **Email:** `residents@parking.local` *(shared synthetic community identifier — residents never see or type this)*
   - **Password:** paste your generated 16+ character password
3. Click **Add user**. Share the password with residents (e.g. in your community WhatsApp group or notice board).

> **Rotating the password later:** Open **Authentication → Users**, click the `⋮` menu on `residents@parking.local`, choose **Reset / Change password** (or delete and recreate the user with a new 16+ character password). No code change or redeploy is needed.

### 5. Deploy to Firebase Hosting & Firestore Rules

Install the Firebase CLI once if you don't already have it:

```bash
npm install -g firebase-tools
firebase login
```

From the repository root, link your Firebase project and deploy:

```bash
firebase use --add    # select your Firebase project (saved to local gitignored .firebaserc)
firebase deploy
```

That's it! Because Firebase Hosting serves `/__/firebase/init.json` automatically on your own domain, **you do not need to edit any config file or run a build step** before deploying. Your live URL will be `https://<your-project-id>.web.app`.

*(If you ever need to rebuild the self-hosted Firebase SDK bundle after updating the `firebase` devDependency, run `npm install && npm run build:sdk`.)*

### 6. Optional: Enable Firestore Automatic 7-Day TTL Policy

Every booking, request, and availability window already includes an `expireAt` timestamp set to `endMs + 7 days`, and the app also cleans up expired records automatically in the background. To let Firestore purge expired documents server-side too (free on Spark):

1. Open **Firestore Database → Time-to-live (TTL)** in the Firebase Console.
2. Add a TTL policy on field **`expireAt`** for collections:
   - `bookings`
   - `requests`
   - `availabilityWindows`

### 7. Optional: Customize Spot Labels or Ownership Without Redeploying

To rename any spot label or change default apartment ownership later in Firestore, create a document at **`config/layoutOverrides`** in the Firebase Console:

```json
{
  "spotLabels": {
    "26": "26"
  },
  "spotOwners": {
    "26": "D7"
  }
}
```

---

## Local Development, Tests & Optional Self-Hosting (Node / Docker)

The repository still includes a lightweight local Node.js + SQLite server (`src/server.js`, requires Node `>= 22.5`) for fast local development, automated testing, or optional self-hosting on a Finnish VPS/Debian server:

```bash
# Run automated tests (API, 16+ char password gate, FI/EN parity, zero external URLs)
npm test

# Start local dev server (generates a temporary 24-char password if COMMUNITY_PASSWORD is unset)
COMMUNITY_PASSWORD="replace-with-your-16-char-secret" DATA_DIR=./data npm start
```

For optional Docker self-hosting, copy `.env.example` to `.env`, set a 16+ character `COMMUNITY_PASSWORD`, and run `docker compose up -d --build`.
