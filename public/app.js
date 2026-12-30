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
  mapZoom: 1,
  fsMapOpen: false,
  fsMapZoom: 1.5,

  deepLinkRequestId: parseDeepLinkRequestId(),
  deepLinkData: null,

  eventSource: null,
};

const TIME_SLOTS = (() => {
  const slots = [];
  for (let h = 0; h < 24; h++) {
    slots.push(`${String(h).padStart(2, '0')}:00`);
    slots.push(`${String(h).padStart(2, '0')}:30`);
  }
  slots.push('23:59');
  return slots;
})();

function formatSlotLabel(slot) {
  return slot === '23:59' ? '24:00' : slot;
}

function snapToSlot(d) {
  const hh = d.getHours();
  const mm = d.getMinutes();
  if (hh === 23 && mm >= 45) return '23:59';
  const rounded = mm < 30 ? '00' : '30';
  return `${pad2(hh)}:${rounded}`;
}

function populateTimeSelect(selectEl, selectedSlot) {
  selectEl.innerHTML = '';
  for (const slot of TIME_SLOTS) {
    const opt = document.createElement('option');
    opt.value = slot;
    opt.textContent = formatSlotLabel(slot);
    if (slot === selectedSlot) opt.selected = true;
    selectEl.appendChild(opt);
  }
}

function nextSlotAfter(slot, hoursAhead = 2) {
  const idx = TIME_SLOTS.indexOf(slot);
  if (idx < 0) return '18:00';
  return TIME_SLOTS[Math.min(TIME_SLOTS.length - 1, idx + hoursAhead * 2)];
}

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
  return snapToSlot(d);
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
  populateTimeSelect(document.getElementById('filterStart'), toTimeInputValue(start));
  populateTimeSelect(document.getElementById('filterEnd'), toTimeInputValue(end));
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
  const liveIndicator = document.getElementById('liveIndicator');
  document.getElementById('liveLabel').textContent = liveIndicator.classList.contains('offline')
    ? dict.liveOffline
    : dict.liveConnected;
  document.getElementById('chipToday').textContent = dict.chipToday;
  document.getElementById('chipTomorrow').textContent = dict.chipTomorrow;
  document.getElementById('chipWeekend').textContent = dict.chipWeekend;
  document.getElementById('filterDateLabel').textContent = dict.filterDate;
  document.getElementById('filterStartLabel').textContent = dict.filterStart;
  document.getElementById('filterEndLabel').textContent = dict.filterEnd;
  document.getElementById('legFree').textContent = dict.legFree;
  document.getElementById('legTaken').textContent = dict.legTaken;
  document.getElementById('legClosed').textContent = dict.legClosed;
  document.getElementById('mapFocusIslandBtn').textContent = dict.mapFocusIsland;
  document.getElementById('mapExpandBtn').textContent = dict.mapExpand;
  document.getElementById('fsCloseBtn').textContent = dict.mapCloseFs;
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
  document.getElementById('mapZoomResetBtn').textContent = `${Math.round(state.mapZoom * 100)}%`;

  const mainViewport = document.getElementById('mapContainer');
  const prevScrollX = mainViewport.scrollLeft;
  const prevScrollY = mainViewport.scrollTop;

  const mapLabels = {
    rock: dict.mapLandmarkRock,
    play1: dict.mapLandmarkPlay1,
    play2: dict.mapLandmarkPlay2,
    tech: dict.mapLandmarkTech,
  };

  renderYardMap(mainViewport, {
    layout: state.layout,
    spotStates: state.spotStates,
    selectedSpotId: state.selectedSpotId,
    currentApt: state.apt,
    zoom: state.mapZoom,
    labels: mapLabels,
    onSelectSpot: (spotId) => {
      state.selectedSpotId = spotId;
      renderMapAndStats();
      renderSpotDetail();
    },
  });

  if (state.mapZoom > 1) {
    mainViewport.scrollLeft = prevScrollX;
    mainViewport.scrollTop = prevScrollY;
  }

  if (state.fsMapOpen) {
    renderFullscreenMap();
  }
}

