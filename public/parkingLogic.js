/**
 * Pure domain helpers shared by Firebase Spark client and unit tests.
 * Zero Node or external dependencies.
 */

export const MAX_NOTE_LEN = 80;
export const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const MIN_PASSWORD_LENGTH = 16;
export const DEFAULT_RETENTION_DAYS = 7;

export class ParkingError extends Error {
  constructor(status, code, message, extra = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = extra || {};
  }
}

export function sanitizeNote(note) {
  if (typeof note !== 'string') return '';
  return note.replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_NOTE_LEN);
}

export function validateInterval(startMs, endMs) {
  const s = Number(startMs);
  const e = Number(endMs);
  if (!Number.isFinite(s) || !Number.isFinite(e) || !Number.isInteger(s) || !Number.isInteger(e)) {
    throw new ParkingError(400, 'INVALID_INTERVAL', 'startMs and endMs must be valid integer timestamps');
  }
  if (e <= s) {
    throw new ParkingError(400, 'INVALID_INTERVAL', 'End time must be after start time');
  }
  if (e - s > MAX_WINDOW_MS) {
    throw new ParkingError(400, 'INTERVAL_TOO_LONG', 'Time interval cannot exceed 30 days');
  }
  return { startMs: s, endMs: e };
}

export function buildApartmentSettingsMap(layout, rawDocs = []) {
  const spotMap = new Map(layout.spots.map((s) => [s.id, s]));
  const map = {};
  for (const apt of layout.apartments) {
    map[apt.id] = apt.defaultSpot;
  }
  for (const row of rawDocs) {
    const aptId = row.apartmentId || row.id;
    const spotId = row.defaultSpotId;
    if (aptId && spotId && spotMap.has(spotId)) {
      map[aptId] = spotId;
    }
  }
  return map;
}

export function getOwnedSpotIds(layout, apartmentSettings, aptId) {
  const owned = new Set();
  const spotMap = new Map(layout.spots.map((s) => [s.id, s]));
  for (const spot of layout.spots) {
    if (spot.defaultApt === aptId) {
      owned.add(spot.id);
    }
  }
  const configured = apartmentSettings[aptId];
  if (configured) {
    const spot = spotMap.get(configured);
    if (spot && (!spot.defaultApt || spot.defaultApt === aptId)) {
      owned.add(configured);
    }
  }
  return owned;
}

export function computeWindowSegments(winStartMs, winEndMs, spotBookings = []) {
  let remaining = [{ startMs: winStartMs, endMs: winEndMs }];
  const booked = [];

  for (const b of spotBookings) {
    const bStart = Number(b.startMs);
    const bEnd = Number(b.endMs);
    if (bStart >= winEndMs || bEnd <= winStartMs) continue;

    booked.push({
      id: b.id,
      borrowerApt: b.borrowerApt,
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

export function formatBookingRecord(raw, spotMap) {
  if (!raw) return null;
  const spot = spotMap.get(raw.spotId);
  return {
    id: raw.id,
    spotId: raw.spotId,
    spotLabel: spot ? spot.label : raw.spotId,
    lenderApt: raw.lenderApt,
    borrowerApt: raw.borrowerApt,
    startMs: Number(raw.startMs),
    endMs: Number(raw.endMs),
    note: raw.note || '',
    sourceType: raw.sourceType,
    sourceId: raw.sourceId,
    status: raw.status,
    createdAt: Number(raw.createdAt),
  };
}

export function formatRequestRecord(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    requesterApt: raw.requesterApt,
    startMs: Number(raw.startMs),
    endMs: Number(raw.endMs),
    note: raw.note || '',
    status: raw.status,
    createdAt: Number(raw.createdAt),
  };
}

export function formatAvailabilityRecord(raw, spotMap, spotBookings = null) {
  if (!raw) return null;
  const spot = spotMap.get(raw.spotId);
  const startMs = Number(raw.startMs);
  const endMs = Number(raw.endMs);
  const base = {
    id: raw.id,
    spotId: raw.spotId,
    spotLabel: spot ? spot.label : raw.spotId,
    ownerApt: raw.ownerApt,
    startMs,
    endMs,
    note: raw.note || '',
    status: raw.status,
    createdAt: Number(raw.createdAt),
  };
  if (spotBookings !== null) {
    const { remainingSegments, bookedSegments } = computeWindowSegments(startMs, endMs, spotBookings);
    base.remainingSegments = remainingSegments;
    base.bookedSegments = bookedSegments;
  }
  return base;
}

export function computeBootstrapFromCollections({
  layout,
  apartmentSettings,
  rawWindows,
  rawRequests,
  rawBookings,
  queryStartMs,
  queryEndMs,
  now = Date.now(),
}) {
  const startMs = Number.isFinite(Number(queryStartMs)) ? Number(queryStartMs) : now;
  const endMs = Number.isFinite(Number(queryEndMs)) && Number(queryEndMs) > startMs
    ? Number(queryEndMs)
    : startMs + 4 * 60 * 60 * 1000;
  validateInterval(startMs, endMs);

  const spotMap = new Map(layout.spots.map((s) => [s.id, s]));

  const confirmedBookings = rawBookings
    .filter((b) => b.status === 'confirmed' && Number(b.endMs) > now)
    .sort((a, b) => Number(a.startMs) - Number(b.startMs))
    .map((b) => formatBookingRecord(b, spotMap));

  const openRequests = rawRequests
    .filter((r) => r.status === 'open' && Number(r.endMs) > now)
    .sort((a, b) => Number(a.startMs) - Number(b.startMs))
    .map(formatRequestRecord);

  const bookingsBySpot = new Map();
  for (const b of confirmedBookings) {
    if (!bookingsBySpot.has(b.spotId)) bookingsBySpot.set(b.spotId, []);
    bookingsBySpot.get(b.spotId).push(b);
  }

  const activeWindowsRaw = rawWindows
    .filter((w) => w.status === 'active' && Number(w.endMs) > now)
    .sort((a, b) => Number(a.startMs) - Number(b.startMs));

  const availabilityWindows = activeWindowsRaw.map((w) =>
    formatAvailabilityRecord(w, spotMap, bookingsBySpot.get(w.spotId) || [])
  );
  const availById = new Map(availabilityWindows.map((w) => [String(w.id), w]));

  const bookingBySpot = new Map();
  for (const b of confirmedBookings) {
    if (b.startMs < endMs && b.endMs > startMs && !bookingBySpot.has(b.spotId)) {
      bookingBySpot.set(b.spotId, b);
    }
  }

  const coveringBySpot = new Map();
  const windowsByNewest = [...activeWindowsRaw].sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  for (const w of windowsByNewest) {
    if (Number(w.startMs) <= startMs && Number(w.endMs) >= endMs && !coveringBySpot.has(w.spotId)) {
      coveringBySpot.set(w.spotId, availById.get(String(w.id)) || formatAvailabilityRecord(w, spotMap, []));
    }
  }

  const spotStates = {};
  for (const spot of layout.spots) {
    const booking = bookingBySpot.get(spot.id);
    if (booking) {
      spotStates[spot.id] = { state: 'taken', booking, availability: null };
      continue;
    }
    const win = coveringBySpot.get(spot.id);
    if (win) {
      spotStates[spot.id] = { state: 'free', booking: null, availability: win };
      continue;
    }
    spotStates[spot.id] = { state: 'closed', booking: null, availability: null };
  }

  return {
    layout,
    apartmentSettings,
    queryWindow: { startMs, endMs },
    spotStates,
    openRequests,
    confirmedBookings,
    availabilityWindows,
    serverNow: now,
  };
}
