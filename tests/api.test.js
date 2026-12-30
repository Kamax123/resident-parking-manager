import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../src/server.js';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rpm-test-'));
}

const TEST_PASSWORD = 'TestCommunityPass!2026';

async function startTestServer(extraEnv = {}) {
  const dataDir = makeTempDir();
  const app = createApp({
    PORT: '0',
    HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    COMMUNITY_PASSWORD: TEST_PASSWORD,
    RETENTION_DAYS: '7',
    ...extraEnv,
  });

  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const addr = app.server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    app,
    baseUrl,
    dataDir,
    async cleanup() {
      await app.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

async function api(baseUrl, pathname, { method = 'GET', token = '', body = undefined } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

test('Privacy headers, zero Set-Cookie, 16+ char password verification & rate limiting', async () => {
  const ctx = await startTestServer();
  try {
    const health = await api(ctx.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.headers.get('set-cookie'), null);
    assert.equal(health.headers.get('x-robots-tag'), 'noindex, nofollow');

    const robots = await api(ctx.baseUrl, '/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.text, /Disallow: \//);

    // Unauthenticated access denied
    const unauth = await api(ctx.baseUrl, '/api/bootstrap');
    assert.equal(unauth.status, 401);

    // Short password (<16 chars) rejected with 400 PASSWORD_TOO_SHORT
    const shortPwd = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: 'too-short' },
    });
    assert.equal(shortPwd.status, 400);
    assert.equal(shortPwd.json.error, 'PASSWORD_TOO_SHORT');

    // Wrong 16+ char password returns 401 INVALID_PASSWORD
    const badPwd = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: 'WrongCommunityPassword99' },
    });
    assert.equal(badPwd.status, 401);
    assert.equal(badPwd.json.error, 'INVALID_PASSWORD');
    assert.equal(badPwd.headers.get('set-cookie'), null);

    // Correct 16+ char password issues bearer token without any cookie
    const goodPwd = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: TEST_PASSWORD },
    });
    assert.equal(goodPwd.status, 200);
    assert.ok(goodPwd.json.token);
    assert.equal(goodPwd.headers.get('set-cookie'), null);
    assert.equal(goodPwd.json.spots.length, 29);
    assert.equal(goodPwd.json.apartments.length, 19);

    // Verify default labels: house-front D6 and courtyard island 26
    const spotD6 = goodPwd.json.spots.find((s) => s.id === 'D6');
    const spot26 = goodPwd.json.spots.find((s) => s.id === '26');
    assert.equal(spotD6.label, 'D6');
    assert.equal(spotD6.planId, 'AP7');
    assert.equal(spot26.label, '26');
    assert.equal(spot26.planId, 'AP26');

    // Rate limiting after 10 failed attempts
    for (let i = 0; i < 10; i++) {
      const r = await api(ctx.baseUrl, '/api/auth/verify', {
        method: 'POST',
        body: { password: 'WrongCommunityPassword99' },
      });
      assert.equal(r.status, 401);
    }
    const blocked = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: TEST_PASSWORD },
    });
    assert.equal(blocked.status, 429);
  } finally {
    await ctx.cleanup();
  }
});