function centerViewportOnIsland(viewport) {
  requestAnimationFrame(() => {
    const maxX = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const maxY = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    // Island bays 22–29 sit near x≈52%, y≈54% of the tightened viewBox
    viewport.scrollTo({
      left: Math.round(maxX * 0.54),
      top: Math.round(maxY * 0.54),
      behavior: 'smooth',
    });
  });
}

function renderFullscreenMap() {
  const dict = t();
  document.getElementById('fsZoomResetBtn').textContent = `${Math.round(state.fsMapZoom * 100)}%`;
  const fsViewport = document.getElementById('fsMapContainer');
  const prevX = fsViewport.scrollLeft;
  const prevY = fsViewport.scrollTop;

  renderYardMap(fsViewport, {
    layout: state.layout,
    spotStates: state.spotStates,
    selectedSpotId: state.selectedSpotId,
    currentApt: state.apt,
    zoom: state.fsMapZoom,
    labels: {
      rock: dict.mapLandmarkRock,
      play1: dict.mapLandmarkPlay1,
      play2: dict.mapLandmarkPlay2,
      tech: dict.mapLandmarkTech,
    },
    onSelectSpot: (spotId) => {
      state.selectedSpotId = spotId;
      renderMapAndStats();
      renderSpotDetail();
    },
  });

  if (state.fsMapZoom > 1) {
    fsViewport.scrollLeft = prevX;
    fsViewport.scrollTop = prevY;
  }
  renderSpotDetailInto(document.getElementById('fsSpotDetail'), true);
}

