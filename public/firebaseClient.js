import {
  initializeApp,
  getAuth,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  query,
  where,
  limit,
  onSnapshot,
  runTransaction,
  writeBatch,
  Timestamp,
} from './vendor/firebase-sdk.js';
import { COMMUNITY_AUTH_EMAIL, PUBLIC_URL } from './firebase-config.js';
import { buildYardLayout } from './yardLayout.js';
import {
  DEFAULT_RETENTION_DAYS,
  MIN_PASSWORD_LENGTH,
  ParkingError,
  sanitizeNote,
  validateInterval,
  buildApartmentSettingsMap,
  getOwnedSpotIds,
  formatAvailabilityRecord,
  formatBookingRecord,
  formatRequestRecord,
  computeBootstrapFromCollections,
} from './parkingLogic.js';

const RETENTION_MS = DEFAULT_RETENTION_DAYS * 24 * 60 * 60 * 1000;

function makeExpireAt(endMs) {
  return Timestamp.fromMillis(Number(endMs) + RETENTION_MS);
}

function randomInt(max) {
  if (max <= 1) return 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeSpotLock(raw, now) {
  const activeBookings = Array.isArray(raw?.activeBookings)
    ? raw.activeBookings.filter((b) => Number(b.endMs) > now)
    : [];
  const activeWindows = Array.isArray(raw?.activeWindows)
    ? raw.activeWindows.filter((w) => Number(w.endMs) > now)
    : [];
  return { activeBookings, activeWindows };
}

function mapFirebaseAuthError(err) {
  const code = err?.code || '';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-login-credentials'
  ) {
    return new ParkingError(401, 'INVALID_PASSWORD', 'Incorrect community password');
  }
  if (code === 'auth/too-many-requests') {
    return new ParkingError(429, 'RATE_LIMITED', 'Too many failed attempts. Please wait a moment and try again.');
  }
  if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
    return new ParkingError(
      503,
      'AUTH_NOT_CONFIGURED',
      'Email/Password sign-in is not yet enabled in Firebase Console'
    );
  }
  if (code === 'auth/network-request-failed') {
    return new ParkingError(503, 'NETWORK_ERROR', 'Network error while connecting to Firebase');
  }
  return new ParkingError(500, 'AUTH_ERROR', err?.message || 'Sign-in failed');
}