test('Auto-approved availability window, partial booking, and reclaim split', async () => {
  const ctx = await startTestServer();
  try {
    const { json: auth } = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: TEST_PASSWORD },
    });
    const token = auth.token;

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const winStart = now + 2 * hour;
    const winEnd = now + 10 * hour;

    // D7 cannot open someone else's front spot (C4) or an unconfigured courtyard spot (28)
    const forbidFront = await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: 'C4', ownerApt: 'D7', startMs: winStart, endMs: winEnd },
    });
    assert.equal(forbidFront.status, 403);
    assert.equal(forbidFront.json.error, 'NOT_SPOT_OWNER');

    const forbidIsland = await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: '28', ownerApt: 'D7', startMs: winStart, endMs: winEnd },
    });
    assert.equal(forbidIsland.status, 403);
    assert.equal(forbidIsland.json.error, 'NOT_SPOT_OWNER');

    // D7 also cannot claim another apartment's front spot (C4) in settings
    const forbidSetting = await api(ctx.baseUrl, '/api/apartments/D7/settings', {
      method: 'PUT',
      token,
      body: { defaultSpotId: 'C4' },
    });
    assert.equal(forbidSetting.status, 403);
    assert.equal(forbidSetting.json.error, 'NOT_SPOT_OWNER');

    // Configure D7's courtyard spot -> 26, then D7 opens spot 26 for 8 hours
    await api(ctx.baseUrl, '/api/apartments/D7/settings', {
      method: 'PUT',
      token,
      body: { defaultSpotId: '26' },
    });
    const avail = await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: '26', ownerApt: 'D7', startMs: winStart, endMs: winEnd, note: 'Weekend away' },
    });
    assert.equal(avail.status, 201);

    // Another apartment (B2) cannot close D7's availability window
    const forbidClose = await api(ctx.baseUrl, `/api/availability/${avail.json.id}?ownerApt=B2`, {
      method: 'DELETE',
      token,
    });
    assert.equal(forbidClose.status, 403);
    assert.equal(forbidClose.json.error, 'NOT_SPOT_OWNER');

    // Bootstrap for first 3 hours shows spot 26 as free, D6 as closed
    const boot1 = await api(ctx.baseUrl, `/api/bootstrap?start=${winStart}&end=${winStart + 3 * hour}`, { token });
    assert.equal(boot1.status, 200);
    assert.equal(boot1.json.spotStates['26'].state, 'free');
    assert.equal(boot1.json.spotStates['D6'].state, 'closed');

    // B2 instantly reserves spot 26 for the middle 2 hours
    const bookStart = winStart + 2 * hour;
    const bookEnd = winStart + 4 * hour;
    const booked = await api(ctx.baseUrl, '/api/bookings/instant', {
      method: 'POST',
      token,
      body: { spotId: '26', borrowerApt: 'B2', startMs: bookStart, endMs: bookEnd, note: 'Guest visiting' },
    });
    assert.equal(booked.status, 201);
    assert.equal(booked.json.lenderApt, 'D7');
    assert.equal(booked.json.borrowerApt, 'B2');

    // Overlapping instant booking fails with 409
    const dupBook = await api(ctx.baseUrl, '/api/bookings/instant', {
      method: 'POST',
      token,
      body: { spotId: '26', borrowerApt: 'C4', startMs: bookStart + 1000, endMs: bookEnd, note: '' },
    });
    assert.equal(dupBook.status, 409);

    // Remaining hours AFTER B2's booking still show spot 26 as free!
    const bootAfter = await api(ctx.baseUrl, `/api/bootstrap?start=${bookEnd}&end=${winEnd}`, { token });
    assert.equal(bootAfter.json.spotStates['26'].state, 'free');

    // D7 reclaims B2's booking -> cancels booking, splits window, opens request for B2
    const reclaimed = await api(ctx.baseUrl, `/api/bookings/${booked.json.id}/reclaim`, {
      method: 'POST',
      token,
      body: { lenderApt: 'D7' },
    });
    assert.equal(reclaimed.status, 200);
    assert.equal(reclaimed.json.booking.status, 'reclaimed');
    assert.equal(reclaimed.json.reopenedRequest.requesterApt, 'B2');
    assert.equal(reclaimed.json.reopenedRequest.status, 'open');

    // Reclaimed time slot is now closed (not immediately re-bookable), while remaining hours stay free
    const bootMid = await api(ctx.baseUrl, `/api/bootstrap?start=${bookStart}&end=${bookEnd}`, { token });
    assert.equal(bootMid.json.spotStates['26'].state, 'closed');
    const bootTail = await api(ctx.baseUrl, `/api/bootstrap?start=${bookEnd}&end=${winEnd}`, { token });
    assert.equal(bootTail.json.spotStates['26'].state, 'free');
  } finally {
    await ctx.cleanup();
  }
});

