import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

const MAX_NOTE_LEN = 80;
const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days max interval

export class AppError extends Error {
  constructor(status, code, message, extra = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function sanitizeNote(note) {
  if (typeof note !== 'string') return '';
  return note.replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_NOTE_LEN);
}

function validateInterval(startMs, endMs) {
  const s = Number(startMs);
  const e = Number(endMs);
  if (!Number.isFinite(s) || !Number.isFinite(e) || !Number.isInteger(s) || !Number.isInteger(e)) {
    throw new AppError(400, 'INVALID_INTERVAL', 'startMs and endMs must be valid integer timestamps');
  }
  if (e <= s) {
    throw new AppError(400, 'INVALID_INTERVAL', 'End time must be after start time');
  }
  if (e - s > MAX_WINDOW_MS) {
    throw new AppError(400, 'INTERVAL_TOO_LONG', 'Time interval cannot exceed 30 days');
  }
  return { startMs: s, endMs: e };
}

export function createStore(dbPath, layout, retentionDays = 7) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS apartment_settings (
      apartment_id TEXT PRIMARY KEY,
      default_spot_id TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS availability_windows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spot_id TEXT NOT NULL,
      owner_apt TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_avail_spot_time
      ON availability_windows (spot_id, status, start_ms, end_ms);

    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_apt TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_req_status_time
      ON requests (status, start_ms, end_ms);

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      spot_id TEXT NOT NULL,
      lender_apt TEXT NOT NULL,
      borrower_apt TEXT NOT NULL,
      start_ms INTEGER NOT NULL,
      end_ms INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL,
      source_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_book_spot_time
      ON bookings (spot_id, status, start_ms, end_ms);
  `);

  const apartmentSet = new Set(layout.apartments.map((a) => a.id));
  const spotMap = new Map(layout.spots.map((s) => [s.id, s]));

  function assertApartment(apt) {
    if (typeof apt !== 'string' || !apartmentSet.has(apt)) {
      throw new AppError(400, 'INVALID_APARTMENT', `Unknown apartment: ${apt}`);
    }
    return apt;
  }

  function assertSpot(spotId) {
    if (typeof spotId !== 'string' || !spotMap.has(spotId)) {
      throw new AppError(400, 'INVALID_SPOT', `Unknown parking spot: ${spotId}`);
    }
    return spotId;
  }

  function runInTransaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback errors if transaction already closed
      }
      throw err;
    }
  }

  function getApartmentSettings() {
    const rows = db.prepare('SELECT apartment_id, default_spot_id, updated_at FROM apartment_settings').all();
    const map = {};
    for (const apt of layout.apartments) {
      map[apt.id] = apt.defaultSpot;
    }
    for (const row of rows) {
      if (spotMap.has(row.default_spot_id)) {
        map[row.apartment_id] = row.default_spot_id;
      }
    }
    return map;
  }

  function getOwnedSpotIds(aptId) {
    const owned = new Set();
    const settings = getApartmentSettings();
    for (const spot of layout.spots) {
      if (spot.defaultApt === aptId) {
        owned.add(spot.id);
      }
    }
    const configured = settings[aptId];
    if (configured) {
      const spot = spotMap.get(configured);
      if (spot && (!spot.defaultApt || spot.defaultApt === aptId)) {
        owned.add(configured);
      }
    }
    return owned;
  }

  function isSpotOwnedBy(spotId, aptId) {
    return getOwnedSpotIds(aptId).has(spotId);
  }

  function setApartmentDefaultSpot(aptId, spotId) {
    assertApartment(aptId);
    assertSpot(spotId);
    const spot = spotMap.get(spotId);
    if (spot.defaultApt && spot.defaultApt !== aptId) {
      throw new AppError(403, 'NOT_SPOT_OWNER', 'You cannot select another apartment\'s parking spot');
    }
    const now = Date.now();
    db.prepare(`
      INSERT INTO apartment_settings (apartment_id, default_spot_id, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(apartment_id) DO UPDATE SET
        default_spot_id = excluded.default_spot_id,
        updated_at = excluded.updated_at
    `).run(aptId, spotId, now);
    return { apartmentId: aptId, defaultSpotId: spotId, updatedAt: now };
  }

  function computeSpotStates(queryStartMs, queryEndMs) {
    const { startMs, endMs } = validateInterval(queryStartMs, queryEndMs);

    const overlappingBookings = db.prepare(`
      SELECT * FROM bookings
      WHERE status = 'confirmed' AND start_ms < ? AND end_ms > ?
      ORDER BY start_ms ASC
    `).all(endMs, startMs);

    const coveringWindows = db.prepare(`
      SELECT * FROM availability_windows
      WHERE status = 'active' AND start_ms <= ? AND end_ms >= ?
      ORDER BY created_at DESC
    `).all(startMs, endMs);

    const bookingBySpot = new Map();
    for (const b of overlappingBookings) {
      if (!bookingBySpot.has(b.spot_id)) {
        bookingBySpot.set(b.spot_id, b);
      }
    }

    const windowBySpot = new Map();
    for (const w of coveringWindows) {
      if (!windowBySpot.has(w.spot_id)) {
        windowBySpot.set(w.spot_id, w);
      }
    }

    const states = {};
    for (const spot of layout.spots) {
      const booking = bookingBySpot.get(spot.id);
      if (booking) {
        states[spot.id] = {
          state: 'taken',
          booking: formatBooking(booking),
          availability: null,
        };
        continue;
      }
      const win = windowBySpot.get(spot.id);
      if (win) {
        states[spot.id] = {
          state: 'free',
          booking: null,
          availability: formatAvailability(win),
        };
        continue;
      }
      states[spot.id] = {
        state: 'closed',
        booking: null,
        availability: null,
      };
    }
    return states;
  }

  function computeWindowSegments(winStartMs, winEndMs, spotBookings) {
    let remaining = [{ startMs: winStartMs, endMs: winEndMs }];
    const booked = [];

    for (const b of spotBookings) {
      const bStart = Number(b.start_ms);
      const bEnd = Number(b.end_ms);
      if (bStart >= winEndMs || bEnd <= winStartMs) continue;

      booked.push({
        id: Number(b.id),
        borrowerApt: b.borrower_apt,
        startMs: Math.max(winStartMs, bStart),
        endMs: Math.min(winEndMs, bEnd),
      });

      const next = [];
      for (const seg of remaining) {
        if (bEnd <= seg.startMs || bStart >= seg.endMs) {
          next.push(seg);
        } else {
          if (bStart > seg.startMs) {
            next.push({ startMs: seg.startMs, endMs: bStart });
          }
          if (bEnd < seg.endMs) {
            next.push({ startMs: bEnd, endMs: seg.endMs });
          }
        }
      }
      remaining = next;
    }

    return { remainingSegments: remaining, bookedSegments: booked };
  }

  function formatAvailability(row, spotBookings = null) {
    if (!row) return null;
    const spot = spotMap.get(row.spot_id);
    const startMs = Number(row.start_ms);
    const endMs = Number(row.end_ms);
    const base = {
      id: Number(row.id),
      spotId: row.spot_id,
      spotLabel: spot ? spot.label : row.spot_id,
      ownerApt: row.owner_apt,
      startMs,
      endMs,
      note: row.note || '',
      status: row.status,
      createdAt: Number(row.created_at),
    };
    if (spotBookings !== null) {
      const { remainingSegments, bookedSegments } = computeWindowSegments(startMs, endMs, spotBookings);
      base.remainingSegments = remainingSegments;
      base.bookedSegments = bookedSegments;
    }
    return base;
  }

  function formatRequest(row) {
    if (!row) return null;
    return {
      id: Number(row.id),
      requesterApt: row.requester_apt,
      startMs: Number(row.start_ms),
      endMs: Number(row.end_ms),
      note: row.note || '',
      status: row.status,
      createdAt: Number(row.created_at),
    };
  }

  function formatBooking(row) {
    if (!row) return null;
    const spot = spotMap.get(row.spot_id);
    return {
      id: Number(row.id),
      spotId: row.spot_id,
      spotLabel: spot ? spot.label : row.spot_id,
      lenderApt: row.lender_apt,
      borrowerApt: row.borrower_apt,
      startMs: Number(row.start_ms),
      endMs: Number(row.end_ms),
      note: row.note || '',
      sourceType: row.source_type,
      sourceId: Number(row.source_id),
      status: row.status,
      createdAt: Number(row.created_at),
    };
  }

  function getBootstrap(queryStartMs, queryEndMs) {
    const now = Date.now();
    const startMs = Number.isFinite(Number(queryStartMs)) ? Number(queryStartMs) : now;
    const endMs = Number.isFinite(Number(queryEndMs)) && Number(queryEndMs) > startMs
      ? Number(queryEndMs)
      : startMs + 4 * 60 * 60 * 1000;

    const spotStates = computeSpotStates(startMs, endMs);

    const openRequests = db.prepare(`
      SELECT * FROM requests
      WHERE status = 'open' AND end_ms > ?
      ORDER BY start_ms ASC
    `).all(now).map(formatRequest);

    const rawConfirmedBookings = db.prepare(`
      SELECT * FROM bookings
      WHERE status = 'confirmed' AND end_ms > ?
      ORDER BY start_ms ASC
    `).all(now);

    const confirmedBookings = rawConfirmedBookings.map(formatBooking);

    const bookingsBySpot = new Map();
    for (const b of rawConfirmedBookings) {
      if (!bookingsBySpot.has(b.spot_id)) bookingsBySpot.set(b.spot_id, []);
      bookingsBySpot.get(b.spot_id).push(b);
    }

    const availabilityWindows = db.prepare(`
      SELECT * FROM availability_windows
      WHERE status = 'active' AND end_ms > ?
      ORDER BY start_ms ASC
    `).all(now).map((row) => formatAvailability(row, bookingsBySpot.get(row.spot_id) || []));

    // Enrich free spotStates with remainingSegments/bookedSegments for the covering window
    const availById = new Map(availabilityWindows.map((w) => [w.id, w]));
    for (const spot of layout.spots) {
      const st = spotStates[spot.id];
      if (st?.state === 'free' && st.availability && availById.has(st.availability.id)) {
        st.availability = availById.get(st.availability.id);
      }
    }

    return {
      layout,
      apartmentSettings: getApartmentSettings(),
      queryWindow: { startMs, endMs },
      spotStates,
      openRequests,
      confirmedBookings,
      availabilityWindows,
      serverNow: now,
    };
  }

  function createAvailability({ spotId, ownerApt, startMs, endMs, note = '' }) {
    assertSpot(spotId);
    assertApartment(ownerApt);
    if (!isSpotOwnedBy(spotId, ownerApt)) {
      throw new AppError(403, 'NOT_SPOT_OWNER', 'Only the owner of this parking spot can open it');
    }
    const interval = validateInterval(startMs, endMs);
    const cleanNote = sanitizeNote(note);

    return runInTransaction(() => {
      const conflictBooking = db.prepare(`
        SELECT id FROM bookings
        WHERE spot_id = ? AND status = 'confirmed' AND start_ms < ? AND end_ms > ?
        LIMIT 1
      `).get(spotId, interval.endMs, interval.startMs);

      if (conflictBooking) {
        throw new AppError(409, 'SPOT_ALREADY_BOOKED', 'This spot already has a confirmed booking during that time');
      }

      const conflictWindow = db.prepare(`
        SELECT id FROM availability_windows
        WHERE spot_id = ? AND status = 'active' AND start_ms < ? AND end_ms > ?
        LIMIT 1
      `).get(spotId, interval.endMs, interval.startMs);

      if (conflictWindow) {
        throw new AppError(409, 'WINDOW_OVERLAP', 'This spot already has an active open window overlapping that time');
      }

      const now = Date.now();
      const info = db.prepare(`
        INSERT INTO availability_windows (spot_id, owner_apt, start_ms, end_ms, note, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'active', ?)
      `).run(spotId, ownerApt, interval.startMs, interval.endMs, cleanNote, now);

      const windowId = Number(info.lastInsertRowid);

      // Auto-fulfill any existing open requests that fit cleanly inside this newly opened window
      const matchingRequests = db.prepare(`
        SELECT * FROM requests
        WHERE status = 'open'
          AND requester_apt != ?
          AND start_ms >= ?
          AND end_ms <= ?
          AND end_ms > ?
        ORDER BY created_at ASC
      `).all(ownerApt, interval.startMs, interval.endMs, now);

      const autoFulfilledBookings = [];
      for (const req of matchingRequests) {
        const overlap = db.prepare(`
          SELECT id FROM bookings
          WHERE spot_id = ? AND status = 'confirmed' AND start_ms < ? AND end_ms > ?
          LIMIT 1
        `).get(spotId, req.end_ms, req.start_ms);

        if (overlap) continue;

        const bookInfo = db.prepare(`
          INSERT INTO bookings (spot_id, lender_apt, borrower_apt, start_ms, end_ms, note, source_type, source_id, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 'availability', ?, 'confirmed', ?)
        `).run(spotId, ownerApt, req.requester_apt, req.start_ms, req.end_ms, req.note || '', windowId, now);

        db.prepare(`UPDATE requests SET status = 'filled' WHERE id = ?`).run(req.id);
        const bookedRow = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookInfo.lastInsertRowid);
        autoFulfilledBookings.push(formatBooking(bookedRow));
      }

      const created = db.prepare('SELECT * FROM availability_windows WHERE id = ?').get(windowId);
      const spotBookings = db.prepare(`
        SELECT * FROM bookings WHERE spot_id = ? AND status = 'confirmed' AND end_ms > ? ORDER BY start_ms ASC
      `).all(spotId, now);

      return {
        ...formatAvailability(created, spotBookings),
        autoFulfilledBookings,
      };
    });
  }

  function cancelAvailability(id, { ownerApt } = {}) {
    const numId = Number.parseInt(String(id), 10);
    if (!Number.isFinite(numId)) throw new AppError(400, 'INVALID_ID', 'Invalid availability ID');
    if (ownerApt !== undefined) assertApartment(ownerApt);

    return runInTransaction(() => {
      const row = db.prepare('SELECT * FROM availability_windows WHERE id = ?').get(numId);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Availability window not found');
      if (ownerApt && row.owner_apt !== ownerApt) {
        throw new AppError(403, 'NOT_SPOT_OWNER', 'Only the spot owner can close this open window');
      }
      if (row.status !== 'active') return formatAvailability(row);

      db.prepare(`UPDATE availability_windows SET status = 'cancelled' WHERE id = ?`).run(numId);
      const updated = db.prepare('SELECT * FROM availability_windows WHERE id = ?').get(numId);
      return formatAvailability(updated);
    });
  }

  function createInstantBooking({ spotId, borrowerApt, startMs, endMs, note = '' }) {
    assertSpot(spotId);
    assertApartment(borrowerApt);
    const interval = validateInterval(startMs, endMs);
    const cleanNote = sanitizeNote(note);

    return runInTransaction(() => {
      const covering = db.prepare(`
        SELECT * FROM availability_windows
        WHERE spot_id = ? AND status = 'active' AND start_ms <= ? AND end_ms >= ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(spotId, interval.startMs, interval.endMs);

      if (!covering) {
        throw new AppError(409, 'NOT_AVAILABLE', 'Spot is not open for instant booking during this time window');
      }
      if (covering.owner_apt === borrowerApt) {
        throw new AppError(400, 'SELF_BOOKING', 'You cannot reserve your own open spot');
      }

      const conflict = db.prepare(`
        SELECT id FROM bookings
        WHERE spot_id = ? AND status = 'confirmed' AND start_ms < ? AND end_ms > ?
        LIMIT 1
      `).get(spotId, interval.endMs, interval.startMs);

      if (conflict) {
        throw new AppError(409, 'SPOT_ALREADY_BOOKED', 'This spot was just reserved by someone else');
      }

      const now = Date.now();
      const info = db.prepare(`
        INSERT INTO bookings (spot_id, lender_apt, borrower_apt, start_ms, end_ms, note, source_type, source_id, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'availability', ?, 'confirmed', ?)
      `).run(spotId, covering.owner_apt, borrowerApt, interval.startMs, interval.endMs, cleanNote, covering.id, now);

      const created = db.prepare('SELECT * FROM bookings WHERE id = ?').get(info.lastInsertRowid);
      return formatBooking(created);
    });
  }

  function createRequest({ requesterApt, startMs, endMs, note = '', allowAutoAssign = true }) {
    assertApartment(requesterApt);
    const interval = validateInterval(startMs, endMs);
    const cleanNote = sanitizeNote(note);

    return runInTransaction(() => {
      const now = Date.now();

      if (allowAutoAssign) {
        // Find all active open windows from OTHER apartments that cover [startMs, endMs)
        const coveringWindows = db.prepare(`
          SELECT * FROM availability_windows
          WHERE status = 'active'
            AND owner_apt != ?
            AND start_ms <= ?
            AND end_ms >= ?
        `).all(requesterApt, interval.startMs, interval.endMs);

        const eligible = [];
        const seenSpots = new Set();
        for (const win of coveringWindows) {
          if (seenSpots.has(win.spot_id)) continue;
          const conflict = db.prepare(`
            SELECT id FROM bookings
            WHERE spot_id = ? AND status = 'confirmed' AND start_ms < ? AND end_ms > ?
            LIMIT 1
          `).get(win.spot_id, interval.endMs, interval.startMs);
          if (!conflict) {
            seenSpots.add(win.spot_id);
            eligible.push(win);
          }
        }

        if (eligible.length > 0) {
          const chosen = eligible[crypto.randomInt(eligible.length)];
          const bookInfo = db.prepare(`
            INSERT INTO bookings (spot_id, lender_apt, borrower_apt, start_ms, end_ms, note, source_type, source_id, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'availability', ?, 'confirmed', ?)
          `).run(chosen.spot_id, chosen.owner_apt, requesterApt, interval.startMs, interval.endMs, cleanNote, chosen.id, now);

          const bookingRow = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookInfo.lastInsertRowid);
          return {
            autoAssigned: true,
            booking: formatBooking(bookingRow),
            request: null,
          };
        }
      }

      const info = db.prepare(`
        INSERT INTO requests (requester_apt, start_ms, end_ms, note, status, created_at)
        VALUES (?, ?, ?, ?, 'open', ?)
      `).run(requesterApt, interval.startMs, interval.endMs, cleanNote, now);

      const created = formatRequest(db.prepare('SELECT * FROM requests WHERE id = ?').get(info.lastInsertRowid));
      return {
        ...created,
        autoAssigned: false,
        request: created,
        booking: null,
      };
    });
  }

  function getRequestById(id) {
    const numId = Number.parseInt(String(id), 10);
    if (!Number.isFinite(numId)) throw new AppError(400, 'INVALID_ID', 'Invalid request ID');

    const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(numId);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Request not found');

    const booking = db.prepare(`
      SELECT * FROM bookings
      WHERE source_type = 'request' AND source_id = ? AND status = 'confirmed'
      ORDER BY created_at DESC
      LIMIT 1
    `).get(numId);

    return {
      request: formatRequest(row),
      booking: formatBooking(booking),
    };
  }

  function cancelRequest(id) {
    const numId = Number.parseInt(String(id), 10);
    if (!Number.isFinite(numId)) throw new AppError(400, 'INVALID_ID', 'Invalid request ID');

    return runInTransaction(() => {
      const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(numId);
      if (!row) throw new AppError(404, 'NOT_FOUND', 'Request not found');
      if (row.status !== 'open') {
        throw new AppError(409, 'REQUEST_NOT_OPEN', 'Only open requests can be cancelled');
      }
      db.prepare(`UPDATE requests SET status = 'cancelled' WHERE id = ?`).run(numId);
      return formatRequest(db.prepare('SELECT * FROM requests WHERE id = ?').get(numId));
    });
  }

  function offerSpotForRequest(requestId, { lenderApt, spotId }) {
    const numId = Number.parseInt(String(requestId), 10);
    if (!Number.isFinite(numId)) throw new AppError(400, 'INVALID_ID', 'Invalid request ID');
    assertApartment(lenderApt);
    assertSpot(spotId);
    if (!isSpotOwnedBy(spotId, lenderApt)) {
      throw new AppError(403, 'NOT_SPOT_OWNER', 'You can only offer your own parking spot');
    }

    return runInTransaction(() => {
      const req = db.prepare('SELECT * FROM requests WHERE id = ?').get(numId);
      if (!req) throw new AppError(404, 'NOT_FOUND', 'Request not found');

      if (req.status !== 'open') {
        const existingBooking = db.prepare(`
          SELECT * FROM bookings
          WHERE source_type = 'request' AND source_id = ? AND status = 'confirmed'
          ORDER BY created_at DESC
          LIMIT 1
        `).get(numId);
        throw new AppError(409, 'REQUEST_ALREADY_FILLED', 'This request has already been filled', {
          request: formatRequest(req),
          booking: formatBooking(existingBooking),
        });
      }

      if (req.requester_apt === lenderApt) {
        throw new AppError(400, 'SELF_OFFER', 'You cannot fulfill your own parking request');
      }

      const conflict = db.prepare(`
        SELECT id FROM bookings
        WHERE spot_id = ? AND status = 'confirmed' AND start_ms < ? AND end_ms > ?
        LIMIT 1
      `).get(spotId, req.end_ms, req.start_ms);

      if (conflict) {
        throw new AppError(409, 'SPOT_ALREADY_BOOKED', 'This spot already has a confirmed booking during that time');
      }

      const now = Date.now();
      const info = db.prepare(`
        INSERT INTO bookings (spot_id, lender_apt, borrower_apt, start_ms, end_ms, note, source_type, source_id, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'request', ?, 'confirmed', ?)
      `).run(spotId, lenderApt, req.requester_apt, req.start_ms, req.end_ms, req.note || '', req.id, now);

      db.prepare(`UPDATE requests SET status = 'filled' WHERE id = ?`).run(req.id);

      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(info.lastInsertRowid);
      const updatedReq = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.id);
      return {
        request: formatRequest(updatedReq),
        booking: formatBooking(booking),
      };
    });
  }

  function reclaimBooking(bookingId, { lenderApt } = {}) {
    const numId = Number.parseInt(String(bookingId), 10);
    if (!Number.isFinite(numId)) throw new AppError(400, 'INVALID_ID', 'Invalid booking ID');
    if (lenderApt !== undefined) assertApartment(lenderApt);

    return runInTransaction(() => {
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(numId);
      if (!booking) throw new AppError(404, 'NOT_FOUND', 'Booking not found');
      if (booking.status !== 'confirmed') {
        throw new AppError(409, 'BOOKING_NOT_ACTIVE', 'Booking is no longer active');
      }
      if (lenderApt && booking.lender_apt !== lenderApt) {
        throw new AppError(403, 'NOT_LENDER', 'Only the spot lender can reclaim this booking');
      }

      db.prepare(`UPDATE bookings SET status = 'reclaimed' WHERE id = ?`).run(numId);

      let reopenedRequest;
      const now = Date.now();

      if (booking.source_type === 'request') {
        db.prepare(`UPDATE requests SET status = 'open' WHERE id = ?`).run(booking.source_id);
        reopenedRequest = db.prepare('SELECT * FROM requests WHERE id = ?').get(booking.source_id);
      } else {
        // Split or cancel the covering availability window so nobody immediately re-books the reclaimed slot
        const win = db.prepare('SELECT * FROM availability_windows WHERE id = ?').get(booking.source_id);
        if (win && win.status === 'active') {
          db.prepare(`UPDATE availability_windows SET status = 'cancelled' WHERE id = ?`).run(win.id);
          if (win.start_ms < booking.start_ms) {
            db.prepare(`
              INSERT INTO availability_windows (spot_id, owner_apt, start_ms, end_ms, note, status, created_at)
              VALUES (?, ?, ?, ?, ?, 'active', ?)
            `).run(win.spot_id, win.owner_apt, win.start_ms, booking.start_ms, win.note || '', now);
          }
          if (win.end_ms > booking.end_ms) {
            db.prepare(`
              INSERT INTO availability_windows (spot_id, owner_apt, start_ms, end_ms, note, status, created_at)
              VALUES (?, ?, ?, ?, ?, 'active', ?)
            `).run(win.spot_id, win.owner_apt, booking.end_ms, win.end_ms, win.note || '', now);
          }
        }

        const reqInfo = db.prepare(`
          INSERT INTO requests (requester_apt, start_ms, end_ms, note, status, created_at)
          VALUES (?, ?, ?, ?, 'open', ?)
        `).run(booking.borrower_apt, booking.start_ms, booking.end_ms, booking.note || '', now);
        reopenedRequest = db.prepare('SELECT * FROM requests WHERE id = ?').get(reqInfo.lastInsertRowid);
      }

      const updatedBooking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(numId);
      return {
        booking: formatBooking(updatedBooking),
        reopenedRequest: formatRequest(reopenedRequest),
      };
    });
  }

  function cancelBookingByBorrower(bookingId, { borrowerApt } = {}) {
    const numId = Number.parseInt(String(bookingId), 10);
    if (!Number.isFinite(numId)) throw new AppError(400, 'INVALID_ID', 'Invalid booking ID');
    if (borrowerApt !== undefined) assertApartment(borrowerApt);

    return runInTransaction(() => {
      const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(numId);
      if (!booking) throw new AppError(404, 'NOT_FOUND', 'Booking not found');
      if (booking.status !== 'confirmed') {
        throw new AppError(409, 'BOOKING_NOT_ACTIVE', 'Booking is no longer active');
      }
      if (borrowerApt && booking.borrower_apt !== borrowerApt) {
        throw new AppError(403, 'NOT_BORROWER', 'Only the borrower can release this booking');
      }

      db.prepare(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`).run(numId);
      if (booking.source_type === 'request') {
        db.prepare(`UPDATE requests SET status = 'cancelled' WHERE id = ?`).run(booking.source_id);
      }
      return formatBooking(db.prepare('SELECT * FROM bookings WHERE id = ?').get(numId));
    });
  }

  function purgeExpired(now = Date.now()) {
    const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
    return runInTransaction(() => {
      const b = db.prepare('DELETE FROM bookings WHERE end_ms < ?').run(cutoff).changes;
      const r = db.prepare('DELETE FROM requests WHERE end_ms < ?').run(cutoff).changes;
      const a = db.prepare('DELETE FROM availability_windows WHERE end_ms < ?').run(cutoff).changes;
      return { deletedBookings: Number(b), deletedRequests: Number(r), deletedAvailability: Number(a) };
    });
  }

  function close() {
    db.close();
  }

  return {
    getApartmentSettings,
    setApartmentDefaultSpot,
    computeSpotStates,
    getBootstrap,
    createAvailability,
    cancelAvailability,
    createInstantBooking,
    createRequest,
    getRequestById,
    cancelRequest,
    offerSpotForRequest,
    reclaimBooking,
    cancelBookingByBorrower,
    purgeExpired,
    close,
  };
}
