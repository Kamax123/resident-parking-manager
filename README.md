# Resident Parking Manager

A lightweight, privacy-first, bilingual (**FI / EN**) guest parking board and interactive courtyard map for a housing community — built to run locally on a Debian server with Docker.

## Features

- **Interactive 29-bay Courtyard Map:**
  - House-front bays use apartment labels (`A1-1`, `A1-2`, `B2`–`I17`, `J18-1`–`K19-2`).
  - Central courtyard island bays use numbered labels (`22`–`29`).
  - Color-coded live states: **Free** (owner opened an auto-approved time window), **Taken** (confirmed loan), and **Closed** (private by default).
- **Optional Auto-Approved Free Windows:** Owners keep spots closed by default and can optionally open a time window whenever they know their spot is free so neighbors can book it instantly with zero WhatsApp messages.
- **Demand-Driven Requests + WhatsApp Share (`wa.me`):** Post a request and share a pre-filled deep link (`/r/<id>`) to the community WhatsApp group. The first willing neighbor offers their default spot in one tap and reacts 👍 in WhatsApp.
- **One-Tap Reclaim:** If an owner's plans change, tapping **Reclaim spot** immediately returns the spot, re-opens the neighbor's request automatically, and prepares a ready-made WhatsApp message to notify them.
- **Privacy by Design (GDPR / *Tietosuojalaki*):**
  - **Zero cookies** (`Set-Cookie` is never sent; preferences & PIN session live only in browser `localStorage`).
  - **Zero external CDNs, fonts, or analytics** (100% self-contained assets, `X-Robots-Tag: noindex, nofollow`).
  - **Zero PII collected** (no names, phone numbers, emails, or license plates).
  - **Automatic retention purge** removes past records after `RETENTION_DAYS` (default `7` days).

## Running on Debian with Docker (Port 5050)

1. Prepare the persistent appdata folder on your Debian host (owned by UID/GID `1000`, matching the container's `node` user):

   ```bash
   sudo mkdir -p /srv/docker/appdata/resident-parking-manager
   sudo chown -R 1000:1000 /srv/docker/appdata/resident-parking-manager
   ```

2. Create your `.env` file from `.env.example` and set a real community PIN:

   ```bash
   cp .env.example .env
   nano .env
   ```

3. Build and start the container on port `5050`:

   ```bash
   docker compose up -d --build
   ```

4. Verify it is healthy:

   ```bash
   curl http://localhost:5050/api/health
   ```

The SQLite database is persisted at `/srv/docker/appdata/resident-parking-manager/parking.sqlite`.

## Customizing Spot Labels Without Rebuilding

If you want to rename any spot label or change default apartment ownership later, create `/srv/docker/appdata/resident-parking-manager/layout-overrides.json` and restart the container:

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

## Local Development & Tests

Requires Node.js `>= 22.5` (uses built-in `node:sqlite`, zero external npm dependencies):

```bash
COMMUNITY_PIN=1234 DATA_DIR=./data npm start
npm test
```