test('Request + WhatsApp deep-link offer, double-offer 409 protection, reclaim & retention purge', async () => {
  const ctx = await startTestServer();
  try {
    const { json: auth } = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: TEST_PASSWORD },
    });
    const token = auth.token;

    // Save default spot for D7 -> 26
    const setSpot = await api(ctx.baseUrl, '/api/apartments/D7/settings', {
      method: 'PUT',
      token,
      body: { defaultSpotId: '26' },
    });
    assert.equal(setSpot.status, 200);
    assert.equal(setSpot.json.defaultSpotId, '26');

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const reqStart = now + 3 * hour;
    const reqEnd = now + 7 * hour;

    // B2 creates request
    const createdReq = await api(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token,
      body: { requesterApt: 'B2', startMs: reqStart, endMs: reqEnd, note: 'Family visiting' },
    });
    assert.equal(createdReq.status, 201);
    const reqId = createdReq.json.id;

    // Deep-link fetch returns open request
    const fetched = await api(ctx.baseUrl, `/api/requests/${reqId}`, { token });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.json.request.status, 'open');
    assert.equal(fetched.json.booking, null);

    // D7 cannot offer someone else's spot (28 or C4)
    const forbidOffer = await api(ctx.baseUrl, `/api/requests/${reqId}/offer`, {
      method: 'POST',
      token,
      body: { lenderApt: 'D7', spotId: '28' },
    });
    assert.equal(forbidOffer.status, 403);
    assert.equal(forbidOffer.json.error, 'NOT_SPOT_OWNER');

    // D7 offers spot 26
    const offer1 = await api(ctx.baseUrl, `/api/requests/${reqId}/offer`, {
      method: 'POST',
      token,
      body: { lenderApt: 'D7', spotId: '26' },
    });
    assert.equal(offer1.status, 201);
    assert.equal(offer1.json.request.status, 'filled');
    assert.equal(offer1.json.booking.spotId, '26');

    // Second neighbor (D6) attempting to offer on same request gets 409 with current booking details
    const offer2 = await api(ctx.baseUrl, `/api/requests/${reqId}/offer`, {
      method: 'POST',
      token,
      body: { lenderApt: 'D6', spotId: 'D6' },
    });
    assert.equal(offer2.status, 409);
    assert.equal(offer2.json.error, 'REQUEST_ALREADY_FILLED');
    assert.equal(offer2.json.booking.spotId, '26');

    // D7 reclaims -> original request flips back to open
    const reclaim = await api(ctx.baseUrl, `/api/bookings/${offer1.json.booking.id}/reclaim`, {
      method: 'POST',
      token,
      body: { lenderApt: 'D7' },
    });
    assert.equal(reclaim.status, 200);
    assert.equal(reclaim.json.reopenedRequest.id, reqId);
    assert.equal(reclaim.json.reopenedRequest.status, 'open');

    // D6 can now fulfill the re-opened request with spot D6!
    const offer3 = await api(ctx.baseUrl, `/api/requests/${reqId}/offer`, {
      method: 'POST',
      token,
      body: { lenderApt: 'D6', spotId: 'D6' },
    });
    assert.equal(offer3.status, 201);
    assert.equal(offer3.json.booking.spotId, 'D6');

    // Retention purge cleans up records older than 7 days
    const oldStart = now - 10 * 24 * hour;
    const oldEnd = now - 9 * 24 * hour;
    ctx.app.store.createRequest({ requesterApt: 'A1', startMs: oldStart, endMs: oldEnd, note: 'Old' });
    const purged = ctx.app.store.purgeExpired(now);
    assert.equal(purged.deletedRequests, 1);
  } finally {
    await ctx.cleanup();
  }
});

test('Partial multi-day weekend booking tracks remaining free segments accurately', async () => {
  const ctx = await startTestServer();
  try {
    const { json: auth } = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: TEST_PASSWORD },
    });
    const token = auth.token;

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    // Configure D7's courtyard spot -> 26 and open for a 48-hour weekend window
    await api(ctx.baseUrl, '/api/apartments/D7/settings', {
      method: 'PUT',
      token,
      body: { defaultSpotId: '26' },
    });
    const friStart = now + 2 * hour;
    const sunEnd = friStart + 48 * hour;

    const avail = await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: '26', ownerApt: 'D7', startMs: friStart, endMs: sunEnd, note: 'Away all weekend' },
    });
    assert.equal(avail.status, 201);
    assert.equal(avail.json.remainingSegments.length, 1);

    // B2 books Saturday afternoon (16h..20h into the window)
    const satStart = friStart + 16 * hour;
    const satEnd = friStart + 20 * hour;
    const b1 = await api(ctx.baseUrl, '/api/bookings/instant', {
      method: 'POST',
      token,
      body: { spotId: '26', borrowerApt: 'B2', startMs: satStart, endMs: satEnd, note: 'Sat guest' },
    });
    assert.equal(b1.status, 201);

    // C4 books Sunday afternoon (40h..44h into the window)
    const sunStart = friStart + 40 * hour;
    const sunAfternoonEnd = friStart + 44 * hour;
    const b2 = await api(ctx.baseUrl, '/api/bookings/instant', {
      method: 'POST',
      token,
      body: { spotId: '26', borrowerApt: 'C4', startMs: sunStart, endMs: sunAfternoonEnd, note: 'Sun guest' },
    });
    assert.equal(b2.status, 201);

    // Overlapping sub-booking fails with 409
    const overlap = await api(ctx.baseUrl, '/api/bookings/instant', {
      method: 'POST',
      token,
      body: { spotId: '26', borrowerApt: 'A1', startMs: satStart + hour, endMs: satEnd + hour },
    });
    assert.equal(overlap.status, 409);

    // Bootstrap reports 3 remaining free segments and 2 booked segments on spot 26's window
    const boot = await api(ctx.baseUrl, `/api/bootstrap?start=${friStart}&end=${friStart + 4 * hour}`, { token });
    const win = boot.json.availabilityWindows.find((w) => w.spotId === '26');
    assert.equal(win.bookedSegments.length, 2);
    assert.equal(win.remainingSegments.length, 3);
    assert.deepEqual(win.remainingSegments, [
      { startMs: friStart, endMs: satStart },
      { startMs: satEnd, endMs: sunStart },
      { startMs: sunAfternoonEnd, endMs: sunEnd },
    ]);
  } finally {
    await ctx.cleanup();
  }
});

