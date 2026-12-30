import { FIREBASE_CONFIG } from './firebase-config.js';
import { MIN_PASSWORD_LENGTH, ParkingError } from './parkingLogic.js';

const LOCAL_TOKEN_KEY = 'rpm_token';

async function detectFirebaseConfig() {
  // 1. Auto-discovery on Firebase Hosting (same-origin reserved URL)
  try {
    const res = await fetch('/__/firebase/init.json', { cache: 'no-store' });
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await res.json();
        if (json && json.projectId && json.apiKey) {
          return json;
        }
      }
    }
  } catch {
    // Not on Firebase Hosting; fall through
  }

  // 2. Optional manual config in public/firebase-config.js
  if (FIREBASE_CONFIG && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.apiKey) {
    return FIREBASE_CONFIG;
  }

  return null;
}

function createLocalHttpClient() {
  let token = localStorage.getItem(LOCAL_TOKEN_KEY) || '';
  let authLostCallback = null;
  let eventSource = null;

  async function apiFetch(pathname, { method = 'GET', body = undefined, skipAuth = false } = {}) {
    const headers = {};
    if (!skipAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(pathname, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && !skipAuth) {
        token = '';
        localStorage.removeItem(LOCAL_TOKEN_KEY);
        if (authLostCallback) authLostCallback();
      }
      throw new ParkingError(res.status, data.error || 'REQUEST_FAILED', data.message || 'Request failed', data);
    }
    return data;
  }

  function closeEvents() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  }

  return {
    mode: 'local',

    onAuthLost(cb) {
      authLostCallback = cb;
    },

    async init() {
      token = localStorage.getItem(LOCAL_TOKEN_KEY) || '';
      return {
        mode: 'local',
        authenticated: Boolean(token),
        layout: null,
        apartmentSettings: {},
        publicUrl: '',
      };
    },

    async signIn(password) {
      const trimmed = typeof password === 'string' ? password.trim() : '';
      if (trimmed.length < MIN_PASSWORD_LENGTH) {
        throw new ParkingError(
          400,
          'PASSWORD_TOO_SHORT',
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
        );
      }
      const res = await apiFetch('/api/auth/verify', {
        method: 'POST',
        body: { password: trimmed },
        skipAuth: true,
      });
      token = res.token;
      localStorage.setItem(LOCAL_TOKEN_KEY, token);
      return res;
    },

    async signOut() {
      closeEvents();
      token = '';
      localStorage.removeItem(LOCAL_TOKEN_KEY);
    },

    subscribeRealtime({ onChange, onConnectionChange }) {
      closeEvents();
      let cancelled = false;

      async function connect() {
        if (cancelled || !token) return;
        try {
          const { ticket } = await apiFetch('/api/events/ticket', { method: 'POST' });
          if (cancelled) return;
          const es = new EventSource(`/api/events?ticket=${encodeURIComponent(ticket)}`);
          eventSource = es;

          es.addEventListener('connected', () => {
            if (onConnectionChange) onConnectionChange(false);
          });
          es.addEventListener('state-changed', () => {
            if (onChange) onChange();
          });
          es.onerror = () => {
            if (onConnectionChange) onConnectionChange(true);
            es.close();
            if (eventSource === es) eventSource = null;
            if (!cancelled && token) {
              setTimeout(connect, 4000);
            }
          };
        } catch {
          if (onConnectionChange) onConnectionChange(true);
          if (!cancelled && token) {
            setTimeout(connect, 5000);
          }
        }
      }

      connect();

      return () => {
        cancelled = true;
        closeEvents();
      };
    },

    async getBootstrap(startMs, endMs) {
      return apiFetch(`/api/bootstrap?start=${startMs}&end=${endMs}`);
    },

    async setApartmentDefaultSpot(aptId, defaultSpotId) {
      return apiFetch(`/api/apartments/${encodeURIComponent(aptId)}/settings`, {
        method: 'PUT',
        body: { defaultSpotId },
      });
    },

    async createAvailability(payload) {
      return apiFetch('/api/availability', { method: 'POST', body: payload });
    },

    async cancelAvailability(id, { ownerApt } = {}) {
      const qs = ownerApt ? `?ownerApt=${encodeURIComponent(ownerApt)}` : '';
      return apiFetch(`/api/availability/${encodeURIComponent(id)}${qs}`, { method: 'DELETE' });
    },

    async createInstantBooking(payload) {
      return apiFetch('/api/bookings/instant', { method: 'POST', body: payload });
    },

    async createRequest(payload) {
      return apiFetch('/api/requests', { method: 'POST', body: payload });
    },

    async getRequestById(id) {
      return apiFetch(`/api/requests/${encodeURIComponent(id)}`);
    },

    async cancelRequest(id) {
      return apiFetch(`/api/requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },

    async offerSpotForRequest(requestId, payload) {
      return apiFetch(`/api/requests/${encodeURIComponent(requestId)}/offer`, {
        method: 'POST',
        body: payload,
      });
    },

    async reclaimBooking(bookingId, payload) {
      return apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/reclaim`, {
        method: 'POST',
        body: payload,
      });
    },

    async cancelBookingByBorrower(bookingId, payload) {
      return apiFetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
        method: 'POST',
        body: payload,
      });
    },
  };
}

export async function createDataClient() {
  const fbConfig = await detectFirebaseConfig();
  if (fbConfig) {
    const { createFirebaseClient } = await import('./firebaseClient.js');
    return createFirebaseClient(fbConfig);
  }
  return createLocalHttpClient();
}
