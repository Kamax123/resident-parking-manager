import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildYardLayout } from '../public/yardLayout.js';
import {
  MIN_PASSWORD_LENGTH,
  computeBootstrapFromCollections,
  computeWindowSegments,
  buildApartmentSettingsMap,
  getOwnedSpotIds,
  sanitizeNote,
  validateInterval,
} from '../public/parkingLogic.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('Firebase Spark configuration enforces privacy, zero analytics, no Cloud Functions, and /r/** rewrites', () => {
  const firebaseJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'firebase.json'), 'utf8'));
  assert.equal(firebaseJson.hosting.public, 'public');
  assert.equal(firebaseJson.functions, undefined, 'Spark-only deployment must not require Cloud Functions');
  assert.ok(
    firebaseJson.hosting.rewrites.some((r) => r.source === '/r/**' && r.destination === '/index.html'),
    'Deep links /r/** must rewrite to /index.html'
  );

  const globalHeaders = firebaseJson.hosting.headers.find((h) => h.source === '**')?.headers || [];
  const headerMap = Object.fromEntries(globalHeaders.map((h) => [h.key.toLowerCase(), h.value]));
  assert.equal(headerMap['x-robots-tag'], 'noindex, nofollow');
  assert.equal(headerMap['referrer-policy'], 'no-referrer');
  assert.equal(headerMap['x-frame-options'], 'DENY');
  assert.ok(headerMap['content-security-policy'], 'CSP must be set');
  assert.doesNotMatch(headerMap['content-security-policy'], /google-analytics|googletagmanager/i);

  const jsHeaders = firebaseJson.hosting.headers.find((h) => h.source === '/*.js')?.headers || [];
  const cssHeaders = firebaseJson.hosting.headers.find((h) => h.source === '/*.css')?.headers || [];
  assert.ok(jsHeaders.some((h) => h.key === 'Cache-Control' && h.value === 'no-cache'));
  assert.ok(cssHeaders.some((h) => h.key === 'Cache-Control' && h.value === 'no-cache'));

  const robots = fs.readFileSync(path.join(ROOT_DIR, 'public/robots.txt'), 'utf8');
  assert.match(robots, /Disallow:\s*\//);

  const rules = fs.readFileSync(path.join(ROOT_DIR, 'firestore.rules'), 'utf8');
  assert.match(rules, /request\.auth\s*!=\s*null/);
  assert.match(rules, /request\.auth\.uid\s*==\s*'[A-Za-z0-9]+'/);
  assert.match(rules, /keys\(\)\.hasOnly/);
  assert.match(rules, /allow read, write:\s*if false;/);

  // Ensure self-hosted Firebase SDK bundle exists and contains zero Google Analytics endpoints
  const sdkPath = path.join(ROOT_DIR, 'public/vendor/firebase-sdk.js');
  assert.ok(fs.existsSync(sdkPath), 'Self-hosted Firebase SDK bundle must exist');
  const sdk = fs.readFileSync(sdkPath, 'utf8');
  assert.doesNotMatch(sdk, /google-analytics\.com/i);

  // Ensure no password is stored in firebase-config.js or .env.example
  const fbConfigSrc = fs.readFileSync(path.join(ROOT_DIR, 'public/firebase-config.js'), 'utf8');
  assert.doesNotMatch(fbConfigSrc, /measurementId\s*:/);
  const envExample = fs.readFileSync(path.join(ROOT_DIR, '.env.example'), 'utf8');
  assert.match(envExample, /^COMMUNITY_PASSWORD=\s*$/m, '.env.example must leave COMMUNITY_PASSWORD empty');
});

test('Shared parkingLogic computes spot states and partial window segments accurately for Firebase mode', () => {
  assert.equal(MIN_PASSWORD_LENGTH, 16);

  const layout = buildYardLayout({ spotLabels: { '26': '26-Guest' } });
  assert.equal(layout.apartments.length, 19);
  assert.equal(layout.spots.length, 29);
  assert.equal(layout.spots.find((s) => s.id === '26').label, '26-Guest');

  const aptSettings = buildApartmentSettingsMap(layout, [{ apartmentId: 'D7', defaultSpotId: '26' }]);
  assert.equal(aptSettings.D7, '26');
  const d7Owned = getOwnedSpotIds(layout, aptSettings, 'D7');
  assert.ok(d7Owned.has('D7'));
  assert.ok(d7Owned.has('26'));
  assert.ok(!d7Owned.has('C4'));

  const now = 1_800_000_000_000;
  const hour = 60 * 60 * 1000;
  const winStart = now + 2 * hour;
  const winEnd = winStart + 10 * hour;

  const { remainingSegments, bookedSegments } = computeWindowSegments(winStart, winEnd, [
    { id: 'b1', borrowerApt: 'B2', startMs: winStart + 2 * hour, endMs: winStart + 4 * hour },
  ]);
  assert.equal(bookedSegments.length, 1);
  assert.deepEqual(remainingSegments, [
    { startMs: winStart, endMs: winStart + 2 * hour },
    { startMs: winStart + 4 * hour, endMs: winEnd },
  ]);

  const boot = computeBootstrapFromCollections({
    layout,
    apartmentSettings: aptSettings,
    rawWindows: [
      { id: 'w1', spotId: '26', ownerApt: 'D7', startMs: winStart, endMs: winEnd, note: 'Away', status: 'active', createdAt: now },
    ],
    rawRequests: [
      { id: 'r1', requesterApt: 'C4', startMs: winStart + hour, endMs: winStart + 3 * hour, note: 'Guest', status: 'open', createdAt: now },
    ],
    rawBookings: [
      {
        id: 'b1',
        spotId: '26',
        lenderApt: 'D7',
        borrowerApt: 'B2',
        startMs: winStart + 2 * hour,
        endMs: winStart + 4 * hour,
        note: '',
        sourceType: 'availability',
        sourceId: 'w1',
        status: 'confirmed',
        createdAt: now,
      },
    ],
    queryStartMs: winStart + 5 * hour,
    queryEndMs: winStart + 8 * hour,
    now,
  });

  assert.equal(boot.spotStates['26'].state, 'free');
  assert.equal(boot.spotStates['D6'].state, 'closed');
  assert.equal(boot.openRequests.length, 1);
  assert.equal(boot.confirmedBookings.length, 1);
  assert.equal(boot.availabilityWindows[0].remainingSegments.length, 2);

  assert.equal(sanitizeNote('  Hello\nWorld  '), 'Hello World');
  assert.throws(() => validateInterval(winEnd, winStart), /End time must be after start time/);
});