test('Automated random assignment on request and auto-fulfill when opening a free window', async () => {
  const ctx = await startTestServer();
  try {
    const { json: auth } = await api(ctx.baseUrl, '/api/auth/verify', {
      method: 'POST',
      body: { password: TEST_PASSWORD },
    });
    const token = auth.token;

    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const winStart = now + 4 * hour;
    const winEnd = winStart + 48 * hour;

    // Two neighbors open free weekend spots: D7 -> 26, E8 -> 22
    await api(ctx.baseUrl, '/api/apartments/D7/settings', {
      method: 'PUT',
      token,
      body: { defaultSpotId: '26' },
    });
    await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: '26', ownerApt: 'D7', startMs: winStart, endMs: winEnd },
    });
    await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: '22', ownerApt: 'E8', startMs: winStart, endMs: winEnd },
    });

    const satStart = winStart + 12 * hour;
    const satEnd = winStart + 16 * hour;

    // B2 requests Saturday 4h -> automatically assigned either 26 or 22 (no open request!)
    const r1 = await api(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token,
      body: { requesterApt: 'B2', startMs: satStart, endMs: satEnd, note: 'Sat visitor' },
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.json.autoAssigned, true);
    assert.equal(r1.json.request, null);
    assert.ok(['26', '22'].includes(r1.json.booking.spotId));

    // C4 requests the SAME Saturday 4h -> automatically assigned the OTHER remaining free spot
    const r2 = await api(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token,
      body: { requesterApt: 'C4', startMs: satStart, endMs: satEnd, note: 'Another guest' },
    });
    assert.equal(r2.status, 201);
    assert.equal(r2.json.autoAssigned, true);
    assert.notEqual(r2.json.booking.spotId, r1.json.booking.spotId);
    assert.ok(['26', '22'].includes(r2.json.booking.spotId));

    // A1 requests the SAME Saturday 4h -> both spots are now taken for those hours, so opens a normal request
    const r3 = await api(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token,
      body: { requesterApt: 'A1', startMs: satStart, endMs: satEnd, note: 'Third guest' },
    });
    assert.equal(r3.status, 201);
    assert.equal(r3.json.autoAssigned, false);
    assert.equal(r3.json.booking, null);
    assert.equal(r3.json.request.status, 'open');

    // Requester's OWN open spot is never auto-assigned to themselves (E8 requests Sunday when only D7 & E8 are free; let's test when only E8 is free on a separate window)
    const nextWeekStart = winEnd + 24 * hour;
    const nextWeekEnd = nextWeekStart + 6 * hour;
    await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: 'D6', ownerApt: 'D6', startMs: nextWeekStart, endMs: nextWeekEnd },
    });
    const selfReq = await api(ctx.baseUrl, '/api/requests', {
      method: 'POST',
      token,
      body: { requesterApt: 'D6', startMs: nextWeekStart, endMs: nextWeekEnd },
    });
    assert.equal(selfReq.status, 201);
    assert.equal(selfReq.json.autoAssigned, false);

    // Now F10 opens spot F10 for the whole weekend -> automatically fulfills A1's open Saturday request while leaving Fri/Sun free!
    const f10Avail = await api(ctx.baseUrl, '/api/availability', {
      method: 'POST',
      token,
      body: { spotId: 'F10', ownerApt: 'F10', startMs: winStart, endMs: winEnd },
    });
    assert.equal(f10Avail.status, 201);
    assert.equal(f10Avail.json.autoFulfilledBookings.length, 1);
    assert.equal(f10Avail.json.autoFulfilledBookings[0].borrowerApt, 'A1');
    assert.equal(f10Avail.json.autoFulfilledBookings[0].spotId, 'F10');
    assert.equal(f10Avail.json.remainingSegments.length, 2);
  } finally {
    await ctx.cleanup();
  }
});

