import { DICT, formatRange, isToday } from './i18n.js';
import { renderYardMap } from './map.js';

const STORAGE = {
  token: 'rpm_token',
  apt: 'rpm_apt',
  lang: 'rpm_lang',
  defaultSpot: 'rpm_default_spot',
};

const state = {
  lang: localStorage.getItem(STORAGE.lang) === 'en' ? 'en' : 'fi',
  token: localStorage.getItem(STORAGE.token) || '',
  apt: localStorage.getItem(STORAGE.apt) || '',
  defaultSpot: localStorage.getItem(STORAGE.defaultSpot) || '',
  publicUrl: '',

  layout: null,
  apartmentSettings: {},
  spotStates: {},
  openRequests: [],
  confirmedBookings: [],
  availabilityWindows: [],

  selectedSpotId: '26',
  queryStartMs: 0,
  queryEndMs: 0,
  activePreset: 'today',

  deepLinkRequestId: parseDeepLinkRequestId(),
  deepLinkData: null,

  eventSource: null,
};

function parseDeepLinkRequestId() {
  const match = window.location.pathname.match(/^\/r\/(\d+)\/?$/);
  return match ? Number.parseInt(match[1], 10) : null;
}

function t() {
  return DICT[state.lang] || DICT.fi;
}

function showToast(msg, isError = false) {
  const region = document.getElementById('toastRegion');
  const node = document.createElement('div');
  node.className = `toast${isError ? ' toast-error' : ''}`;
  node.textContent = msg;
  region.appendChild(node);
  setTimeout(() => node.remove(), 3400);
}

function mapErrorMessage(err) {
  const dict = t();
  if (!err || !err.code) return dict.errGeneric;
  switch (err.code) {
    case 'INVALID_PIN': return dict.errInvalidPin;
    case 'RATE_LIMITED': return dict.errRateLimited;
    case 'REQUEST_ALREADY_FILLED': return dict.errAlreadyFilled;
    case 'SPOT_ALREADY_BOOKED': return dict.errSpotBooked;
    case 'SELF_BOOKING': return dict.errSelfBooking;
    case 'SELF_OFFER': return dict.errSelfOffer;
    case 'INVALID_INTERVAL': return dict.errInvalidTime;
    default: return err.message || dict.errGeneric;
  }
}

async function apiFetch(pathname, { method = 'GET', body = undefined, skipAuth = false } = {}) {
  const headers = {};
  if (!skipAuth && state.token) {
    headers.Authorization = `Bearer ${state.token}`;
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
      clearSession(false);
    }
    const err = new Error(data.message || 'Request failed');
    err.status = res.status;
    err.code = data.error;
    err.data = data;
    throw err;
  }
  return data;
}

function getBaseShareUrl() {
  return state.publicUrl || window.location.origin;
}

function getSpotLabel(spotId) {
  const found = state.layout?.spots?.find((s) => s.id === spotId);
  return found ? found.label : spotId;
}

function getMyDefaultSpot() {
  if (state.apt && state.apartmentSettings[state.apt]) {
    return state.apartmentSettings[state.apt];
  }
  if (state.defaultSpot) return state.defaultSpot;
  const aptObj = state.layout?.apartments?.find((a) => a.id === state.apt);
  return aptObj?.defaultSpot || '26';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toDateInputValue(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toTimeInputValue(d) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseLocalDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return NaN;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
}

function initQueryWindowPreset(preset) {
  state.activePreset = preset;
  const now = new Date();
  let start;
  let end;

  if (preset === 'tomorrow') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 14, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 18, 0, 0, 0);
  } else if (preset === 'weekend') {
    const day = now.getDay(); // 0=Sun..6=Sat
    const daysToSat = (6 - day + 7) % 7 || 7;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSat, 12, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSat, 18, 0, 0, 0);
  } else {
    // Today: next full hour, +4h (clamped cleanly within today)
    const nextHour = Math.min(20, now.getHours() + 1);
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), nextHour, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.min(23, nextHour + 4), 0, 0, 0);
  }

  state.queryStartMs = start.getTime();
  state.queryEndMs = end.getTime();

  document.getElementById('filterDate').value = toDateInputValue(start);
  document.getElementById('filterStart').value = toTimeInputValue(start);
  document.getElementById('filterEnd').value = toTimeInputValue(end);
  syncPresetChipStyles();
}

function syncPresetChipStyles() {
  document.querySelectorAll('#quickChips .chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.preset === state.activePreset);
  });
}

function openWhatsApp(text) {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(t().toastCopied);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(t().toastCopied);
  }
}

function populateSpotSelect(selectEl, spots, selectedId) {
  const dict = t();
  selectEl.innerHTML = '';

  const islandGroup = document.createElement('optgroup');
  islandGroup.label = dict.spotZoneIsland;
  const frontGroup = document.createElement('optgroup');
  frontGroup.label = dict.spotZoneFront;

  for (const s of spots) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = dict.spotLabel(s.label);
    if (s.id === selectedId) opt.selected = true;
    if (s.zone === 'island') islandGroup.appendChild(opt);
    else frontGroup.appendChild(opt);
  }

  selectEl.appendChild(frontGroup);
  selectEl.appendChild(islandGroup);
}