export function createFirebaseClient(rawConfig) {
  // Never pass measurementId so Google Analytics cannot be initialized
  const cleanConfig = { ...rawConfig };
  delete cleanConfig.measurementId;

  const app = initializeApp(cleanConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // Zero cookies: persist session only in browser IndexedDB / localStorage
  const persistenceReady = setPersistence(auth, indexedDBLocalPersistence).catch(() =>
    setPersistence(auth, browserLocalPersistence).catch(() => {})
  );

  let layout = buildYardLayout();
  let apartmentSet = new Set(layout.apartments.map((a) => a.id));
  let spotMap = new Map(layout.spots.map((s) => [s.id, s]));

  // Live snapshot cache (avoids extra Firestore reads on date/tab changes)
  const cache = {
    settingsDocs: [],
    apartmentSettings: buildApartmentSettingsMap(layout, []),
    windows: [],
    requests: [],
    bookings: [],
    loaded: false,
  };

  let authLostCallback = null;
  let activeUnsubs = [];

  function rebuildLayout(overrides) {
    layout = buildYardLayout(overrides);
    apartmentSet = new Set(layout.apartments.map((a) => a.id));
    spotMap = new Map(layout.spots.map((s) => [s.id, s]));
    cache.apartmentSettings = buildApartmentSettingsMap(layout, cache.settingsDocs);
  }

  function assertApartment(apt) {
    if (typeof apt !== 'string' || !apartmentSet.has(apt)) {
      throw new ParkingError(400, 'INVALID_APARTMENT', `Unknown apartment: ${apt}`);
    }
    return apt;
  }

  function assertSpot(spotId) {
    if (typeof spotId !== 'string' || !spotMap.has(spotId)) {
      throw new ParkingError(400, 'INVALID_SPOT', `Unknown parking spot: ${spotId}`);
    }
    return spotId;
  }

  function isSpotOwnedBy(spotId, aptId) {
    return getOwnedSpotIds(layout, cache.apartmentSettings, aptId).has(spotId);
  }

  async function loadLayoutOverrides() {
    try {
      const snap = await getDoc(doc(db, 'config', 'layoutOverrides'));
      if (snap.exists()) {
        rebuildLayout(snap.data());
      } else {
        rebuildLayout(null);
      }
    } catch {
      rebuildLayout(null);
    }
  }

  async function refreshCacheOnce() {
    const [settingsSnap, winSnap, reqSnap, bookSnap] = await Promise.all([
      getDocs(collection(db, 'apartmentSettings')),
      getDocs(query(collection(db, 'availabilityWindows'), where('status', '==', 'active'))),
      getDocs(query(collection(db, 'requests'), where('status', '==', 'open'))),
      getDocs(query(collection(db, 'bookings'), where('status', '==', 'confirmed'))),
    ]);

    cache.settingsDocs = settingsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    cache.apartmentSettings = buildApartmentSettingsMap(layout, cache.settingsDocs);
    cache.windows = winSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    cache.requests = reqSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    cache.bookings = bookSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    cache.loaded = true;
  }

  // Opportunistic retention cleanup once per browser session (complements Firestore native TTL)
  async function runSessionPurgeIfNeeded() {
    try {
      const key = 'rpm_last_purge_day';
      const today = new Date().toISOString().slice(0, 10);
      if (sessionStorage.getItem(key) === today) return;
      sessionStorage.setItem(key, today);

      const cutoff = Date.now() - RETENTION_MS;
      const collectionsToPurge = ['bookings', 'requests', 'availabilityWindows'];
      for (const colName of collectionsToPurge) {
        const snap = await getDocs(
          query(collection(db, colName), where('endMs', '<', cutoff), limit(40))
        );
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
    } catch {
      // Non-critical background cleanup
    }
  }

  function stopRealtime() {
    for (const unsub of activeUnsubs) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    activeUnsubs = [];
  }

  return {
    mode: 'firebase',

    onAuthLost(cb) {
      authLostCallback = cb;
    },

    async init() {
      await persistenceReady;
      const user = await new Promise((resolve) => {
        const unsub = onAuthStateChanged(auth, (u) => {
          unsub();
          resolve(u);
        });
      });

      if (user) {
        await loadLayoutOverrides();
        await refreshCacheOnce();
        return {
          mode: 'firebase',
          authenticated: true,
          layout,
          apartmentSettings: { ...cache.apartmentSettings },
          publicUrl: PUBLIC_URL,
        };
      }

      return {
        mode: 'firebase',
        authenticated: false,
        layout,
        apartmentSettings: { ...cache.apartmentSettings },
        publicUrl: PUBLIC_URL,
      };
    },

    async signIn(password) {
      await persistenceReady;
      const trimmed = typeof password === 'string' ? password.trim() : '';
      if (trimmed.length < MIN_PASSWORD_LENGTH) {
        throw new ParkingError(
          400,
          'PASSWORD_TOO_SHORT',
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
        );
      }
      try {
        await signInWithEmailAndPassword(auth, COMMUNITY_AUTH_EMAIL, trimmed);
      } catch (err) {
        throw mapFirebaseAuthError(err);
      }

      await loadLayoutOverrides();
      await refreshCacheOnce();
      runSessionPurgeIfNeeded();

      return {
        apartments: layout.apartments,
        spots: layout.spots,
        apartmentSettings: { ...cache.apartmentSettings },
        publicUrl: PUBLIC_URL,
      };
    },

    async signOut() {
      stopRealtime();
      cache.loaded = false;
      cache.windows = [];
      cache.requests = [];
      cache.bookings = [];
      await firebaseSignOut(auth);
    },

    subscribeRealtime({ onChange, onConnectionChange }) {
      stopRealtime();
      let readyCount = 0;
      const markReady = () => {
        readyCount += 1;
        if (readyCount >= 4) {
          cache.loaded = true;
          if (onConnectionChange) onConnectionChange(false);
          if (onChange) onChange();
        }
      };

      const handleErr = (err) => {
        if (err?.code === 'permission-denied' || !auth.currentUser) {
          stopRealtime();
          if (authLostCallback) authLostCallback();
          return;
        }
        if (onConnectionChange) onConnectionChange(true);
      };

      activeUnsubs.push(
        onSnapshot(
          collection(db, 'apartmentSettings'),
          (snap) => {
            cache.settingsDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            cache.apartmentSettings = buildApartmentSettingsMap(layout, cache.settingsDocs);
            if (readyCount >= 4) {
              if (onConnectionChange) onConnectionChange(false);
              if (onChange) onChange();
            } else {
              markReady();
            }
          },
          handleErr
        )
      );

      activeUnsubs.push(
        onSnapshot(
          query(collection(db, 'availabilityWindows'), where('status', '==', 'active')),
          (snap) => {
            cache.windows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            if (readyCount >= 4) {
              if (onConnectionChange) onConnectionChange(false);
              if (onChange) onChange();
            } else {
              markReady();
            }
          },
          handleErr
        )
      );

      activeUnsubs.push(
        onSnapshot(
          query(collection(db, 'requests'), where('status', '==', 'open')),
          (snap) => {
            cache.requests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            if (readyCount >= 4) {
              if (onConnectionChange) onConnectionChange(false);
              if (onChange) onChange();
            } else {
              markReady();
            }
          },
          handleErr
        )
      );

      activeUnsubs.push(
        onSnapshot(
          query(collection(db, 'bookings'), where('status', '==', 'confirmed')),
          (snap) => {
            cache.bookings = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            if (readyCount >= 4) {
              if (onConnectionChange) onConnectionChange(false);
              if (onChange) onChange();
            } else {
              markReady();
            }
          },
          handleErr
        )
      );

      runSessionPurgeIfNeeded();

      return () => stopRealtime();
    },

    async getBootstrap(startMs, endMs) {
      if (!cache.loaded) {
        await refreshCacheOnce();
      }
      const data = computeBootstrapFromCollections({
        layout,
        apartmentSettings: { ...cache.apartmentSettings },
        rawWindows: cache.windows,
        rawRequests: cache.requests,
        rawBookings: cache.bookings,
        queryStartMs: startMs,
        queryEndMs: endMs,
      });
      return { ...data, publicUrl: PUBLIC_URL };
    },

    async setApartmentDefaultSpot(aptId, defaultSpotId) {
      assertApartment(aptId);
      assertSpot(defaultSpotId);
      const spot = spotMap.get(defaultSpotId);
      if (spot.defaultApt && spot.defaultApt !== aptId) {
        throw new ParkingError(403, 'NOT_SPOT_OWNER', "You cannot select another apartment's parking spot");
      }
      const updatedAt = Date.now();
      await setDoc(doc(db, 'apartmentSettings', aptId), {
        apartmentId: aptId,
        defaultSpotId,
        updatedAt,
      });
      cache.apartmentSettings[aptId] = defaultSpotId;
      return { apartmentId: aptId, defaultSpotId, updatedAt };
    },

    async createAvailability({ spotId, ownerApt, startMs, endMs, note = '' }) {
      assertSpot(spotId);
      assertApartment(ownerApt);
      if (!isSpotOwnedBy(spotId, ownerApt)) {
        throw new ParkingError(403, 'NOT_SPOT_OWNER', 'Only the owner of this parking spot can open it');
      }
      const interval = validateInterval(startMs, endMs);
      const cleanNote = sanitizeNote(note);
      const now = Date.now();

      // Find candidate open requests that fit cleanly inside this newly opened window
      const openReqSnap = await getDocs(
        query(collection(db, 'requests'), where('status', '==', 'open'))
      );
      const matchingCandidates = openReqSnap.docs
        .map((d) => ({ id: d.id, ref: d.ref, ...d.data() }))
        .filter(
          (r) =>
            r.requesterApt !== ownerApt &&
            Number(r.startMs) >= interval.startMs &&
            Number(r.endMs) <= interval.endMs &&
            Number(r.endMs) > now
        )
        .sort((a, b) => Number(a.createdAt) - Number(b.createdAt))
        .slice(0, 15);

      return runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'spotLocks', spotId);
        const lockSnap = await tx.get(lockRef);
        const candidateSnaps = [];
        for (const c of matchingCandidates) {
          candidateSnaps.push(await tx.get(c.ref));
        }

        const lock = normalizeSpotLock(lockSnap.exists() ? lockSnap.data() : null, now);

        const conflictBooking = lock.activeBookings.find(
          (b) => Number(b.startMs) < interval.endMs && Number(b.endMs) > interval.startMs
        );
        if (conflictBooking) {
          throw new ParkingError(409, 'SPOT_ALREADY_BOOKED', 'This spot already has a confirmed booking during that time');
        }

        const conflictWindow = lock.activeWindows.find(
          (w) => Number(w.startMs) < interval.endMs && Number(w.endMs) > interval.startMs
        );
        if (conflictWindow) {
          throw new ParkingError(409, 'WINDOW_OVERLAP', 'This spot already has an active open window overlapping that time');
        }

        const availRef = doc(collection(db, 'availabilityWindows'));
        const availDoc = {
          spotId,
          ownerApt,
          startMs: interval.startMs,
          endMs: interval.endMs,
          note: cleanNote,
          status: 'active',
          createdAt: now,
          expireAt: makeExpireAt(interval.endMs),
        };
        tx.set(availRef, availDoc);

        const autoFulfilledBookings = [];
        const newSpotBookings = [...lock.activeBookings];

        for (const reqSnap of candidateSnaps) {
          if (!reqSnap.exists()) continue;
          const req = reqSnap.data();
          if (req.status !== 'open') continue;
          const rStart = Number(req.startMs);
          const rEnd = Number(req.endMs);
          const overlap = newSpotBookings.find((b) => Number(b.startMs) < rEnd && Number(b.endMs) > rStart);
          if (overlap) continue;

          const bookRef = doc(collection(db, 'bookings'));
          const bookDoc = {
            spotId,
            lenderApt: ownerApt,
            borrowerApt: req.requesterApt,
            startMs: rStart,
            endMs: rEnd,
            note: req.note || '',
            sourceType: 'availability',
            sourceId: availRef.id,
            status: 'confirmed',
            createdAt: now,
            expireAt: makeExpireAt(rEnd),
          };
          tx.set(bookRef, bookDoc);
          tx.update(reqSnap.ref, { status: 'filled', filledByBookingId: bookRef.id });

          const formattedBooking = formatBookingRecord({ id: bookRef.id, ...bookDoc }, spotMap);
          autoFulfilledBookings.push(formattedBooking);
          newSpotBookings.push({
            id: bookRef.id,
            startMs: rStart,
            endMs: rEnd,
            borrowerApt: req.requesterApt,
            lenderApt: ownerApt,
          });
        }

        const nextWindows = [
          ...lock.activeWindows,
          { id: availRef.id, startMs: interval.startMs, endMs: interval.endMs, ownerApt, createdAt: now },
        ];
        tx.set(lockRef, {
          spotId,
          activeBookings: newSpotBookings,
          activeWindows: nextWindows,
          updatedAt: now,
        });

        return {
          ...formatAvailabilityRecord({ id: availRef.id, ...availDoc }, spotMap, newSpotBookings),
          autoFulfilledBookings,
        };
      });
    },

    async cancelAvailability(id, { ownerApt } = {}) {
      if (!id) throw new ParkingError(400, 'INVALID_ID', 'Invalid availability ID');
      if (ownerApt !== undefined) assertApartment(ownerApt);
      const docId = String(id);
      const now = Date.now();

      return runTransaction(db, async (tx) => {
        const availRef = doc(db, 'availabilityWindows', docId);
        const availSnap = await tx.get(availRef);
        if (!availSnap.exists()) {
          throw new ParkingError(404, 'NOT_FOUND', 'Availability window not found');
        }
        const row = { id: availSnap.id, ...availSnap.data() };
        if (ownerApt && row.ownerApt !== ownerApt) {
          throw new ParkingError(403, 'NOT_SPOT_OWNER', 'Only the spot owner can close this open window');
        }
        if (row.status !== 'active') {
          return formatAvailabilityRecord(row, spotMap);
        }

        const lockRef = doc(db, 'spotLocks', row.spotId);
        const lockSnap = await tx.get(lockRef);
        const lock = normalizeSpotLock(lockSnap.exists() ? lockSnap.data() : null, now);

        tx.update(availRef, { status: 'cancelled' });
        tx.set(lockRef, {
          spotId: row.spotId,
          activeBookings: lock.activeBookings,
          activeWindows: lock.activeWindows.filter((w) => String(w.id) !== docId),
          updatedAt: now,
        });

        return formatAvailabilityRecord({ ...row, status: 'cancelled' }, spotMap);
      });
    },

    async createInstantBooking({ spotId, borrowerApt, startMs, endMs, note = '' }) {
      assertSpot(spotId);
      assertApartment(borrowerApt);
      const interval = validateInterval(startMs, endMs);
      const cleanNote = sanitizeNote(note);
      const now = Date.now();

      return runTransaction(db, async (tx) => {
        const lockRef = doc(db, 'spotLocks', spotId);
        const lockSnap = await tx.get(lockRef);
        const lock = normalizeSpotLock(lockSnap.exists() ? lockSnap.data() : null, now);

        const covering = [...lock.activeWindows]
          .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
          .find((w) => Number(w.startMs) <= interval.startMs && Number(w.endMs) >= interval.endMs);

        if (!covering) {
          throw new ParkingError(409, 'NOT_AVAILABLE', 'Spot is not open for instant booking during this time window');
        }
        if (covering.ownerApt === borrowerApt) {
          throw new ParkingError(400, 'SELF_BOOKING', 'You cannot reserve your own open spot');
        }

        const conflict = lock.activeBookings.find(
          (b) => Number(b.startMs) < interval.endMs && Number(b.endMs) > interval.startMs
        );
        if (conflict) {
          throw new ParkingError(409, 'SPOT_ALREADY_BOOKED', 'This spot was just reserved by someone else');
        }

        const bookRef = doc(collection(db, 'bookings'));
        const bookDoc = {
          spotId,
          lenderApt: covering.ownerApt,
          borrowerApt,
          startMs: interval.startMs,
          endMs: interval.endMs,
          note: cleanNote,
          sourceType: 'availability',
          sourceId: String(covering.id),
          status: 'confirmed',
          createdAt: now,
          expireAt: makeExpireAt(interval.endMs),
        };
        tx.set(bookRef, bookDoc);
        tx.set(lockRef, {
          spotId,
          activeBookings: [
            ...lock.activeBookings,
            {
              id: bookRef.id,
              startMs: interval.startMs,
              endMs: interval.endMs,
              borrowerApt,
              lenderApt: covering.ownerApt,
            },
          ],
          activeWindows: lock.activeWindows,
          updatedAt: now,
        });

        return formatBookingRecord({ id: bookRef.id, ...bookDoc }, spotMap);
      });
    },

    async createRequest({ requesterApt, startMs, endMs, note = '', allowAutoAssign = true }) {
      assertApartment(requesterApt);
      const interval = validateInterval(startMs, endMs);
      const cleanNote = sanitizeNote(note);
      const now = Date.now();

      if (allowAutoAssign) {
        if (!cache.loaded) await refreshCacheOnce();
        const candidateSpots = [];
        const seen = new Set();
        for (const win of cache.windows) {
          if (
            win.status === 'active' &&
            win.ownerApt !== requesterApt &&
            Number(win.startMs) <= interval.startMs &&
            Number(win.endMs) >= interval.endMs &&
            !seen.has(win.spotId)
          ) {
            seen.add(win.spotId);
            candidateSpots.push(win.spotId);
          }
        }

        for (const spotId of shuffleArray(candidateSpots)) {
          try {
            const booking = await this.createInstantBooking({
              spotId,
              borrowerApt: requesterApt,
              startMs: interval.startMs,
              endMs: interval.endMs,
              note: cleanNote,
            });
            return {
              autoAssigned: true,
              booking,
              request: null,
            };
          } catch (err) {
            if (err?.code === 'SPOT_ALREADY_BOOKED' || err?.code === 'NOT_AVAILABLE') {
              continue;
            }
            throw err;
          }
        }
      }

      const reqRef = doc(collection(db, 'requests'));
      const reqDoc = {
        requesterApt,
        startMs: interval.startMs,
        endMs: interval.endMs,
        note: cleanNote,
        status: 'open',
        filledByBookingId: null,
        createdAt: now,
        expireAt: makeExpireAt(interval.endMs),
      };
      await setDoc(reqRef, reqDoc);
      const formatted = formatRequestRecord({ id: reqRef.id, ...reqDoc });
      return {
        ...formatted,
        autoAssigned: false,
        request: formatted,
        booking: null,
      };
    },

    async getRequestById(id) {
      if (!id) throw new ParkingError(400, 'INVALID_ID', 'Invalid request ID');
      const reqSnap = await getDoc(doc(db, 'requests', String(id)));
      if (!reqSnap.exists()) {
        throw new ParkingError(404, 'NOT_FOUND', 'Request not found');
      }
      const reqData = { id: reqSnap.id, ...reqSnap.data() };
      let booking = null;
      if (reqData.filledByBookingId) {
        const bSnap = await getDoc(doc(db, 'bookings', String(reqData.filledByBookingId)));
        if (bSnap.exists() && bSnap.data().status === 'confirmed') {
          booking = formatBookingRecord({ id: bSnap.id, ...bSnap.data() }, spotMap);
        }
      }
      return {
        request: formatRequestRecord(reqData),
        booking,
      };
    },

    async cancelRequest(id) {
      if (!id) throw new ParkingError(400, 'INVALID_ID', 'Invalid request ID');
      const docId = String(id);
      return runTransaction(db, async (tx) => {
        const reqRef = doc(db, 'requests', docId);
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists()) {
          throw new ParkingError(404, 'NOT_FOUND', 'Request not found');
        }
        const row = { id: reqSnap.id, ...reqSnap.data() };
        if (row.status !== 'open') {
          throw new ParkingError(409, 'REQUEST_NOT_OPEN', 'Only open requests can be cancelled');
        }
        tx.update(reqRef, { status: 'cancelled' });
        return formatRequestRecord({ ...row, status: 'cancelled' });
      });
    },

    async offerSpotForRequest(requestId, { lenderApt, spotId }) {
      if (!requestId) throw new ParkingError(400, 'INVALID_ID', 'Invalid request ID');
      assertApartment(lenderApt);
      assertSpot(spotId);
      if (!isSpotOwnedBy(spotId, lenderApt)) {
        throw new ParkingError(403, 'NOT_SPOT_OWNER', 'You can only offer your own parking spot');
      }
      const reqDocId = String(requestId);
      const now = Date.now();

      return runTransaction(db, async (tx) => {
        const reqRef = doc(db, 'requests', reqDocId);
        const lockRef = doc(db, 'spotLocks', spotId);
        const [reqSnap, lockSnap] = await Promise.all([tx.get(reqRef), tx.get(lockRef)]);

        if (!reqSnap.exists()) {
          throw new ParkingError(404, 'NOT_FOUND', 'Request not found');
        }
        const req = { id: reqSnap.id, ...reqSnap.data() };

        if (req.status !== 'open') {
          let existingBooking = null;
          if (req.filledByBookingId) {
            const bSnap = await tx.get(doc(db, 'bookings', String(req.filledByBookingId)));
            if (bSnap.exists() && bSnap.data().status === 'confirmed') {
              existingBooking = formatBookingRecord({ id: bSnap.id, ...bSnap.data() }, spotMap);
            }
          }
          throw new ParkingError(409, 'REQUEST_ALREADY_FILLED', 'This request has already been filled', {
            request: formatRequestRecord(req),
            booking: existingBooking,
          });
        }

        if (req.requesterApt === lenderApt) {
          throw new ParkingError(400, 'SELF_OFFER', 'You cannot fulfill your own parking request');
        }

        const lock = normalizeSpotLock(lockSnap.exists() ? lockSnap.data() : null, now);
        const rStart = Number(req.startMs);
        const rEnd = Number(req.endMs);

        const conflict = lock.activeBookings.find(
          (b) => Number(b.startMs) < rEnd && Number(b.endMs) > rStart
        );
        if (conflict) {
          throw new ParkingError(409, 'SPOT_ALREADY_BOOKED', 'This spot already has a confirmed booking during that time');
        }

        const bookRef = doc(collection(db, 'bookings'));
        const bookDoc = {
          spotId,
          lenderApt,
          borrowerApt: req.requesterApt,
          startMs: rStart,
          endMs: rEnd,
          note: req.note || '',
          sourceType: 'request',
          sourceId: reqDocId,
          status: 'confirmed',
          createdAt: now,
          expireAt: makeExpireAt(rEnd),
        };
        tx.set(bookRef, bookDoc);
        tx.update(reqRef, { status: 'filled', filledByBookingId: bookRef.id });
        tx.set(lockRef, {
          spotId,
          activeBookings: [
            ...lock.activeBookings,
            {
              id: bookRef.id,
              startMs: rStart,
              endMs: rEnd,
              borrowerApt: req.requesterApt,
              lenderApt,
            },
          ],
          activeWindows: lock.activeWindows,
          updatedAt: now,
        });

        return {
          request: formatRequestRecord({ ...req, status: 'filled' }),
          booking: formatBookingRecord({ id: bookRef.id, ...bookDoc }, spotMap),
        };
      });
    },

    async reclaimBooking(bookingId, { lenderApt } = {}) {
      if (!bookingId) throw new ParkingError(400, 'INVALID_ID', 'Invalid booking ID');
      if (lenderApt !== undefined) assertApartment(lenderApt);
      const bookDocId = String(bookingId);
      const now = Date.now();

      return runTransaction(db, async (tx) => {
        const bookRef = doc(db, 'bookings', bookDocId);
        const bookSnap = await tx.get(bookRef);
        if (!bookSnap.exists()) {
          throw new ParkingError(404, 'NOT_FOUND', 'Booking not found');
        }
        const booking = { id: bookSnap.id, ...bookSnap.data() };
        if (booking.status !== 'confirmed') {
          throw new ParkingError(409, 'BOOKING_NOT_ACTIVE', 'Booking is no longer active');
        }
        if (lenderApt && booking.lenderApt !== lenderApt) {
          throw new ParkingError(403, 'NOT_LENDER', 'Only the spot lender can reclaim this booking');
        }

        const lockRef = doc(db, 'spotLocks', booking.spotId);
        const sourceRef = booking.sourceId
          ? doc(
              db,
              booking.sourceType === 'request' ? 'requests' : 'availabilityWindows',
              String(booking.sourceId)
            )
          : null;

        const [lockSnap, sourceSnap] = await Promise.all([
          tx.get(lockRef),
          sourceRef ? tx.get(sourceRef) : Promise.resolve(null),
        ]);

        const lock = normalizeSpotLock(lockSnap.exists() ? lockSnap.data() : null, now);
        const nextBookings = lock.activeBookings.filter((b) => String(b.id) !== bookDocId);
        let nextWindows = [...lock.activeWindows];

        tx.update(bookRef, { status: 'reclaimed' });

        let reopenedRequest;
        if (booking.sourceType === 'request' && sourceSnap?.exists()) {
          const origReq = { id: sourceSnap.id, ...sourceSnap.data() };
          tx.update(sourceRef, { status: 'open', filledByBookingId: null });
          reopenedRequest = formatRequestRecord({ ...origReq, status: 'open' });
        } else {
          if (booking.sourceType === 'availability' && sourceSnap?.exists()) {
            const win = { id: sourceSnap.id, ...sourceSnap.data() };
            if (win.status === 'active') {
              tx.update(sourceRef, { status: 'cancelled' });
              nextWindows = nextWindows.filter((w) => String(w.id) !== String(win.id));

              const winStart = Number(win.startMs);
              const winEnd = Number(win.endMs);
              const bStart = Number(booking.startMs);
              const bEnd = Number(booking.endMs);

              if (winStart < bStart) {
                const leftRef = doc(collection(db, 'availabilityWindows'));
                const leftDoc = {
                  spotId: win.spotId,
                  ownerApt: win.ownerApt,
                  startMs: winStart,
                  endMs: bStart,
                  note: win.note || '',
                  status: 'active',
                  createdAt: now,
                  expireAt: makeExpireAt(bStart),
                };
                tx.set(leftRef, leftDoc);
                nextWindows.push({
                  id: leftRef.id,
                  startMs: winStart,
                  endMs: bStart,
                  ownerApt: win.ownerApt,
                  createdAt: now,
                });
              }
              if (winEnd > bEnd) {
                const rightRef = doc(collection(db, 'availabilityWindows'));
                const rightDoc = {
                  spotId: win.spotId,
                  ownerApt: win.ownerApt,
                  startMs: bEnd,
                  endMs: winEnd,
                  note: win.note || '',
                  status: 'active',
                  createdAt: now,
                  expireAt: makeExpireAt(winEnd),
                };
                tx.set(rightRef, rightDoc);
                nextWindows.push({
                  id: rightRef.id,
                  startMs: bEnd,
                  endMs: winEnd,
                  ownerApt: win.ownerApt,
                  createdAt: now,
                });
              }
            }
          }

          const newReqRef = doc(collection(db, 'requests'));
          const newReqDoc = {
            requesterApt: booking.borrowerApt,
            startMs: Number(booking.startMs),
            endMs: Number(booking.endMs),
            note: booking.note || '',
            status: 'open',
            filledByBookingId: null,
            createdAt: now,
            expireAt: makeExpireAt(booking.endMs),
          };
          tx.set(newReqRef, newReqDoc);
          reopenedRequest = formatRequestRecord({ id: newReqRef.id, ...newReqDoc });
        }

        tx.set(lockRef, {
          spotId: booking.spotId,
          activeBookings: nextBookings,
          activeWindows: nextWindows,
          updatedAt: now,
        });

        return {
          booking: formatBookingRecord({ ...booking, status: 'reclaimed' }, spotMap),
          reopenedRequest,
        };
      });
    },

    async cancelBookingByBorrower(bookingId, { borrowerApt } = {}) {
      if (!bookingId) throw new ParkingError(400, 'INVALID_ID', 'Invalid booking ID');
      if (borrowerApt !== undefined) assertApartment(borrowerApt);
      const bookDocId = String(bookingId);
      const now = Date.now();

      return runTransaction(db, async (tx) => {
        const bookRef = doc(db, 'bookings', bookDocId);
        const bookSnap = await tx.get(bookRef);
        if (!bookSnap.exists()) {
          throw new ParkingError(404, 'NOT_FOUND', 'Booking not found');
        }
        const booking = { id: bookSnap.id, ...bookSnap.data() };
        if (booking.status !== 'confirmed') {
          throw new ParkingError(409, 'BOOKING_NOT_ACTIVE', 'Booking is no longer active');
        }
        if (borrowerApt && booking.borrowerApt !== borrowerApt) {
          throw new ParkingError(403, 'NOT_BORROWER', 'Only the borrower can release this booking');
        }

        const lockRef = doc(db, 'spotLocks', booking.spotId);
        const reqRef =
          booking.sourceType === 'request' && booking.sourceId
            ? doc(db, 'requests', String(booking.sourceId))
            : null;
        const [lockSnap, reqSnap] = await Promise.all([
          tx.get(lockRef),
          reqRef ? tx.get(reqRef) : Promise.resolve(null),
        ]);

        const lock = normalizeSpotLock(lockSnap.exists() ? lockSnap.data() : null, now);
        tx.update(bookRef, { status: 'cancelled' });
        if (reqRef && reqSnap?.exists()) {
          tx.update(reqRef, { status: 'cancelled' });
        }
        tx.set(lockRef, {
          spotId: booking.spotId,
          activeBookings: lock.activeBookings.filter((b) => String(b.id) !== bookDocId),
          activeWindows: lock.activeWindows,
          updatedAt: now,
        });

        return formatBookingRecord({ ...booking, status: 'cancelled' }, spotMap);
      });
    },
  };
}