function openFullscreenMap() {
  state.fsMapOpen = true;
  state.fsMapZoom = window.innerWidth < 700 ? 1.65 : 1.35;
  document.getElementById('fullscreenMapOverlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderFullscreenMap();
  centerViewportOnIsland(document.getElementById('fsMapContainer'));
}

function closeFullscreenMap() {
  state.fsMapOpen = false;
  document.getElementById('fullscreenMapOverlay').classList.add('hidden');
  document.body.style.overflow = '';
}

function renderSpotDetail() {
  renderSpotDetailInto(document.getElementById('spotDetailCard'), false);
  if (state.fsMapOpen) {
    renderSpotDetailInto(document.getElementById('fsSpotDetail'), true);
  }
}

function renderSpotDetailInto(card, fromFullscreen) {
  const dict = t();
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
        <button type="button" class="btn btn-danger-outline btn-sm" data-spot-act="closeWin">${dict.closeWindowBtn}</button>
      `;
    } else {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-full" data-spot-act="reserve">${dict.reserveSpotBtn(spot.label)}</button>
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
      actionsHtml = `<button type="button" class="btn btn-danger-outline btn-sm" data-spot-act="reclaim">${dict.reclaimBtn}</button>`;
    } else if (b.borrowerApt === state.apt) {
      actionsHtml = `<button type="button" class="btn btn-secondary btn-sm" data-spot-act="release">${dict.releaseBtn}</button>`;
    }
  } else {
    actionsHtml = `
      <button type="button" class="btn btn-secondary btn-sm" data-spot-act="openAvail">${dict.openThisSpotBtn(spot.label)}</button>
      <button type="button" class="btn btn-primary btn-sm" data-spot-act="requestWa">${dict.requestViaWaBtn}</button>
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

  card.querySelector('[data-spot-act="reserve"]')?.addEventListener('click', () => {
    if (fromFullscreen) closeFullscreenMap();
    openReserveModal(spot.id, info.availability);
  });
  card.querySelector('[data-spot-act="openAvail"]')?.addEventListener('click', () => {
    if (fromFullscreen) closeFullscreenMap();
    openAvailabilityModal(spot.id);
  });
  card.querySelector('[data-spot-act="requestWa"]')?.addEventListener('click', () => {
    if (fromFullscreen) closeFullscreenMap();
    openRequestModal();
  });
  card.querySelector('[data-spot-act="closeWin"]')?.addEventListener('click', () => handleCloseAvailability(info.availability.id));
  card.querySelector('[data-spot-act="reclaim"]')?.addEventListener('click', () => {
    if (fromFullscreen) closeFullscreenMap();
    handleReclaimBooking(info.booking);
  });
  card.querySelector('[data-spot-act="release"]')?.addEventListener('click', () => handleReleaseBooking(info.booking));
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

  // 3. Open Auto-Approved Windows (only show windows with remaining free time)
  const visibleWindows = state.availabilityWindows.filter((w) => {
    const segs = Array.isArray(w.remainingSegments) ? w.remainingSegments : [{ startMs: w.startMs, endMs: w.endMs }];
    return segs.some((seg) => seg.endMs > seg.startMs);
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
      const remaining = Array.isArray(w.remainingSegments) ? w.remainingSegments : [{ startMs: w.startMs, endMs: w.endMs }];
      const booked = Array.isArray(w.bookedSegments) ? w.bookedSegments : [];
      const isPartial = booked.length > 0;

      const segmentsHtml = isPartial
        ? `
          <div class="segment-section">
            <div class="segment-label">${dict.remainingFreeLabel}</div>
            <div class="segment-list">
              ${remaining.map((seg) => `<span class="segment-chip segment-chip-free">${formatRange(seg.startMs, seg.endMs, state.lang)}</span>`).join('')}
            </div>
          </div>
        `
        : '';

      card.innerHTML = `
        <div class="item-card-top">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-green">${dict.spotFreeBadge}</span>
            ${isPartial ? `<span class="badge badge-amber">${dict.badgePartiallyBooked}</span>` : ''}
          </div>
          <span class="item-meta">${dict.aptPrefix} ${w.ownerApt}</span>
        </div>
        <h3 class="item-title">${dict.spotLabel(w.spotLabel)}</h3>
        <p class="item-meta">${range}</p>
        ${segmentsHtml}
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
        state.selectedSpotId = w.spotId;
        renderMapAndStats();
        renderSpotDetail();
        openReserveModal(w.spotId, w);
      });
      winList.appendChild(card);
    }
  }
}

/* Helper: count other neighbors' open free spots that fully cover [startMs, endMs) */
function countAutoAssignableSpots(startMs, endMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  const spotIds = new Set();
  for (const w of state.availabilityWindows) {
    if (w.ownerApt === state.apt) continue;
    const segs = Array.isArray(w.remainingSegments) ? w.remainingSegments : [{ startMs: w.startMs, endMs: w.endMs }];
    if (segs.some((seg) => seg.startMs <= startMs && seg.endMs >= endMs)) {
      spotIds.add(w.spotId);
    }
  }
  return spotIds.size;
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
      <div class="field-row-2 field-row-date-time">
        <div class="field">
          <label for="reqDate">${dict.fieldDate}</label>
          <input type="date" id="reqDate" value="${toDateInputValue(s)}" required />
        </div>
        <div class="field">
          <label for="reqStart">${dict.fieldStart}</label>
          <select id="reqStart" required></select>
        </div>
      </div>
      <div class="field-row-2 field-row-date-time">
        <div class="field">
          <label for="reqEndDate">${dict.fieldEndDate}</label>
          <input type="date" id="reqEndDate" value="${toDateInputValue(e)}" required />
        </div>
        <div class="field">
          <label for="reqEnd">${dict.fieldEnd}</label>
          <select id="reqEnd" required></select>
        </div>
      </div>
      <div class="field">
        <label for="reqNote">${dict.fieldNote}</label>
        <input type="text" id="reqNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
      </div>
      <div class="auto-assign-banner hidden" id="reqAutoAssignBanner"></div>
      <div class="wa-preview" id="reqWaPreviewWrap">
        <div class="wa-preview-label">${dict.waPreviewLabel}</div>
        <div class="wa-preview-text" id="reqWaPreview"></div>
      </div>
      <p class="form-error hidden" id="reqFormErr"></p>
      <button type="submit" class="btn btn-whatsapp btn-full" id="reqPrimaryBtn">${dict.postAndShareWa}</button>
      <button type="button" class="btn btn-secondary btn-full" id="reqPostOnlyBtn">${dict.postOnlyBtn}</button>
    </form>
  `);

  const reqDateEl = document.getElementById('reqDate');
  const reqEndDateEl = document.getElementById('reqEndDate');
  const reqStartEl = document.getElementById('reqStart');
  const reqEndEl = document.getElementById('reqEnd');
  populateTimeSelect(reqStartEl, toTimeInputValue(s));
  populateTimeSelect(reqEndEl, toTimeInputValue(e));

  const updatePreview = () => {
    const startMs = parseLocalDateTime(reqDateEl.value, reqStartEl.value);
    const endMs = parseLocalDateTime(reqEndDateEl.value, reqEndEl.value);
    const note = document.getElementById('reqNote').value.trim();
    const previewEl = document.getElementById('reqWaPreview');
    const previewWrap = document.getElementById('reqWaPreviewWrap');
    const autoBanner = document.getElementById('reqAutoAssignBanner');
    const primaryBtn = document.getElementById('reqPrimaryBtn');
    const postOnlyBtn = document.getElementById('reqPostOnlyBtn');

    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      const freeMatches = countAutoAssignableSpots(startMs, endMs);
      if (freeMatches > 0) {
        autoBanner.textContent = dict.autoAssignBanner(freeMatches);
        autoBanner.classList.remove('hidden');
        previewWrap.classList.add('hidden');
        postOnlyBtn.classList.add('hidden');
        primaryBtn.className = 'btn btn-primary btn-full';
        primaryBtn.textContent = dict.autoAssignBtn;
      } else {
        autoBanner.classList.add('hidden');
        previewWrap.classList.remove('hidden');
        postOnlyBtn.classList.remove('hidden');
        primaryBtn.className = 'btn btn-whatsapp btn-full';
        primaryBtn.textContent = dict.postAndShareWa;
        previewEl.textContent = dict.waRequestMsg(
          formatRange(startMs, endMs, state.lang),
          `${getBaseShareUrl()}/r/…`,
          note
        );
      }
    } else {
      autoBanner.classList.add('hidden');
      previewWrap.classList.remove('hidden');
      previewEl.textContent = dict.errInvalidTime;
    }
  };

  reqDateEl.addEventListener('change', () => {
    if (reqEndDateEl.value < reqDateEl.value) {
      reqEndDateEl.value = reqDateEl.value;
    }
    updatePreview();
  });
  reqStartEl.addEventListener('change', () => {
    if (reqDateEl.value === reqEndDateEl.value && TIME_SLOTS.indexOf(reqStartEl.value) >= TIME_SLOTS.indexOf(reqEndEl.value)) {
      reqEndEl.value = nextSlotAfter(reqStartEl.value, 2);
    }
    updatePreview();
  });
  reqEndDateEl.addEventListener('change', updatePreview);
  reqEndEl.addEventListener('change', updatePreview);
  document.getElementById('reqNote').addEventListener('input', updatePreview);
  updatePreview();

  const submitRequest = async (shareToWa) => {
    const errEl = document.getElementById('reqFormErr');
    errEl.classList.add('hidden');
    const startMs = parseLocalDateTime(reqDateEl.value, reqStartEl.value);
    const endMs = parseLocalDateTime(reqEndDateEl.value, reqEndEl.value);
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

      if (created.autoAssigned && created.booking) {
        const b = created.booking;
        state.selectedSpotId = b.spotId;
        closeModal();
        await refreshAll();
        openModal(`
          <div class="modal-head">
            <h2 class="modal-title">${dict.modalAutoAssignedTitle}</h2>
            <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
          </div>
          <div class="stack-md">
            <p class="item-meta" style="font-size:14.5px;color:#0f172a;">
              ${dict.autoAssignedBody(b.spotLabel, `${dict.aptPrefix} ${b.lenderApt}`, formatRange(b.startMs, b.endMs, state.lang))}
            </p>
            <button type="button" class="btn btn-primary btn-full" data-modal-close>OK</button>
          </div>
        `);
        return;
      }

      const reqObj = created.request || created;
      closeModal();
      showToast(dict.toastReqCreated);
      await refreshAll();

      if (shareToWa) {
        const link = `${getBaseShareUrl()}/r/${reqObj.id}`;
        const msg = dict.waRequestMsg(formatRange(reqObj.startMs, reqObj.endMs, state.lang), link, reqObj.note);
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
      <div class="field-row-2 field-row-date-time">
        <div class="field">
          <label for="availStartDate">${dict.fieldDate}</label>
          <input type="date" id="availStartDate" value="${toDateInputValue(s)}" required />
        </div>
        <div class="field">
          <label for="availStartTime">${dict.fieldStart}</label>
          <select id="availStartTime" required></select>
        </div>
      </div>
      <div class="field-row-2 field-row-date-time">
        <div class="field">
          <label for="availEndDate">${dict.fieldEndDate}</label>
          <input type="date" id="availEndDate" value="${toDateInputValue(e)}" required />
        </div>
        <div class="field">
          <label for="availEndTime">${dict.fieldEnd}</label>
          <select id="availEndTime" required></select>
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
  const startDateEl = document.getElementById('availStartDate');
  const endDateEl = document.getElementById('availEndDate');
  const startTimeEl = document.getElementById('availStartTime');
  const endTimeEl = document.getElementById('availEndTime');
  populateTimeSelect(startTimeEl, toTimeInputValue(s));
  populateTimeSelect(endTimeEl, toTimeInputValue(e));

  startDateEl.addEventListener('change', () => {
    if (endDateEl.value < startDateEl.value) {
      endDateEl.value = startDateEl.value;
    }
  });
  startTimeEl.addEventListener('change', () => {
    if (startDateEl.value === endDateEl.value && TIME_SLOTS.indexOf(startTimeEl.value) >= TIME_SLOTS.indexOf(endTimeEl.value)) {
      endTimeEl.value = nextSlotAfter(startTimeEl.value, 2);
    }
  });

  document.getElementById('availForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('availFormErr');
    errEl.classList.add('hidden');
    const spotId = document.getElementById('availSpot').value;
    const startMs = parseLocalDateTime(startDateEl.value, startTimeEl.value);
    const endMs = parseLocalDateTime(endDateEl.value, endTimeEl.value);
    const note = document.getElementById('availNote').value.trim();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      errEl.textContent = dict.errInvalidTime;
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const created = await apiFetch('/api/availability', {
        method: 'POST',
        body: { spotId, ownerApt: state.apt, startMs, endMs, note },
      });
      state.selectedSpotId = spotId;
      closeModal();
      const autoCount = created.autoFulfilledBookings?.length || 0;
      if (autoCount > 0) {
        showToast(dict.toastAvailAutoFilled(getSpotLabel(spotId), autoCount));
      } else {
        showToast(dict.toastAvailSaved(getSpotLabel(spotId)));
      }
      await refreshAll();
    } catch (err) {
      errEl.textContent = mapErrorMessage(err);
      errEl.classList.remove('hidden');
    }
  });
}

function openReserveModal(spotId, availWindow = null) {
  const dict = t();
  const label = getSpotLabel(spotId);
  const win =
    availWindow ||
    state.spotStates[spotId]?.availability ||
    state.availabilityWindows.find((w) => w.spotId === spotId && (w.remainingSegments?.length || 1) > 0);

  const remaining = win?.remainingSegments?.length
    ? win.remainingSegments
    : win
      ? [{ startMs: win.startMs, endMs: win.endMs }]
      : [{ startMs: state.queryStartMs, endMs: state.queryEndMs }];
  const booked = win?.bookedSegments || [];

  // Default booking range: use current map filter if it fits cleanly inside a free segment;
  // otherwise default to the first free segment (capped to 4h if multi-day so partial booking is obvious).
  let initStartMs = state.queryStartMs;
  let initEndMs = state.queryEndMs;
  const queryFits = remaining.some((seg) => seg.startMs <= initStartMs && seg.endMs >= initEndMs);
  if (!queryFits && remaining.length > 0) {
    const firstSeg = remaining[0];
    initStartMs = firstSeg.startMs;
    initEndMs = Math.min(firstSeg.endMs, firstSeg.startMs + 4 * 60 * 60 * 1000);
  }

  const s = new Date(initStartMs);
  const e = new Date(initEndMs);

  const windowSummaryHtml = win
    ? `<p class="item-meta" style="font-size:13.5px;font-weight:700;color:#0f172a;">${dict.reserveWindowLabel(`${dict.aptPrefix} ${win.ownerApt}`, formatRange(win.startMs, win.endMs, state.lang))}</p>`
    : '';

  const freeChipsHtml = remaining.length > 0
    ? `
      <div class="segment-section" style="margin-top:0;">
        <div class="segment-label">${dict.remainingFreeLabel}</div>
        <div class="segment-list" id="reserveFreeChips">
          ${remaining
            .map(
              (seg, idx) =>
                `<button type="button" class="segment-chip segment-chip-free" data-seg-idx="${idx}">${formatRange(seg.startMs, seg.endMs, state.lang)}</button>`
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  const bookedChipsHtml = booked.length > 0
    ? `
      <div class="segment-section" style="margin-top:0;">
        <div class="segment-label">${dict.alreadyBookedLabel}</div>
        <div class="segment-list">
          ${booked
            .map(
              (b) =>
                `<span class="segment-chip segment-chip-booked">${formatRange(b.startMs, b.endMs, state.lang)} (${dict.aptPrefix} ${b.borrowerApt})</span>`
            )
            .join('')}
        </div>
      </div>
    `
    : '';

  openModal(`
    <div class="modal-head">
      <h2 class="modal-title">${dict.modalReserveTitle(label)}</h2>
      <button type="button" class="modal-close" data-modal-close aria-label="Close">×</button>
    </div>
    <form id="reserveForm" class="stack-md">
      ${windowSummaryHtml}
      ${freeChipsHtml}
      ${bookedChipsHtml}
      <div class="field-row-2 field-row-date-time">
        <div class="field">
          <label for="resStartDate">${dict.fieldDate}</label>
          <input type="date" id="resStartDate" value="${toDateInputValue(s)}" required />
        </div>
        <div class="field">
          <label for="resStartTime">${dict.fieldStart}</label>
          <select id="resStartTime" required></select>
        </div>
      </div>
      <div class="field-row-2 field-row-date-time">
        <div class="field">
          <label for="resEndDate">${dict.fieldEndDate}</label>
          <input type="date" id="resEndDate" value="${toDateInputValue(e)}" required />
        </div>
        <div class="field">
          <label for="resEndTime">${dict.fieldEnd}</label>
          <select id="resEndTime" required></select>
        </div>
      </div>
      <p class="field-hint" style="margin-top:-6px;">${dict.reservePartialHint}</p>
      <div class="field">
        <label for="reserveNote">${dict.fieldNote}</label>
        <input type="text" id="reserveNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
      </div>
      <p class="form-error hidden" id="reserveFormErr"></p>
      <button type="submit" class="btn btn-primary btn-full">${dict.confirmReserve}</button>
    </form>
  `);

  const resStartDateEl = document.getElementById('resStartDate');
  const resEndDateEl = document.getElementById('resEndDate');
  const resStartTimeEl = document.getElementById('resStartTime');
  const resEndTimeEl = document.getElementById('resEndTime');
  populateTimeSelect(resStartTimeEl, toTimeInputValue(s));
  populateTimeSelect(resEndTimeEl, toTimeInputValue(e));

  // Quick-pick chip fills the whole selected free slice into the inputs
  document.querySelectorAll('#reserveFreeChips [data-seg-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const seg = remaining[Number(btn.dataset.segIdx)];
      if (!seg) return;
      const segS = new Date(seg.startMs);
      const segE = new Date(seg.endMs);
      resStartDateEl.value = toDateInputValue(segS);
      resEndDateEl.value = toDateInputValue(segE);
      resStartTimeEl.value = toTimeInputValue(segS);
      resEndTimeEl.value = toTimeInputValue(segE);
    });
  });

  resStartDateEl.addEventListener('change', () => {
    if (resEndDateEl.value < resStartDateEl.value) {
      resEndDateEl.value = resStartDateEl.value;
    }
  });
  resStartTimeEl.addEventListener('change', () => {
    if (resStartDateEl.value === resEndDateEl.value && TIME_SLOTS.indexOf(resStartTimeEl.value) >= TIME_SLOTS.indexOf(resEndTimeEl.value)) {
      resEndTimeEl.value = nextSlotAfter(resStartTimeEl.value, 2);
    }
  });

  document.getElementById('reserveForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('reserveFormErr');
    errEl.classList.add('hidden');
    const startMs = parseLocalDateTime(resStartDateEl.value, resStartTimeEl.value);
    const endMs = parseLocalDateTime(resEndDateEl.value, resEndTimeEl.value);
    const note = document.getElementById('reserveNote').value.trim();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      errEl.textContent = dict.errInvalidTime;
      errEl.classList.remove('hidden');
      return;
    }

    const fitsFree = remaining.some((seg) => seg.startMs <= startMs && seg.endMs >= endMs);
    if (!fitsFree) {
      errEl.textContent = dict.errOutsideWindow;
      errEl.classList.remove('hidden');
      return;
    }

    try {
      await apiFetch('/api/bookings/instant', {
        method: 'POST',
        body: {
          spotId,
          borrowerApt: state.apt,
          startMs,
          endMs,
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
    if (evt.key === 'Escape') {
      if (state.fsMapOpen) closeFullscreenMap();
      else closeModal();
    }
  });

  // Map zoom, center-island focus, and fullscreen controls
  const setMainZoom = (nextZoom, centerIsland = false) => {
    state.mapZoom = Math.max(1, Math.min(2.5, Math.round(nextZoom * 100) / 100));
    renderMapAndStats();
    if (centerIsland) {
      centerViewportOnIsland(document.getElementById('mapContainer'));
    }
  };
  document.getElementById('mapZoomInBtn').addEventListener('click', () => setMainZoom(state.mapZoom + 0.35));
  document.getElementById('mapZoomOutBtn').addEventListener('click', () => setMainZoom(state.mapZoom - 0.35));
  document.getElementById('mapZoomResetBtn').addEventListener('click', () => setMainZoom(1));
  document.getElementById('mapFocusIslandBtn').addEventListener('click', () => setMainZoom(1.85, true));
  document.getElementById('mapExpandBtn').addEventListener('click', openFullscreenMap);

  const setFsZoom = (nextZoom, centerIsland = false) => {
    state.fsMapZoom = Math.max(1, Math.min(2.8, Math.round(nextZoom * 100) / 100));
    renderFullscreenMap();
    if (centerIsland) {
      centerViewportOnIsland(document.getElementById('fsMapContainer'));
    }
  };
  document.getElementById('fsZoomInBtn').addEventListener('click', () => setFsZoom(state.fsMapZoom + 0.35));
  document.getElementById('fsZoomOutBtn').addEventListener('click', () => setFsZoom(state.fsMapZoom - 0.35));
  document.getElementById('fsZoomResetBtn').addEventListener('click', () => setFsZoom(1));
  document.getElementById('fsFocusIslandBtn').addEventListener('click', () => setFsZoom(2.1, true));
  document.getElementById('fsCloseBtn').addEventListener('click', closeFullscreenMap);

  // Quick date presets
  document.querySelectorAll('#quickChips .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      initQueryWindowPreset(btn.dataset.preset);
      refreshAll();
    });
  });

  // Manual date/time filter inputs with automatic end-time bump when start >= end
  const filterDateEl = document.getElementById('filterDate');
  const filterStartEl = document.getElementById('filterStart');
  const filterEndEl = document.getElementById('filterEnd');

  const onFilterChange = (sourceId) => {
    if (sourceId === 'filterStart' && TIME_SLOTS.indexOf(filterStartEl.value) >= TIME_SLOTS.indexOf(filterEndEl.value)) {
      filterEndEl.value = nextSlotAfter(filterStartEl.value, 2);
    }
    const startMs = parseLocalDateTime(filterDateEl.value, filterStartEl.value);
    const endMs = parseLocalDateTime(filterDateEl.value, filterEndEl.value);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      state.queryStartMs = startMs;
      state.queryEndMs = endMs;
      state.activePreset = '';
      syncPresetChipStyles();
      refreshAll();
    }
  };
  filterDateEl.addEventListener('change', () => onFilterChange('filterDate'));
  filterStartEl.addEventListener('change', () => onFilterChange('filterStart'));
  filterEndEl.addEventListener('change', () => onFilterChange('filterEnd'));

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