function populateAptSelect(selectEl, apartments, selectedApt) {
  const dict = t();
  selectEl.innerHTML = '';
  for (const a of apartments) {
    const opt = document.createElement('option');
    opt.value = a.id;
    opt.textContent = `${dict.aptPrefix} ${a.id}`;
    if (a.id === selectedApt) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function setLanguage(lang) {
  state.lang = lang === 'en' ? 'en' : 'fi';
  localStorage.setItem(STORAGE.lang, state.lang);
  document.documentElement.lang = state.lang;
  renderStaticLabels();
  if (state.token && state.apt && state.layout) {
    renderAll();
  }
}

function renderStaticLabels() {
  const dict = t();
  document.title = `${dict.brand}`;
  document.getElementById('brandTitle').textContent = dict.brand;
  document.getElementById('langBtnFi').classList.toggle('active', state.lang === 'fi');
  document.getElementById('langBtnEn').classList.toggle('active', state.lang === 'en');

  // Gate labels
  document.getElementById('gateEyebrow').textContent = dict.gateEyebrow;
  document.getElementById('gateHeading').textContent = dict.gateHeading;
  document.getElementById('gateSub').textContent = dict.gateSub;
  document.getElementById('pinLabel').textContent = dict.pinLabel;
  document.getElementById('pinSubmitBtn').textContent = dict.pinContinue;
  document.getElementById('gateAptLabel').textContent = dict.gateAptLabel;
  document.getElementById('gateSpotLabel').textContent = dict.gateSpotLabel;
  document.getElementById('gateSpotHint').textContent = dict.gateSpotHint;
  document.getElementById('aptConfirmBtn').textContent = dict.aptConfirm;
  document.getElementById('gatePrivacyNote').textContent = dict.gatePrivacyNote;

  // Main app static labels
  document.getElementById('mapSectionTitle').textContent = dict.mapTitle;
  document.getElementById('chipToday').textContent = dict.chipToday;
  document.getElementById('chipTomorrow').textContent = dict.chipTomorrow;
  document.getElementById('chipWeekend').textContent = dict.chipWeekend;
  document.getElementById('filterDateLabel').textContent = dict.filterDate;
  document.getElementById('filterStartLabel').textContent = dict.filterStart;
  document.getElementById('filterEndLabel').textContent = dict.filterEnd;
  document.getElementById('legFree').textContent = dict.legFree;
  document.getElementById('legTaken').textContent = dict.legTaken;
  document.getElementById('legClosed').textContent = dict.legClosed;
  document.getElementById('openRequestModalBtn').textContent = dict.btnRequestSpot;
  document.getElementById('openAvailModalBtn').textContent = dict.btnOpenMySpot;

  if (state.apt) {
    document.getElementById('aptPillLabel').textContent = `${dict.aptPrefix} ${state.apt}`;
  }
}

function showGate(step = 'pin') {
  document.getElementById('appView').classList.add('hidden');
  document.getElementById('aptSettingsBtn').classList.add('hidden');
  document.getElementById('gateView').classList.remove('hidden');

  const pinForm = document.getElementById('pinForm');
  const aptForm = document.getElementById('aptSelectForm');
  if (step === 'apt') {
    pinForm.classList.add('hidden');
    aptForm.classList.remove('hidden');
  } else {
    aptForm.classList.add('hidden');
    pinForm.classList.remove('hidden');
    document.getElementById('pinInput').focus();
  }
}

function clearSession(reloadGate = true) {
  localStorage.removeItem(STORAGE.token);
  localStorage.removeItem(STORAGE.apt);
  localStorage.removeItem(STORAGE.defaultSpot);
  state.token = '';
  state.apt = '';
  state.defaultSpot = '';
  disconnectSSE();
  if (reloadGate) showGate('pin');
}

function disconnectSSE() {
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
}

async function connectSSE() {
  disconnectSSE();
  if (!state.token) return;
  const indicator = document.getElementById('liveIndicator');
  const label = document.getElementById('liveLabel');
  try {
    const { ticket } = await apiFetch('/api/events/ticket', { method: 'POST' });
    const es = new EventSource(`/api/events?ticket=${encodeURIComponent(ticket)}`);
    state.eventSource = es;

    es.addEventListener('connected', () => {
      indicator.classList.remove('offline');
      label.textContent = t().liveConnected;
    });

    es.addEventListener('state-changed', () => {
      refreshAll();
    });

    es.onerror = () => {
      indicator.classList.add('offline');
      label.textContent = t().liveOffline;
      es.close();
      state.eventSource = null;
      if (state.token) {
        setTimeout(() => connectSSE(), 4000);
      }
    };
  } catch {
    indicator.classList.add('offline');
    label.textContent = t().liveOffline;
  }
}

async function refreshAll() {
  if (!state.token) return;
  const data = await apiFetch(`/api/bootstrap?start=${state.queryStartMs}&end=${state.queryEndMs}`);
  state.layout = data.layout;
  state.apartmentSettings = data.apartmentSettings || {};
  state.spotStates = data.spotStates || {};
  state.openRequests = data.openRequests || [];
  state.confirmedBookings = data.confirmedBookings || [];
  state.availabilityWindows = data.availabilityWindows || [];
  state.publicUrl = data.publicUrl || '';

  if (state.deepLinkRequestId) {
    try {
      state.deepLinkData = await apiFetch(`/api/requests/${state.deepLinkRequestId}`);
    } catch {
      state.deepLinkData = null;
    }
  } else {
    state.deepLinkData = null;
  }

  renderAll();
}

function renderAll() {
  const dict = t();
  document.getElementById('gateView').classList.add('hidden');
  document.getElementById('appView').classList.remove('hidden');
  document.getElementById('aptSettingsBtn').classList.remove('hidden');
  document.getElementById('aptPillLabel').textContent = `${dict.aptPrefix} ${state.apt}`;

  renderDeepLinkSpotlight();
  renderMapAndStats();
  renderSpotDetail();
  renderFeed();
}

function renderMapAndStats() {
  const dict = t();
  let freeCount = 0;
  let takenCount = 0;
  let closedCount = 0;
  for (const s of state.layout.spots) {
    const st = state.spotStates[s.id]?.state || 'closed';
    if (st === 'free') freeCount += 1;
    else if (st === 'taken') takenCount += 1;
    else closedCount += 1;
  }
  document.getElementById('statFree').textContent = dict.statFree(freeCount);
  document.getElementById('statTaken').textContent = dict.statTaken(takenCount);
  document.getElementById('statClosed').textContent = dict.statClosed(closedCount);

  renderYardMap(document.getElementById('mapContainer'), {
    layout: state.layout,
    spotStates: state.spotStates,
    selectedSpotId: state.selectedSpotId,
    currentApt: state.apt,
    onSelectSpot: (spotId) => {
      state.selectedSpotId = spotId;
      renderMapAndStats();
      renderSpotDetail();
    },
  });
}

function renderSpotDetail() {
  const dict = t();
  const card = document.getElementById('spotDetailCard');
  const spot = state.layout.spots.find((s) => s.id === state.selectedSpotId);
  if (!spot) {
    card.innerHTML = `<p class="spot-detail-sub">${dict.spotSelectPrompt}</p>`;
    return;
  }

  const info = state.spotStates[spot.id] || { state: 'closed' };
  const zoneText = spot.zone === 'island' ? dict.spotZoneIsland : dict.spotZoneFront;

  let badgeClass = 'badge-gray';
  let badgeText = dict.spotClosedBadge;
  let subHtml = `<p class="spot-detail-sub">${dict.spotClosedSub}</p>`;
  let actionsHtml = '';

  if (info.state === 'free' && info.availability) {
    const av = info.availability;
    badgeClass = 'badge-green';
    badgeText = dict.spotFreeBadge;
    const range = formatRange(av.startMs, av.endMs, state.lang);
    subHtml = `<p class="spot-detail-sub">${dict.spotFreeSub(`${dict.aptPrefix} ${av.ownerApt}`, range)}</p>`;
    if (av.note) {
      subHtml += `<div class="item-note">${escapeHtml(av.note)}</div>`;
    }
    if (av.ownerApt === state.apt) {
      actionsHtml = `
        <span class="spot-detail-sub">${dict.ownOpenWindowHint}</span>
        <button type="button" class="btn btn-danger-outline btn-sm" id="spotCloseWinBtn">${dict.closeWindowBtn}</button>
      `;
    } else {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-full" id="spotReserveBtn">${dict.reserveSpotBtn(spot.label)}</button>
      `;
    }
  } else if (info.state === 'taken' && info.booking) {
    const b = info.booking;
    badgeClass = 'badge-red';
    badgeText = dict.spotTakenBadge;
    const range = formatRange(b.startMs, b.endMs, state.lang);
    subHtml = `<p class="spot-detail-sub">${dict.spotTakenSub(`${dict.aptPrefix} ${b.lenderApt}`, `${dict.aptPrefix} ${b.borrowerApt}`, range)}</p>`;
    if (b.note) {
      subHtml += `<div class="item-note">${escapeHtml(b.note)}</div>`;
    }
    if (b.lenderApt === state.apt) {
      actionsHtml = `<button type="button" class="btn btn-danger-outline btn-sm" id="spotReclaimBtn">${dict.reclaimBtn}</button>`;
    } else if (b.borrowerApt === state.apt) {
      actionsHtml = `<button type="button" class="btn btn-secondary btn-sm" id="spotReleaseBtn">${dict.releaseBtn}</button>`;
    }
  } else {
    actionsHtml = `
      <button type="button" class="btn btn-secondary btn-sm" id="spotOpenAvailBtn">${dict.openThisSpotBtn(spot.label)}</button>
      <button type="button" class="btn btn-primary btn-sm" id="spotRequestWaBtn">${dict.requestViaWaBtn}</button>
    `;
  }

  card.innerHTML = `
    <div class="spot-detail-top">
      <div>
        <h2 class="spot-detail-title">${dict.spotLabel(spot.label)}</h2>
        <p class="spot-detail-sub">${zoneText}</p>
      </div>
      <span class="badge ${badgeClass}">${badgeText}</span>
    </div>
    ${subHtml}
    <div class="spot-detail-actions">${actionsHtml}</div>
  `;

  document.getElementById('spotReserveBtn')?.addEventListener('click', () => openReserveModal(spot.id));
  document.getElementById('spotOpenAvailBtn')?.addEventListener('click', () => openAvailabilityModal(spot.id));
  document.getElementById('spotRequestWaBtn')?.addEventListener('click', () => openRequestModal());
  document.getElementById('spotCloseWinBtn')?.addEventListener('click', () => handleCloseAvailability(info.availability.id));
  document.getElementById('spotReclaimBtn')?.addEventListener('click', () => handleReclaimBooking(info.booking));
  document.getElementById('spotReleaseBtn')?.addEventListener('click', () => handleReleaseBooking(info.booking));
}

function renderDeepLinkSpotlight() {
  const wrap = document.getElementById('deepLinkSection');
  if (!state.deepLinkRequestId || !state.deepLinkData) {
    wrap.classList.add('hidden');
    wrap.innerHTML = '';
    return;
  }

  const dict = t();
  const { request: req, booking } = state.deepLinkData;
  const range = formatRange(req.startMs, req.endMs, state.lang);
  const defaultSpot = getMyDefaultSpot();
  const defaultLabel = getSpotLabel(defaultSpot);

  wrap.classList.remove('hidden');

  if (req.status === 'filled' && booking) {
    wrap.innerHTML = `
      <div class="spotlight-card">
        <div class="spotlight-header">
          <span class="badge badge-green">${dict.badgeFilled}</span>
          <button type="button" class="btn-link" id="dismissSpotlightBtn">${dict.spotlightBackBtn}</button>
        </div>
        <h2 class="item-title">${dict.spotlightFilledTitle}</h2>
        <p class="item-meta">${range}</p>
        <p class="spot-detail-sub" style="margin-top:8px;">
          ${dict.spotlightFilledDesc(booking.spotLabel, `${dict.aptPrefix} ${booking.lenderApt}`, `${dict.aptPrefix} ${booking.borrowerApt}`)}
        </p>
      </div>
    `;
    document.getElementById('dismissSpotlightBtn').addEventListener('click', clearDeepLink);
    return;
  }

  const isMine = req.requesterApt === state.apt;
  const link = `${getBaseShareUrl()}/r/${req.id}`;
  const waMsg = dict.waRequestMsg(range, link, req.note);

  wrap.innerHTML = `
    <div class="spotlight-card">
      <div class="spotlight-header">
        <span class="badge badge-amber">${dict.spotlightOpenTitle}</span>
        <button type="button" class="btn-link" id="dismissSpotlightBtn">${dict.spotlightBackBtn}</button>
      </div>
      <h2 class="item-title" style="font-size:18px;">${range}</h2>
      <p class="item-meta">${dict.requestedBy(req.requesterApt)}</p>
      ${req.note ? `<div class="item-note">${escapeHtml(req.note)}</div>` : ''}

      ${
        isMine
          ? `
            <p class="spot-detail-sub" style="margin-top:12px;">${dict.ownRequestNote}</p>
            <div class="spot-detail-actions">
              <button type="button" class="btn btn-whatsapp btn-sm" id="spotShareWaBtn">${dict.shareWaBtn}</button>
              <button type="button" class="btn btn-secondary btn-sm" id="spotCopyMsgBtn">${dict.copyMsgBtn}</button>
              <button type="button" class="btn btn-danger-outline btn-sm" id="spotCancelReqBtn">${dict.cancelRequestBtn}</button>
            </div>
          `
          : `
            <div style="margin-top:14px;">
              <button type="button" class="btn btn-primary btn-full" id="spotlightOfferBtn">${dict.offerMySpotBtn(defaultLabel)}</button>
            </div>
            <div style="text-align:center;margin-top:6px;">
              <button type="button" class="btn-link" id="toggleSpotOverrideBtn">${dict.changeSpotLink}</button>
            </div>
            <div class="inline-spot-picker hidden" id="inlineSpotPicker">
              <label for="overrideSpotSelect" style="font-size:12.5px;font-weight:700;">${dict.fieldSpot}:</label>
              <select id="overrideSpotSelect"></select>
            </div>
            <div class="tip-banner">
              <span>👍</span>
              <span>${dict.waTipBanner}</span>
            </div>
            <p class="reclaim-hint">${dict.reclaimHint}</p>
          `
      }
    </div>
  `;

  document.getElementById('dismissSpotlightBtn').addEventListener('click', clearDeepLink);

  if (isMine) {
    document.getElementById('spotShareWaBtn').addEventListener('click', () => openWhatsApp(waMsg));
    document.getElementById('spotCopyMsgBtn').addEventListener('click', () => copyText(waMsg));
    document.getElementById('spotCancelReqBtn').addEventListener('click', () => handleCancelRequest(req.id));
  } else {
    let chosenSpotId = defaultSpot;
    const selectEl = document.getElementById('overrideSpotSelect');
    populateSpotSelect(selectEl, state.layout.spots, chosenSpotId);

    document.getElementById('toggleSpotOverrideBtn').addEventListener('click', () => {
      document.getElementById('inlineSpotPicker').classList.toggle('hidden');
    });

    selectEl.addEventListener('change', () => {
      chosenSpotId = selectEl.value;
      document.getElementById('spotlightOfferBtn').textContent = dict.offerMySpotBtn(getSpotLabel(chosenSpotId));
    });

    document.getElementById('spotlightOfferBtn').addEventListener('click', () => {
      handleOfferSpot(req, chosenSpotId);
    });
  }
}

function clearDeepLink() {
  state.deepLinkRequestId = null;
  state.deepLinkData = null;
  window.history.replaceState({}, '', '/');
  renderDeepLinkSpotlight();
}

function renderFeed() {
  const dict = t();

  // 1. Open Requests
  document.getElementById('openRequestsHeading').textContent = dict.openRequestsHeading(state.openRequests.length);
  const reqList = document.getElementById('openRequestsList');
  if (state.openRequests.length === 0) {
    reqList.innerHTML = `<div class="empty-card">${dict.emptyRequests}</div>`;
  } else {
    reqList.innerHTML = '';
    const mySpotId = getMyDefaultSpot();
    const mySpotLabel = getSpotLabel(mySpotId);

    for (const req of state.openRequests) {
      const card = document.createElement('article');
      card.className = 'item-card';
      const range = formatRange(req.startMs, req.endMs, state.lang);
      const isMine = req.requesterApt === state.apt;
      const link = `${getBaseShareUrl()}/r/${req.id}`;
      const waMsg = dict.waRequestMsg(range, link, req.note);

      card.innerHTML = `
        <div class="item-card-top">
          <span class="badge badge-amber">${dict.badgeOpen}</span>
          <span class="item-meta">#${req.id}</span>
        </div>
        <h3 class="item-title">${range}</h3>
        <p class="item-meta">${dict.requestedBy(req.requesterApt)}</p>
        ${req.note ? `<div class="item-note">${escapeHtml(req.note)}</div>` : ''}
        <div class="item-actions">
          ${
            isMine
              ? `
                <button type="button" class="btn btn-whatsapp btn-sm" data-act="share">${dict.shareWaBtn}</button>
                <button type="button" class="btn btn-secondary btn-sm" data-act="copy">${dict.copyMsgBtn}</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-act="cancel">${dict.cancelRequestBtn}</button>
              `
              : `
                <button type="button" class="btn btn-primary btn-sm" data-act="offer">${dict.offerMySpotBtn(mySpotLabel)}</button>
              `
          }
        </div>
      `;

      card.querySelector('[data-act="share"]')?.addEventListener('click', () => openWhatsApp(waMsg));
      card.querySelector('[data-act="copy"]')?.addEventListener('click', () => copyText(waMsg));
      card.querySelector('[data-act="cancel"]')?.addEventListener('click', () => handleCancelRequest(req.id));
      card.querySelector('[data-act="offer"]')?.addEventListener('click', () => handleOfferSpot(req, mySpotId));
      reqList.appendChild(card);
    }
  }

  // 2. Confirmed Bookings
  document.getElementById('confirmedBookingsHeading').textContent = dict.confirmedBookingsHeading(state.confirmedBookings.length);
  const bookList = document.getElementById('confirmedBookingsList');
  if (state.confirmedBookings.length === 0) {
    bookList.innerHTML = `<div class="empty-card">${dict.emptyBookings}</div>`;
  } else {
    bookList.innerHTML = '';
    for (const b of state.confirmedBookings) {
      const card = document.createElement('article');
      card.className = 'item-card';
      const range = formatRange(b.startMs, b.endMs, state.lang);
      const todayBadge = isToday(b.startMs) ? dict.badgeToday : dict.badgeConfirmed;

      card.innerHTML = `
        <div class="item-card-top">
          <span class="badge badge-green">${todayBadge}</span>
        </div>
        <h3 class="item-title">${dict.spotLabel(b.spotLabel)}</h3>
        <p class="item-meta">${range} · ${dict.aptPrefix} ${b.lenderApt} → ${dict.aptPrefix} ${b.borrowerApt}</p>
        ${b.note ? `<div class="item-note">${escapeHtml(b.note)}</div>` : ''}
        <div class="item-actions">
          ${b.lenderApt === state.apt ? `<button type="button" class="btn btn-danger-outline btn-sm" data-act="reclaim">${dict.reclaimBtn}</button>` : ''}
          ${b.borrowerApt === state.apt ? `<button type="button" class="btn btn-secondary btn-sm" data-act="release">${dict.releaseBtn}</button>` : ''}
        </div>
      `;

      card.querySelector('[data-act="reclaim"]')?.addEventListener('click', () => handleReclaimBooking(b));
      card.querySelector('[data-act="release"]')?.addEventListener('click', () => handleReleaseBooking(b));
      bookList.appendChild(card);
    }
  }

  // 3. Open Auto-Approved Windows (exclude windows completely covered by a confirmed booking)
  const visibleWindows = state.availabilityWindows.filter((w) => {
    const fullyBooked = state.confirmedBookings.some(
      (b) => b.spotId === w.spotId && b.startMs <= w.startMs && b.endMs >= w.endMs
    );
    return !fullyBooked;
  });
  document.getElementById('openWindowsHeading').textContent = dict.openWindowsHeading(visibleWindows.length);
  const winList = document.getElementById('openWindowsList');
  if (visibleWindows.length === 0) {
    winList.innerHTML = `<div class="empty-card">${dict.emptyWindows}</div>`;
  } else {
    winList.innerHTML = '';
    for (const w of visibleWindows) {
      const card = document.createElement('article');
      card.className = 'item-card';
      const range = formatRange(w.startMs, w.endMs, state.lang);

      card.innerHTML = `
        <div class="item-card-top">
          <span class="badge badge-green">${dict.spotFreeBadge}</span>
          <span class="item-meta">${dict.aptPrefix} ${w.ownerApt}</span>
        </div>
        <h3 class="item-title">${dict.spotLabel(w.spotLabel)}</h3>
        <p class="item-meta">${range}</p>
        ${w.note ? `<div class="item-note">${escapeHtml(w.note)}</div>` : ''}
        <div class="item-actions">
          ${
            w.ownerApt === state.apt
              ? `<button type="button" class="btn btn-danger-outline btn-sm" data-act="close">${dict.closeWindowBtn}</button>`
              : `<button type="button" class="btn btn-primary btn-sm" data-act="inspect">${dict.reserveSpotBtn(w.spotLabel)}</button>`
          }
        </div>
      `;

      card.querySelector('[data-act="close"]')?.addEventListener('click', () => handleCloseAvailability(w.id));
      card.querySelector('[data-act="inspect"]')?.addEventListener('click', () => {
        // Jump map filter to this window's start (capped to 4h or full window) and open reserve modal
        state.selectedSpotId = w.spotId;
        state.queryStartMs = w.startMs;
        state.queryEndMs = Math.min(w.endMs, w.startMs + 4 * 60 * 60 * 1000);
        const s = new Date(state.queryStartMs);
        const e = new Date(state.queryEndMs);
        document.getElementById('filterDate').value = toDateInputValue(s);
        document.getElementById('filterStart').value = toTimeInputValue(s);
        document.getElementById('filterEnd').value = toTimeInputValue(e);
        state.activePreset = '';
        syncPresetChipStyles();
        refreshAll().then(() => openReserveModal(w.spotId));
      });
      winList.appendChild(card);
    }
  }
}

/* Modal Helpers */
function openModal(html) {
  const backdrop = document.getElementById('modalBackdrop');
  const card = document.getElementById('modalCard');
  card.innerHTML = html;
  backdrop.classList.remove('hidden');
  card.querySelector('[data-modal-close]')?.addEventListener('click', closeModal);
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
  document.getElementById('modalCard').innerHTML = '';
}

function openRequestModal() {
  const dict = t();
  const s = new Date(state.queryStartMs);
  const e = new Date(state.queryEndMs);

  openModal(`
    <div class="modal-head">
      <h2 class="modal-title">${dict.modalRequestTitle}</h2>
      <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
    </div>
    <form id="requestForm" class="stack-md">
      <div class="field">
        <label for="reqDate">${dict.fieldDate}</label>
        <input type="date" id="reqDate" value="${toDateInputValue(s)}" required />
      </div>
      <div class="field-row-2">
        <div class="field">
          <label for="reqStart">${dict.fieldStart}</label>
          <input type="time" id="reqStart" value="${toTimeInputValue(s)}" required />
        </div>
        <div class="field">
          <label for="reqEnd">${dict.fieldEnd}</label>
          <input type="time" id="reqEnd" value="${toTimeInputValue(e)}" required />
        </div>
      </div>
      <div class="field">
        <label for="reqNote">${dict.fieldNote}</label>
        <input type="text" id="reqNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
      </div>
      <div class="wa-preview">
        <div class="wa-preview-label">${dict.waPreviewLabel}</div>
        <div class="wa-preview-text" id="reqWaPreview"></div>
      </div>
      <p class="form-error hidden" id="reqFormErr"></p>
      <button type="submit" class="btn btn-whatsapp btn-full" data-mode="wa">${dict.postAndShareWa}</button>
      <button type="button" class="btn btn-secondary btn-full" id="reqPostOnlyBtn">${dict.postOnlyBtn}</button>
    </form>
  `);

  const updatePreview = () => {
    const startMs = parseLocalDateTime(
      document.getElementById('reqDate').value,
      document.getElementById('reqStart').value
    );
    const endMs = parseLocalDateTime(
      document.getElementById('reqDate').value,
      document.getElementById('reqEnd').value
    );
    const note = document.getElementById('reqNote').value.trim();
    const previewEl = document.getElementById('reqWaPreview');
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      previewEl.textContent = dict.waRequestMsg(
        formatRange(startMs, endMs, state.lang),
        `${getBaseShareUrl()}/r/…`,
        note
      );
    } else {
      previewEl.textContent = dict.errInvalidTime;
    }
  };

  ['reqDate', 'reqStart', 'reqEnd', 'reqNote'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updatePreview);
  });
  updatePreview();

  const submitRequest = async (shareToWa) => {
    const errEl = document.getElementById('reqFormErr');
    errEl.classList.add('hidden');
    const startMs = parseLocalDateTime(
      document.getElementById('reqDate').value,
      document.getElementById('reqStart').value
    );
    const endMs = parseLocalDateTime(
      document.getElementById('reqDate').value,
      document.getElementById('reqEnd').value
    );
    const note = document.getElementById('reqNote').value.trim();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      errEl.textContent = dict.errInvalidTime;
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const created = await apiFetch('/api/requests', {
        method: 'POST',
        body: { requesterApt: state.apt, startMs, endMs, note },
      });
      closeModal();
      showToast(dict.toastReqCreated);
      await refreshAll();

      if (shareToWa) {
        const link = `${getBaseShareUrl()}/r/${created.id}`;
        const msg = dict.waRequestMsg(formatRange(created.startMs, created.endMs, state.lang), link, created.note);
        openWhatsApp(msg);
      }
    } catch (err) {
      errEl.textContent = mapErrorMessage(err);
      errEl.classList.remove('hidden');
    }
  };

  document.getElementById('requestForm').addEventListener('submit', (evt) => {
    evt.preventDefault();
    submitRequest(true);
  });
  document.getElementById('reqPostOnlyBtn').addEventListener('click', () => submitRequest(false));
}

function openAvailabilityModal(preselectedSpotId = null) {
  const dict = t();
  const s = new Date(state.queryStartMs);
  const e = new Date(state.queryEndMs);
  const defaultSpot = preselectedSpotId || getMyDefaultSpot();

  openModal(`
    <div class="modal-head">
      <h2 class="modal-title">${dict.modalAvailTitle}</h2>
      <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
    </div>
    <form id="availForm" class="stack-md">
      <div class="field">
        <label for="availSpot">${dict.fieldSpot}</label>
        <select id="availSpot" required></select>
      </div>
      <div class="field-row-2">
        <div class="field">
          <label for="availStartDate">${dict.fieldDate}</label>
          <input type="date" id="availStartDate" value="${toDateInputValue(s)}" required />
        </div>
        <div class="field">
          <label for="availStartTime">${dict.fieldStart}</label>
          <input type="time" id="availStartTime" value="${toTimeInputValue(s)}" required />
        </div>
      </div>
      <div class="field-row-2">
        <div class="field">
          <label for="availEndDate">${dict.fieldEndDate}</label>
          <input type="date" id="availEndDate" value="${toDateInputValue(e)}" required />
        </div>
        <div class="field">
          <label for="availEndTime">${dict.fieldEnd}</label>
          <input type="time" id="availEndTime" value="${toTimeInputValue(e)}" required />
        </div>
      </div>
      <div class="field">
        <label for="availNote">${dict.fieldNote}</label>
        <input type="text" id="availNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
      </div>
      <p class="field-hint">${dict.availHint}</p>
      <p class="form-error hidden" id="availFormErr"></p>
      <button type="submit" class="btn btn-primary btn-full">${dict.saveOpenWindow}</button>
    </form>
  `);

  populateSpotSelect(document.getElementById('availSpot'), state.layout.spots, defaultSpot);

  document.getElementById('availForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('availFormErr');
    errEl.classList.add('hidden');
    const spotId = document.getElementById('availSpot').value;
    const startMs = parseLocalDateTime(
      document.getElementById('availStartDate').value,
      document.getElementById('availStartTime').value
    );
    const endMs = parseLocalDateTime(
      document.getElementById('availEndDate').value,
      document.getElementById('availEndTime').value
    );
    const note = document.getElementById('availNote').value.trim();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      errEl.textContent = dict.errInvalidTime;
      errEl.classList.remove('hidden');
      return;
    }

    try {
      await apiFetch('/api/availability', {
        method: 'POST',
        body: { spotId, ownerApt: state.apt, startMs, endMs, note },
      });
      state.selectedSpotId = spotId;
      closeModal();
      showToast(dict.toastAvailSaved(getSpotLabel(spotId)));
      await refreshAll();
    } catch (err) {
      errEl.textContent = mapErrorMessage(err);
      errEl.classList.remove('hidden');
    }
  });
}

function openReserveModal(spotId) {
  const dict = t();
  const label = getSpotLabel(spotId);
  const range = formatRange(state.queryStartMs, state.queryEndMs, state.lang);

  openModal(`
    <div class="modal-head">
      <h2 class="modal-title">${dict.modalReserveTitle(label)}</h2>
      <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
    </div>
    <form id="reserveForm" class="stack-md">
      <p class="item-meta" style="font-size:14px;font-weight:700;color:#0f172a;">${range}</p>
      <div class="field">
        <label for="reserveNote">${dict.fieldNote}</label>
        <input type="text" id="reserveNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
      </div>
      <p class="form-error hidden" id="reserveFormErr"></p>
      <button type="submit" class="btn btn-primary btn-full">${dict.confirmReserve}</button>
    </form>
  `);

  document.getElementById('reserveForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('reserveFormErr');
    errEl.classList.add('hidden');
    const note = document.getElementById('reserveNote').value.trim();

    try {
      await apiFetch('/api/bookings/instant', {
        method: 'POST',
        body: {
          spotId,
          borrowerApt: state.apt,
          startMs: state.queryStartMs,
          endMs: state.queryEndMs,
          note,
        },
      });
      closeModal();
      showToast(dict.toastBooked(label));
      await refreshAll();
    } catch (err) {
      errEl.textContent = mapErrorMessage(err);
      errEl.classList.remove('hidden');
    }
  });
}

function openSettingsModal() {
  const dict = t();
  openModal(`
    <div class="modal-head">
      <h2 class="modal-title">${dict.modalSettingsTitle}</h2>
      <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
    </div>
    <form id="settingsForm" class="stack-md">
      <div class="field">
        <label for="settingsApt">${dict.settingsAptLabel}</label>
        <select id="settingsApt"></select>
      </div>
      <div class="field">
        <label for="settingsSpot">${dict.settingsSpotLabel}</label>
        <select id="settingsSpot"></select>
      </div>
      <button type="submit" class="btn btn-primary btn-full">${dict.settingsSaveBtn}</button>
      <button type="button" class="btn btn-danger-outline btn-full" id="forgetDeviceBtn">${dict.settingsForgetBtn}</button>
      <p class="privacy-footnote" style="margin-top:4px;">${dict.settingsPrivacy}</p>
    </form>
  `);

  const aptSel = document.getElementById('settingsApt');
  const spotSel = document.getElementById('settingsSpot');
  populateAptSelect(aptSel, state.layout.apartments, state.apt);
  populateSpotSelect(spotSel, state.layout.spots, getMyDefaultSpot());

  aptSel.addEventListener('change', () => {
    const nextApt = aptSel.value;
    const saved = state.apartmentSettings[nextApt] || state.layout.apartments.find((a) => a.id === nextApt)?.defaultSpot || '26';
    spotSel.value = saved;
  });

  document.getElementById('settingsForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const newApt = aptSel.value;
    const newSpot = spotSel.value;
    try {
      await apiFetch(`/api/apartments/${encodeURIComponent(newApt)}/settings`, {
        method: 'PUT',
        body: { defaultSpotId: newSpot },
      });
      state.apt = newApt;
      state.defaultSpot = newSpot;
      localStorage.setItem(STORAGE.apt, newApt);
      localStorage.setItem(STORAGE.defaultSpot, newSpot);
      closeModal();
      showToast(dict.toastSettingsSaved);
      await refreshAll();
    } catch (err) {
      showToast(mapErrorMessage(err), true);
    }
  });

  document.getElementById('forgetDeviceBtn').addEventListener('click', () => {
    closeModal();
    clearSession(true);
  });
}

async function handleOfferSpot(req, spotId) {
  const dict = t();
  try {
    const res = await apiFetch(`/api/requests/${req.id}/offer`, {
      method: 'POST',
      body: { lenderApt: state.apt, spotId },
    });
    await refreshAll();
    openModal(`
      <div class="modal-head">
        <h2 class="modal-title">${dict.modalOfferedTitle}</h2>
        <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
      </div>
      <div class="stack-md">
        <p class="item-meta" style="font-size:14.5px;color:#0f172a;">
          ${dict.offeredDoneBody(res.booking.spotLabel, res.booking.borrowerApt)}
        </p>
        <div class="tip-banner" style="margin-top:0;">
          <span>👍</span>
          <span>${dict.waTipBanner}</span>
        </div>
        <button type="button" class="btn btn-primary btn-full" data-modal-close>OK</button>
      </div>
    `);
  } catch (err) {
    showToast(mapErrorMessage(err), true);
    await refreshAll();
  }
}

async function handleReclaimBooking(booking) {
  const dict = t();
  try {
    const res = await apiFetch(`/api/bookings/${booking.id}/reclaim`, {
      method: 'POST',
      body: { lenderApt: state.apt },
    });
    await refreshAll();

    const reopened = res.reopenedRequest;
    const link = `${getBaseShareUrl()}/r/${reopened.id}`;
    const range = formatRange(booking.startMs, booking.endMs, state.lang);
    const msg = dict.waReclaimMsg(booking.spotLabel, booking.borrowerApt, range, link);

    openModal(`
      <div class="modal-head">
        <h2 class="modal-title">${dict.modalReclaimTitle}</h2>
        <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
      </div>
      <div class="stack-md">
        <p class="item-meta" style="font-size:14px;color:#0f172a;">
          ${dict.reclaimDoneBody(booking.spotLabel, booking.borrowerApt)}
        </p>
        <div class="wa-preview">
          <div class="wa-preview-label">${dict.waPreviewLabel}</div>
          <div class="wa-preview-text">${escapeHtml(msg)}</div>
        </div>
        <button type="button" class="btn btn-whatsapp btn-full" id="reclaimWaBtn">${dict.notifyWaBtn}</button>
        <button type="button" class="btn btn-secondary btn-full" id="reclaimCopyBtn">${dict.copyMsgBtn}</button>
      </div>
    `);

    document.getElementById('reclaimWaBtn').addEventListener('click', () => openWhatsApp(msg));
    document.getElementById('reclaimCopyBtn').addEventListener('click', () => copyText(msg));
  } catch (err) {
    showToast(mapErrorMessage(err), true);
  }
}

async function handleReleaseBooking(booking) {
  const dict = t();
  try {
    await apiFetch(`/api/bookings/${booking.id}/cancel`, {
      method: 'POST',
      body: { borrowerApt: state.apt },
    });
    showToast(dict.toastReleased);
    await refreshAll();
  } catch (err) {
    showToast(mapErrorMessage(err), true);
  }
}

async function handleCloseAvailability(id) {
  const dict = t();
  try {
    await apiFetch(`/api/availability/${id}`, { method: 'DELETE' });
    showToast(dict.toastAvailClosed);
    await refreshAll();
  } catch (err) {
    showToast(mapErrorMessage(err), true);
  }
}

async function handleCancelRequest(id) {
  const dict = t();
  try {
    await apiFetch(`/api/requests/${id}`, { method: 'DELETE' });
    if (state.deepLinkRequestId === id) {
      clearDeepLink();
    }
    showToast(dict.toastReqCancelled);
    await refreshAll();
  } catch (err) {
    showToast(mapErrorMessage(err), true);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Event Wiring & Bootstrap */
function wireEvents() {
  document.getElementById('langBtnFi').addEventListener('click', () => setLanguage('fi'));
  document.getElementById('langBtnEn').addEventListener('click', () => setLanguage('en'));
  document.getElementById('aptSettingsBtn').addEventListener('click', openSettingsModal);
  document.getElementById('openRequestModalBtn').addEventListener('click', openRequestModal);
  document.getElementById('openAvailModalBtn').addEventListener('click', () => openAvailabilityModal());

  document.getElementById('brandLink').addEventListener('click', (evt) => {
    evt.preventDefault();
    clearDeepLink();
  });

  document.getElementById('modalBackdrop').addEventListener('click', (evt) => {
    if (evt.target.id === 'modalBackdrop') closeModal();
  });

  document.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape') closeModal();
  });

  // Quick date presets
  document.querySelectorAll('#quickChips .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      initQueryWindowPreset(btn.dataset.preset);
      refreshAll();
    });
  });

  // Manual date/time filter inputs
  const onFilterChange = () => {
    const startMs = parseLocalDateTime(
      document.getElementById('filterDate').value,
      document.getElementById('filterStart').value
    );
    const endMs = parseLocalDateTime(
      document.getElementById('filterDate').value,
      document.getElementById('filterEnd').value
    );
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      state.queryStartMs = startMs;
      state.queryEndMs = endMs;
      state.activePreset = '';
      syncPresetChipStyles();
      refreshAll();
    }
  };
  ['filterDate', 'filterStart', 'filterEnd'].forEach((id) => {
    document.getElementById(id).addEventListener('change', onFilterChange);
  });

  // Gate Step 1: PIN form
  document.getElementById('pinForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('pinError');
    errEl.classList.add('hidden');
    const pin = document.getElementById('pinInput').value.trim();

    try {
      const res = await apiFetch('/api/auth/verify', {
        method: 'POST',
        body: { pin },
        skipAuth: true,
      });
      state.token = res.token;
      state.apartmentSettings = res.apartmentSettings || {};
      localStorage.setItem(STORAGE.token, res.token);

      const aptSel = document.getElementById('gateAptSelect');
      const spotSel = document.getElementById('gateSpotSelect');
      const initialApt = state.apt || res.apartments[0]?.id || 'D7';
      populateAptSelect(aptSel, res.apartments, initialApt);
      const initialSpot = state.apartmentSettings[initialApt] || res.apartments.find((a) => a.id === initialApt)?.defaultSpot || '26';
      populateSpotSelect(spotSel, res.spots, initialSpot);

      aptSel.onchange = () => {
        const chosen = aptSel.value;
        const suggested = state.apartmentSettings[chosen] || res.apartments.find((a) => a.id === chosen)?.defaultSpot || '26';
        spotSel.value = suggested;
      };

      showGate('apt');
    } catch (err) {
      errEl.textContent = mapErrorMessage(err);
      errEl.classList.remove('hidden');
    }
  });

  // Gate Step 2: Apartment & default spot selection
  document.getElementById('aptSelectForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const chosenApt = document.getElementById('gateAptSelect').value;
    const chosenSpot = document.getElementById('gateSpotSelect').value;

    state.apt = chosenApt;
    state.defaultSpot = chosenSpot;
    localStorage.setItem(STORAGE.apt, chosenApt);
    localStorage.setItem(STORAGE.defaultSpot, chosenSpot);

    try {
      await apiFetch(`/api/apartments/${encodeURIComponent(chosenApt)}/settings`, {
        method: 'PUT',
        body: { defaultSpotId: chosenSpot },
      });
    } catch {
      // Proceed even if saving preference fails transiently
    }

    await enterApp();
  });
}

async function enterApp() {
  try {
    await refreshAll();
    connectSSE();
  } catch (err) {
    if (err.status === 401) {
      showGate('pin');
    } else {
      showToast(mapErrorMessage(err), true);
    }
  }
}

async function boot() {
  renderStaticLabels();
  initQueryWindowPreset('today');
  wireEvents();

  if (state.token && state.apt) {
    await enterApp();
  } else {
    showGate('pin');
  }
}

boot();
