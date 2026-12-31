import { DICT, formatRange, isToday, getDayKey, formatDayHeading } from './i18n.js';
import { renderYardMap } from './map.js';
import { createDataClient } from './dataClient.js';

const STORAGE = {
  apt: 'rpm_apt',
  lang: 'rpm_lang',
  defaultSpot: 'rpm_default_spot',
};

let dataClient = null;
let filterDateCtrl = null;

const state = {
  lang: localStorage.getItem(STORAGE.lang) === 'en' ? 'en' : 'fi',
  authenticated: false,
  apt: localStorage.getItem(STORAGE.apt) || '',
  defaultSpot: localStorage.getItem(STORAGE.defaultSpot) || '',
  publicUrl: '',

  layout: null,
  apartmentSettings: {},
  spotStates: {},
  openRequests: [],
  confirmedBookings: [],
  availabilityWindows: [],

  gateStep: 'pin', // 'pin' | 'apt'
  pinVisible: false,
  pinError: null,

  activeTab: 'book',      // 'book' | 'requests' | 'bookings' | 'space'
  mobileBookView: 'list', // 'list' | 'map'
  allSpotsExpanded: false,
  scheduleFilter: 'all',  // 'all' | 'bookings' | 'windows'

  selectedSpotId: null,
  queryStartMs: 0,
  queryEndMs: 0,
  activePreset: 'today',
  mapZoom: 1,
  fsMapOpen: false,
  fsMapZoom: 1.5,

  deepLinkRequestId: parseDeepLinkRequestId(),
  deepLinkData: null,

  realtimeUnsub: null,
  isOffline: false,

  lastModalTrigger: null,
  lastSheetTrigger: null,
  lastFsTrigger: null,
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

const ICONS = {
  check: '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
  car: '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17h14v-5l-2-5H7l-2 5v5z"></path><circle cx="7.5" cy="17.5" r="1.5"></circle><circle cx="16.5" cy="17.5" r="1.5"></circle></svg>',
  lock: '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>',
  clock: '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>',
  arrowOut: '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>',
  star: '<svg class="inline-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5z"></path></svg>',
  alert: '<svg class="inline-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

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
  const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9_-]+)\/?$/);
  return match ? match[1] : null;
}

function t() {
  return DICT[state.lang] || DICT.fi;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, isError = false) {
  const dict = t();
  const region = document.getElementById('toastRegion');
  const node = document.createElement('div');
  node.className = `toast${isError ? ' toast-error' : ''}`;
  node.setAttribute('role', isError ? 'alert' : 'status');

  const content = document.createElement('div');
  content.className = 'toast-content';
  content.innerHTML = `${isError ? ICONS.alert : ICONS.check}<span>${escapeHtml(msg)}</span>`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-dismiss';
  closeBtn.setAttribute('aria-label', dict.closeAria);
  closeBtn.textContent = '×';

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    node.remove();
  };
  closeBtn.addEventListener('click', dismiss);

  node.appendChild(content);
  node.appendChild(closeBtn);
  region.appendChild(node);
  setTimeout(dismiss, 5500);
}

function mapErrorMessage(err) {
  const dict = t();
  if (!err || !err.code) return dict.errGeneric;
  switch (err.code) {
    case 'INVALID_PIN':
    case 'INVALID_PASSWORD': return dict.errInvalidPassword;
    case 'PASSWORD_TOO_SHORT': return dict.errPasswordTooShort;
    case 'AUTH_NOT_CONFIGURED': return dict.errAuthNotConfigured;
    case 'NETWORK_ERROR': return dict.errNetworkError;
    case 'RATE_LIMITED': return dict.errRateLimited;
    case 'REQUEST_ALREADY_FILLED': return dict.errAlreadyFilled;
    case 'SPOT_ALREADY_BOOKED': return dict.errSpotBooked;
    case 'WINDOW_OVERLAP': return dict.errWindowOverlap;
    case 'SELF_BOOKING': return dict.errSelfBooking;
    case 'SELF_OFFER': return dict.errSelfOffer;
    case 'NOT_SPOT_OWNER': return dict.errNotSpotOwner;
    case 'INVALID_INTERVAL': return dict.errInvalidTime;
    default: return err.message || dict.errGeneric;
  }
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

function getMyOwnedSpots(aptId = state.apt, spots = state.layout?.spots || []) {
  const ownedIds = new Set();
  for (const s of spots) {
    if (s.defaultApt === aptId) {
      ownedIds.add(s.id);
    }
  }
  const configured = state.apartmentSettings[aptId] || (aptId === state.apt ? state.defaultSpot : '');
  if (configured) {
    const spot = spots.find((s) => s.id === configured);
    if (spot && (!spot.defaultApt || spot.defaultApt === aptId)) {
      ownedIds.add(configured);
    }
  }
  return spots.filter((s) => ownedIds.has(s.id));
}

function isMySpot(spotId, aptId = state.apt) {
  return getMyOwnedSpots(aptId).some((s) => s.id === spotId);
}

function getSelectableDefaultSpots(aptId, spots = state.layout?.spots || []) {
  return spots.filter((s) => s.defaultApt === aptId || (s.zone === 'island' && !s.defaultApt));
}

function toDateInputValue(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addDaysToDateStr(dateStr, days = 1) {
  if (!dateStr) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return dateStr;
  return toDateInputValue(new Date(y, m - 1, d + days));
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

function getPresetRange(preset, multiDayWeekend = false) {
  const now = new Date();
  let start;
  let end;

  if (preset === 'tomorrow') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 14, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 18, 0, 0, 0);
  } else if (preset === 'weekend') {
    const day = now.getDay(); // 0=Sun..6=Sat
    const daysToSat = (6 - day + 7) % 7 || 7;
    if (multiDayWeekend) {
      const daysToFri = Math.max(0, daysToSat - 1);
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToFri, 16, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSat + 1, 18, 0, 0, 0);
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSat, 12, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysToSat, 18, 0, 0, 0);
    }
  } else {
    const nextHour = Math.min(20, now.getHours() + 1);
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), nextHour, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.min(23, nextHour + 4), 0, 0, 0);
  }

  return { start, end };
}

function initQueryWindowPreset(preset) {
  state.activePreset = preset;
  const { start, end } = getPresetRange(preset, preset === 'weekend');

  state.queryStartMs = start.getTime();
  state.queryEndMs = end.getTime();

  const startDateStr = toDateInputValue(start);
  const endDateStr = toDateInputValue(end);
  const isMulti = startDateStr !== endDateStr;

  document.getElementById('filterDate').value = startDateStr;
  document.getElementById('filterEndDate').value = endDateStr;
  document.getElementById('filterOvernight').checked = isMulti;
  populateTimeSelect(document.getElementById('filterStart'), toTimeInputValue(start));
  populateTimeSelect(document.getElementById('filterEnd'), toTimeInputValue(end));
  if (filterDateCtrl) {
    filterDateCtrl.sync();
  } else {
    document.getElementById('filterEndDateWrap').classList.toggle('hidden', !isMulti);
  }
  syncPresetChipStyles();
}

function syncPresetChipStyles() {
  document.querySelectorAll('#quickChips .chip').forEach((btn) => {
    const active = btn.dataset.preset === state.activePreset;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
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

  const frontGroup = document.createElement('optgroup');
  frontGroup.label = dict.zoneFrontHeading;
  const islandGroup = document.createElement('optgroup');
  islandGroup.label = dict.zoneIslandHeading;

  for (const s of spots) {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = dict.spotLabel(s.label);
    if (s.id === selectedId) opt.selected = true;
    if (s.zone === 'island') islandGroup.appendChild(opt);
    else frontGroup.appendChild(opt);
  }

  if (frontGroup.children.length > 0) selectEl.appendChild(frontGroup);
  if (islandGroup.children.length > 0) selectEl.appendChild(islandGroup);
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

function isDesktopLayout() {
  return window.innerWidth >= 980;
}

function setLanguage(lang) {
  state.lang = lang === 'en' ? 'en' : 'fi';
  localStorage.setItem(STORAGE.lang, state.lang);
  document.documentElement.lang = state.lang;
  renderStaticLabels();
  if (state.authenticated && state.apt && state.layout) {
    renderAll();
  }
}

function renderGateLabels() {
  const dict = t();
  const isAptStep = state.gateStep === 'apt';
  document.getElementById('gateStepPill').textContent = isAptStep ? dict.gateStep2Badge : dict.gateStep1Badge;
  document.getElementById('gateHeading').textContent = isAptStep ? dict.gateAptHeading : dict.gateHeading;
  document.getElementById('gateSub').textContent = isAptStep ? dict.gateAptSub : dict.gateSub;

  document.getElementById('pinLabel').textContent = dict.pinLabel;
  document.getElementById('pinInput').placeholder = dict.pinPlaceholder;
  document.getElementById('pinHint').textContent = dict.pinHint;
  const errEl = document.getElementById('pinError');
  if (state.pinError && !errEl.classList.contains('hidden')) {
    errEl.textContent = mapErrorMessage(state.pinError);
  }
  const toggleBtn = document.getElementById('pinToggleBtn');
  toggleBtn.textContent = state.pinVisible ? dict.pinHide : dict.pinShow;
  toggleBtn.setAttribute('aria-label', state.pinVisible ? dict.pinHideAria : dict.pinShowAria);
  toggleBtn.setAttribute('aria-pressed', state.pinVisible ? 'true' : 'false');

  document.getElementById('pinSubmitBtn').textContent = dict.pinContinue;
  document.getElementById('gateAptLabel').textContent = dict.gateAptLabel;
  document.getElementById('gateSpotLabel').textContent = dict.gateSpotLabel;
  document.getElementById('gateSpotHint').textContent = dict.gateSpotHint;
  document.getElementById('aptConfirmBtn').textContent = dict.aptConfirm;
  document.getElementById('gatePrivacyNote').textContent = dict.gatePrivacyNote;
}

function renderStaticLabels() {
  const dict = t();
  document.title = dict.brandFull;
  document.getElementById('brandTitleFull').textContent = dict.brandFull;
  document.getElementById('brandTitleShort').textContent = dict.brandShort;

  const fiBtn = document.getElementById('langBtnFi');
  const enBtn = document.getElementById('langBtnEn');
  fiBtn.classList.toggle('active', state.lang === 'fi');
  enBtn.classList.toggle('active', state.lang === 'en');
  fiBtn.setAttribute('aria-pressed', state.lang === 'fi' ? 'true' : 'false');
  enBtn.setAttribute('aria-pressed', state.lang === 'en' ? 'true' : 'false');

  // Localized ARIA labels on shell
  document.getElementById('langSwitchGroup').setAttribute('aria-label', dict.langSwitchAria);
  document.getElementById('desktopTabBar').setAttribute('aria-label', dict.mainNavAria);
  document.getElementById('mobileTabBar').setAttribute('aria-label', dict.mainNavAria);
  document.getElementById('aptSettingsBtn').setAttribute('aria-label', dict.aptSettingsAria);
  document.getElementById('offlineBannerText').textContent = dict.offlineBanner;

  // 4-tab labels (desktop + mobile)
  document.querySelectorAll('[data-i18n-tab="book"]').forEach((el) => { el.textContent = dict.tabBook; });
  document.querySelectorAll('[data-i18n-tab="requests"]').forEach((el) => { el.textContent = dict.tabRequests; });
  document.querySelectorAll('[data-i18n-tab="bookings"]').forEach((el) => { el.textContent = dict.tabBookings; });
  document.querySelectorAll('[data-i18n-tab="space"]').forEach((el) => { el.textContent = dict.tabSpace; });

  renderGateLabels();

  // Tab 1: Book & Map
  document.getElementById('bookHeading').textContent = dict.bookHeading;
  document.getElementById('chipToday').textContent = dict.chipToday;
  document.getElementById('chipTomorrow').textContent = dict.chipTomorrow;
  document.getElementById('chipWeekend').textContent = dict.chipWeekend;
  const isFilterMulti = document.getElementById('filterOvernight').checked;
  document.getElementById('filterDateLabel').textContent = isFilterMulti ? dict.fieldStartDate : dict.filterDate;
  document.getElementById('filterStartLabel').textContent = dict.filterStart;
  document.getElementById('filterEndLabel').textContent = dict.filterEnd;
  document.getElementById('filterOvernightLabel').textContent = dict.bookOvernightToggle;
  document.getElementById('filterEndDateLabel').textContent = dict.fieldEndDate;
  document.getElementById('bookViewSwitcher').setAttribute('aria-label', dict.viewSwitcherAria);
  document.getElementById('viewListLabel').textContent = dict.viewList;
  document.getElementById('viewMapLabel').textContent = dict.viewMap;

  // Map toolbar & key
  document.getElementById('mapSectionTitle').textContent = dict.mapTitle;
  document.getElementById('mapContainer').setAttribute('aria-label', dict.mapRegionAria);
  document.getElementById('mapZoomGroup').setAttribute('aria-label', dict.mapZoomGroupAria);
  document.getElementById('mapZoomOutBtn').setAttribute('aria-label', dict.zoomOutAria);
  document.getElementById('mapZoomInBtn').setAttribute('aria-label', dict.zoomInAria);
  document.getElementById('mapZoomResetBtn').setAttribute('aria-label', dict.zoomResetAria);
  document.getElementById('mapFocusIslandBtn').textContent = dict.mapFocusIsland;
  document.getElementById('mapExpandBtn').textContent = dict.mapExpand;
  document.getElementById('mapKeyFree').textContent = dict.mapKeyFree;
  document.getElementById('mapKeyTaken').textContent = dict.mapKeyTaken;
  document.getElementById('mapKeyClosed').textContent = dict.mapKeyClosed;
  document.getElementById('mapKeyMine').textContent = dict.mapKeyMine;

  // Fullscreen map labels
  document.getElementById('fullscreenMapOverlay').setAttribute('aria-label', dict.mapFsAria);
  document.getElementById('fsZoomGroup').setAttribute('aria-label', dict.mapZoomGroupAria);
  document.getElementById('fsZoomOutBtn').setAttribute('aria-label', dict.zoomOutAria);
  document.getElementById('fsZoomInBtn').setAttribute('aria-label', dict.zoomInAria);
  document.getElementById('fsZoomResetBtn').setAttribute('aria-label', dict.zoomResetAria);
  document.getElementById('fsFocusIslandBtn').textContent = dict.mapFocusIslandShort;
  document.getElementById('fsCloseBtn').textContent = dict.mapCloseFs;

  // Tab 2: Requests
  document.getElementById('requestsTitle').textContent = dict.requestsTitle;
  document.getElementById('requestsSubtitle').textContent = dict.requestsSubtitle;
  document.getElementById('requestsNewBtn').textContent = dict.newRequestBtn;

  // Tab 3: Bookings
  document.getElementById('bookingsTitle').textContent = dict.bookingsTitle;
  document.getElementById('bookingsSubtitle').textContent = dict.bookingsSubtitle;
  document.getElementById('communityScheduleHeading').textContent = dict.communityScheduleHeading;
  document.getElementById('scheduleFilterChips').setAttribute('aria-label', dict.scheduleFilterAria);

  if (state.apt) {
    document.getElementById('aptPillLabel').textContent = `${dict.aptPrefix} ${state.apt}`;
  }
}

function setActiveTab(tab) {
  if (!['book', 'requests', 'bookings', 'space'].includes(tab)) return;
  state.activeTab = tab;
  syncTabUI();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function syncTabUI() {
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    const isActive = btn.dataset.tab === state.activeTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  document.getElementById('tabPanelBook').classList.toggle('hidden', state.activeTab !== 'book');
  document.getElementById('tabPanelRequests').classList.toggle('hidden', state.activeTab !== 'requests');
  document.getElementById('tabPanelBookings').classList.toggle('hidden', state.activeTab !== 'bookings');
  document.getElementById('tabPanelSpace').classList.toggle('hidden', state.activeTab !== 'space');
}

function setMobileBookView(view) {
  state.mobileBookView = view === 'map' ? 'map' : 'list';
  const layoutEl = document.querySelector('.book-layout');
  if (layoutEl) layoutEl.dataset.mobileView = state.mobileBookView;

  const listBtn = document.getElementById('viewListBtn');
  const mapBtn = document.getElementById('viewMapBtn');
  listBtn.classList.toggle('active', state.mobileBookView === 'list');
  mapBtn.classList.toggle('active', state.mobileBookView === 'map');
  listBtn.setAttribute('aria-pressed', state.mobileBookView === 'list' ? 'true' : 'false');
  mapBtn.setAttribute('aria-pressed', state.mobileBookView === 'map' ? 'true' : 'false');
}

function showGate(step = 'pin') {
  state.gateStep = step === 'apt' ? 'apt' : 'pin';
  document.getElementById('appView').classList.add('hidden');
  document.getElementById('desktopTabBar').classList.add('hidden');
  document.getElementById('mobileTabBar').classList.add('hidden');
  document.getElementById('aptSettingsBtn').classList.add('hidden');
  document.getElementById('offlineBanner').classList.add('hidden');
  document.getElementById('gateView').classList.remove('hidden');

  const pinForm = document.getElementById('pinForm');
  const aptForm = document.getElementById('aptSelectForm');
  renderGateLabels();

  if (state.gateStep === 'apt') {
    pinForm.classList.add('hidden');
    aptForm.classList.remove('hidden');
  } else {
    aptForm.classList.add('hidden');
    pinForm.classList.remove('hidden');
  }
}

async function clearSession(reloadGate = true) {
  localStorage.removeItem(STORAGE.apt);
  localStorage.removeItem(STORAGE.defaultSpot);
  state.authenticated = false;
  state.apt = '';
  state.defaultSpot = '';
  state.selectedSpotId = null;
  disconnectRealtime();
  if (dataClient) {
    try {
      await dataClient.signOut();
    } catch {
      // ignore sign-out error
    }
  }
  const pinInput = document.getElementById('pinInput');
  if (pinInput) pinInput.value = '';
  if (reloadGate) showGate('pin');
}

function setOfflineState(offline) {
  state.isOffline = offline;
  const banner = document.getElementById('offlineBanner');
  banner.classList.toggle('hidden', !offline || !state.authenticated);
}

function disconnectRealtime() {
  if (state.realtimeUnsub) {
    try {
      state.realtimeUnsub();
    } catch {
      // ignore
    }
    state.realtimeUnsub = null;
  }
  setOfflineState(false);
}

function connectRealtime() {
  disconnectRealtime();
  if (!state.authenticated || !dataClient) return;
  state.realtimeUnsub = dataClient.subscribeRealtime({
    onChange: () => {
      refreshAll();
    },
    onConnectionChange: (offline) => {
      setOfflineState(offline);
    },
  });
}

async function refreshAll() {
  if (!state.authenticated || !dataClient) return;
  const data = await dataClient.getBootstrap(state.queryStartMs, state.queryEndMs);
  state.layout = data.layout;
  state.apartmentSettings = data.apartmentSettings || {};
  state.spotStates = data.spotStates || {};
  state.openRequests = data.openRequests || [];
  state.confirmedBookings = data.confirmedBookings || [];
  state.availabilityWindows = data.availabilityWindows || [];
  state.publicUrl = data.publicUrl || '';

  if (state.selectedSpotId === null && isDesktopLayout()) {
    state.selectedSpotId = getMyDefaultSpot();
  }

  if (state.deepLinkRequestId) {
    try {
      state.deepLinkData = await dataClient.getRequestById(state.deepLinkRequestId);
    } catch {
      state.deepLinkData = null;
    }
  } else {
    state.deepLinkData = null;
  }

  renderAll();
}

function getVisibleWindows() {
  return state.availabilityWindows.filter((w) => {
    const segs = Array.isArray(w.remainingSegments) ? w.remainingSegments : [{ startMs: w.startMs, endMs: w.endMs }];
    return segs.some((seg) => seg.endMs > seg.startMs);
  });
}

function getWindowSortStart(w) {
  const segs =
    Array.isArray(w.remainingSegments) && w.remainingSegments.length
      ? w.remainingSegments
      : [{ startMs: w.startMs, endMs: w.endMs }];
  return segs[0].startMs;
}

function renderAll() {
  const dict = t();
  document.getElementById('gateView').classList.add('hidden');
  document.getElementById('appView').classList.remove('hidden');
  document.getElementById('desktopTabBar').classList.remove('hidden');
  document.getElementById('mobileTabBar').classList.remove('hidden');
  document.getElementById('aptSettingsBtn').classList.remove('hidden');
  document.getElementById('aptPillLabel').textContent = `${dict.aptPrefix} ${state.apt}`;

  syncTabUI();
  setMobileBookView(state.mobileBookView);
  renderDeepLinkSpotlight();
  renderTabBadges();
  renderBookTab();
  renderRequestsTab();
  renderBookingsTab();
  renderMySpaceTab();
}

function renderTabBadges() {
  const openRequestsCount = state.openRequests.length;
  const myBookingsCount = state.confirmedBookings.filter(
    (b) => b.borrowerApt === state.apt || b.lenderApt === state.apt
  ).length;

  document.querySelectorAll('[data-badge="requests"]').forEach((el) => {
    el.textContent = String(openRequestsCount);
    el.classList.toggle('hidden', openRequestsCount === 0);
  });

  document.querySelectorAll('[data-badge="bookings"]').forEach((el) => {
    el.textContent = String(myBookingsCount);
    el.classList.toggle('hidden', myBookingsCount === 0);
  });
}

/* ===========================
   TAB 1: Varaa / Book + Map
   =========================== */
function renderBookTab() {
  const dict = t();
  const spots = state.layout?.spots || [];
  const freeSpots = spots.filter((s) => state.spotStates[s.id]?.state === 'free');
  const otherFreeSpots = freeSpots.filter((s) => state.spotStates[s.id]?.availability?.ownerApt !== state.apt);

  // 1. Single plain availability strip
  const strip = document.getElementById('availabilityStrip');
  if (freeSpots.length > 0) {
    strip.className = 'availability-strip availability-strip-free';
    strip.innerHTML = `${ICONS.check}<span>${dict.statusFreeCount(freeSpots.length)}</span>`;
  } else {
    strip.className = 'availability-strip availability-strip-none-wrap';
    strip.innerHTML = `
      <button type="button" class="availability-strip-btn" id="availabilityAskBtn">
        ${ICONS.clock}
        <span class="availability-strip-btn-text">${dict.statusNoFree}</span>
        <span class="availability-strip-arrow" aria-hidden="true">→</span>
      </button>
    `;
    document.getElementById('availabilityAskBtn').addEventListener('click', openRequestModal);
  }

  // 2. Free spots list
  const freeWrap = document.getElementById('bookFreeWrap');
  const freeList = document.getElementById('bookFreeList');
  if (freeSpots.length > 0) {
    freeWrap.classList.remove('hidden');
    document.getElementById('bookFreeHeading').textContent = dict.availableSpotsHeading(freeSpots.length);
    freeList.innerHTML = '';
    for (const spot of freeSpots) {
      freeList.appendChild(buildBookFreeSpotCard(spot, state.spotStates[spot.id].availability));
    }
  } else {
    freeWrap.classList.add('hidden');
    freeList.innerHTML = '';
  }

  // 3. Ask Neighbors CTA + Guardrail #3 ("other times available" hint)
  const askSection = document.getElementById('bookAskSection');
  const otherTimesCount = getVisibleWindows().filter((w) => w.ownerApt !== state.apt).length;

  if (freeSpots.length === 0) {
    askSection.innerHTML = `
      <div class="card ask-card">
        <h2 class="ask-card-title">${dict.askNeighborsTitle}</h2>
        <p class="ask-card-desc">${dict.askNeighborsDesc}</p>
        ${
          otherTimesCount > 0
            ? `<button type="button" class="other-times-btn" id="viewOtherTimesBtn">
                 <span>${dict.otherTimesBanner(otherTimesCount)}</span>
               </button>`
            : ''
        }
        <button type="button" class="btn btn-primary btn-lg btn-full" id="bookAskNeighborsBtn">${dict.askNeighborsBtn}</button>
      </div>
    `;
    document.getElementById('bookAskNeighborsBtn').addEventListener('click', () => openRequestModal());
    document.getElementById('viewOtherTimesBtn')?.addEventListener('click', () => {
      state.scheduleFilter = 'windows';
      renderBookingsTab();
      setActiveTab('bookings');
    });
  } else {
    askSection.innerHTML = `
      <div class="stack-sm">
        ${
          otherFreeSpots.length === 0 && otherTimesCount > 0
            ? `<button type="button" class="other-times-btn" id="viewOtherTimesBtn">
                 <span>${dict.otherTimesBanner(otherTimesCount)}</span>
               </button>`
            : ''
        }
        <button type="button" class="btn btn-secondary btn-full" id="bookAskOtherBtn">${dict.askNeighborsOtherBtn}</button>
      </div>
    `;
    document.getElementById('bookAskOtherBtn').addEventListener('click', () => openRequestModal());
    document.getElementById('viewOtherTimesBtn')?.addEventListener('click', () => {
      state.scheduleFilter = 'windows';
      renderBookingsTab();
      setActiveTab('bookings');
    });
  }

  // 4. Collapsible All 29 Spots accordion
  const toggleBtn = document.getElementById('allSpotsToggleBtn');
  const toggleLabel = document.getElementById('allSpotsToggleLabel');
  const listWrap = document.getElementById('allSpotsListWrap');
  toggleBtn.setAttribute('aria-expanded', state.allSpotsExpanded ? 'true' : 'false');
  toggleLabel.textContent = state.allSpotsExpanded ? dict.allSpotsHide : dict.allSpotsToggle(spots.length);
  listWrap.classList.toggle('hidden', !state.allSpotsExpanded);
  if (state.allSpotsExpanded) {
    renderAllSpotsAccordion(listWrap);
  }

  // 5. Interactive Map & Desktop Spot Detail
  renderMap();
  renderDesktopSpotDetail();
}

function buildBookFreeSpotCard(spot, av) {
  const dict = t();
  const card = document.createElement('article');
  const isOwn = av.ownerApt === state.apt;
  card.className = `item-card ${isOwn ? 'item-card-mine' : 'item-card-free'}`;

  const zoneText = spot.zone === 'island' ? dict.spotZoneIsland : dict.spotZoneFront;
  const range = formatRange(av.startMs, av.endMs, state.lang);

  card.innerHTML = `
    <div class="item-card-top">
      <div class="badge-row">
        ${
          isOwn
            ? `<span class="badge badge-teal">${ICONS.star} ${dict.badgeYourOpenSpot}</span>`
            : `<span class="badge badge-free">${ICONS.check} ${dict.badgeReadyToBook}</span>`
        }
      </div>
      <span class="time-pill">${range}</span>
    </div>
    <h3 class="item-title">${dict.spotLabel(spot.label)}</h3>
    <p class="item-meta">${zoneText} · ${dict.aptPrefix} ${av.ownerApt}</p>
    ${av.note ? `<div class="item-note">${escapeHtml(av.note)}</div>` : ''}
    <div class="item-actions">
      ${
        isOwn
          ? `<button type="button" class="btn btn-danger-outline btn-full" data-act="closeWin">${dict.closeFreeTimeBtn}</button>`
          : `<button type="button" class="btn btn-primary btn-full" data-act="book">${dict.bookSpotBtn(spot.label)}</button>`
      }
    </div>
  `;

  card.querySelector('[data-act="book"]')?.addEventListener('click', () => {
    state.selectedSpotId = spot.id;
    openReserveModal(spot.id, av);
  });
  card.querySelector('[data-act="closeWin"]')?.addEventListener('click', () => confirmCloseAvailability(av));
  return card;
}

function renderAllSpotsAccordion(container) {
  const dict = t();
  const spots = state.layout?.spots || [];
  const islandSpots = spots.filter((s) => s.zone === 'island');
  const frontSpots = spots.filter((s) => s.zone !== 'island');

  const renderGroup = (title, groupSpots) => {
    const groupEl = document.createElement('div');
    const heading = document.createElement('h3');
    heading.className = 'spot-zone-group-title';
    heading.textContent = title;
    groupEl.appendChild(heading);

    const list = document.createElement('div');
    list.className = 'spot-mini-list';

    for (const spot of groupSpots) {
      const info = state.spotStates[spot.id] || { state: 'closed' };
      const own = isMySpot(spot.id);
      let badgeHtml = `<span class="badge badge-closed">${ICONS.lock} ${dict.badgeClosed}</span>`;
      if (info.state === 'free') {
        badgeHtml = `<span class="badge badge-free">${ICONS.check} ${dict.badgeFree}</span>`;
      } else if (info.state === 'taken') {
        badgeHtml = `<span class="badge badge-taken">${ICONS.car} ${dict.badgeTaken}</span>`;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spot-row-btn';
      btn.innerHTML = `
        <span class="spot-row-left">
          <span class="spot-row-name">${dict.spotLabel(spot.label)}</span>
          ${own ? `<span class="badge badge-teal">${ICONS.star} ${dict.badgeMine}</span>` : ''}
        </span>
        ${badgeHtml}
      `;
      btn.addEventListener('click', () => {
        state.selectedSpotId = spot.id;
        renderMap();
        renderDesktopSpotDetail();
        if (!isDesktopLayout()) {
          openSpotSheet(spot.id, btn);
        }
      });
      list.appendChild(btn);
    }

    groupEl.appendChild(list);
    return groupEl;
  };

  container.innerHTML = '';
  container.appendChild(renderGroup(dict.zoneIslandHeading, islandSpots));
  container.appendChild(renderGroup(dict.zoneFrontHeading, frontSpots));
}

function getMapRenderOptions(zoom, onSelectSpot) {
  const dict = t();
  return {
    layout: state.layout,
    spotStates: state.spotStates,
    selectedSpotId: state.selectedSpotId,
    currentApt: state.apt,
    ownedSpotIds: getMyOwnedSpots().map((s) => s.id),
    zoom,
    labels: {
      rock: dict.mapLandmarkRock,
      play1: dict.mapLandmarkPlay1,
      play2: dict.mapLandmarkPlay2,
      tech: dict.mapLandmarkTech,
      mapAria: dict.mapRegionAria,
      statusFree: dict.badgeFree,
      statusTaken: dict.badgeTaken,
      statusClosed: dict.badgeClosed,
      bayAria: dict.mapBayAria,
    },
    onSelectSpot,
  };
}

function renderMap() {
  if (!state.layout) return;
  document.getElementById('mapZoomResetBtn').textContent = `${Math.round(state.mapZoom * 100)}%`;

  const mainViewport = document.getElementById('mapContainer');
  const prevScrollX = mainViewport.scrollLeft;
  const prevScrollY = mainViewport.scrollTop;

  renderYardMap(
    mainViewport,
    getMapRenderOptions(state.mapZoom, (spotId) => {
      state.selectedSpotId = spotId;
      renderMap();
      renderDesktopSpotDetail();
      if (!isDesktopLayout()) {
        openSpotSheet(spotId);
      }
    })
  );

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
    viewport.scrollTo({
      left: Math.round(maxX * 0.54),
      top: Math.round(maxY * 0.54),
      behavior: 'smooth',
    });
  });
}

function renderFullscreenMap() {
  document.getElementById('fsZoomResetBtn').textContent = `${Math.round(state.fsMapZoom * 100)}%`;
  const fsViewport = document.getElementById('fsMapContainer');
  const prevX = fsViewport.scrollLeft;
  const prevY = fsViewport.scrollTop;

  renderYardMap(
    fsViewport,
    getMapRenderOptions(state.fsMapZoom, (spotId) => {
      state.selectedSpotId = spotId;
      renderMap();
      renderDesktopSpotDetail();
      renderSpotDetailInto(document.getElementById('fsSpotDetail'), { fromFullscreen: true, showClose: false });
    })
  );

  if (state.fsMapZoom > 1) {
    fsViewport.scrollLeft = prevX;
    fsViewport.scrollTop = prevY;
  }
  renderSpotDetailInto(document.getElementById('fsSpotDetail'), { fromFullscreen: true, showClose: false });
}

function openFullscreenMap() {
  state.lastFsTrigger = document.activeElement;
  state.fsMapOpen = true;
  state.fsMapZoom = window.innerWidth < 700 ? 1.65 : 1.35;
  document.getElementById('fullscreenMapOverlay').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderFullscreenMap();
  centerViewportOnIsland(document.getElementById('fsMapContainer'));
  document.getElementById('fsCloseBtn').focus();
}

function closeFullscreenMap() {
  state.fsMapOpen = false;
  document.getElementById('fullscreenMapOverlay').classList.add('hidden');
  document.body.style.overflow = '';
  if (state.lastFsTrigger && typeof state.lastFsTrigger.focus === 'function') {
    state.lastFsTrigger.focus();
  }
}

function renderDesktopSpotDetail() {
  renderSpotDetailInto(document.getElementById('desktopSpotDetail'), { fromFullscreen: false, showClose: false });
}

function openSpotSheet(spotId, triggerEl = null) {
  state.lastSheetTrigger = triggerEl || document.activeElement;
  state.selectedSpotId = spotId;
  const backdrop = document.getElementById('spotSheetBackdrop');
  const card = document.getElementById('spotSheetCard');
  renderSpotDetailInto(card, { fromFullscreen: false, showClose: true });
  backdrop.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  const closeBtn = card.querySelector('[data-sheet-close]');
  if (closeBtn) closeBtn.focus();
  else card.focus();
}

function closeSpotSheet() {
  const backdrop = document.getElementById('spotSheetBackdrop');
  if (backdrop.classList.contains('hidden')) return;
  backdrop.classList.add('hidden');
  document.getElementById('spotSheetCard').innerHTML = '';
  document.body.style.overflow = '';
  if (state.lastSheetTrigger && typeof state.lastSheetTrigger.focus === 'function') {
    state.lastSheetTrigger.focus();
  }
}

function renderSpotDetailInto(container, { fromFullscreen = false, showClose = false } = {}) {
  const dict = t();
  const spot = state.layout?.spots?.find((s) => s.id === state.selectedSpotId);
  if (!spot) {
    container.innerHTML = `<p class="item-meta">${dict.mapTapPrompt}</p>`;
    return;
  }

  const info = state.spotStates[spot.id] || { state: 'closed' };
  const zoneText = spot.zone === 'island' ? dict.spotZoneIsland : dict.spotZoneFront;
  const owned = isMySpot(spot.id);

  let badgeHtml = `<span class="badge badge-closed">${ICONS.lock} ${dict.badgeClosed}</span>`;
  let bodyHtml = `<p class="item-meta">${owned ? dict.spotClosedMineSub : dict.spotClosedSub}</p>`;
  let actionsHtml = '';

  if (info.state === 'free' && info.availability) {
    const av = info.availability;
    const range = formatRange(av.startMs, av.endMs, state.lang);
    badgeHtml = `<span class="badge badge-free">${ICONS.check} ${dict.badgeReadyToBook}</span>`;
    bodyHtml = `<p class="item-meta">${dict.spotFreeSub(`${dict.aptPrefix} ${av.ownerApt}`, range)}</p>`;
    if (av.note) {
      bodyHtml += `<div class="item-note">${escapeHtml(av.note)}</div>`;
    }
    if (av.ownerApt === state.apt) {
      actionsHtml = `
        <button type="button" class="btn btn-danger-outline btn-lg btn-full" data-spot-act="closeWin">${dict.closeFreeTimeBtn}</button>
      `;
    } else {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-lg btn-full" data-spot-act="reserve">${dict.bookSpotBtn(spot.label)}</button>
      `;
    }
  } else if (info.state === 'taken' && info.booking) {
    const b = info.booking;
    const range = formatRange(b.startMs, b.endMs, state.lang);
    badgeHtml = `<span class="badge badge-taken">${ICONS.car} ${dict.badgeTaken}</span>`;
    bodyHtml = `<p class="item-meta">${dict.spotTakenSub(`${dict.aptPrefix} ${b.lenderApt}`, `${dict.aptPrefix} ${b.borrowerApt}`, range)}</p>`;
    if (b.note) {
      bodyHtml += `<div class="item-note">${escapeHtml(b.note)}</div>`;
    }
    if (b.lenderApt === state.apt) {
      actionsHtml = `<button type="button" class="btn btn-danger-outline btn-lg btn-full" data-spot-act="reclaim">${dict.reclaimBtn}</button>`;
    } else if (b.borrowerApt === state.apt) {
      actionsHtml = `<button type="button" class="btn btn-secondary btn-lg btn-full" data-spot-act="cancelBook">${dict.cancelBookingBtn}</button>`;
    }
  } else {
    actionsHtml = owned
      ? `<button type="button" class="btn btn-primary btn-lg btn-full" data-spot-act="openAvail">${dict.openThisSpotBtn(spot.label)}</button>`
      : `<button type="button" class="btn btn-primary btn-lg btn-full" data-spot-act="requestWa">${dict.askNeighborsFromSpotBtn}</button>`;
  }

  container.innerHTML = showClose
    ? `
      <div class="stack-sm">
        <div class="spot-sheet-head">
          <div style="min-width:0;">
            <h2 class="item-title" id="spotSheetTitle">${dict.spotLabel(spot.label)}</h2>
            <p class="item-meta">${zoneText}${owned ? ` · ${dict.badgeMine}` : ''}</p>
          </div>
          <button type="button" class="modal-close" data-sheet-close aria-label="${dict.closeAria}">×</button>
        </div>
        <div class="badge-row">${badgeHtml}</div>
        ${bodyHtml}
        ${actionsHtml ? `<div class="item-actions">${actionsHtml}</div>` : ''}
      </div>
    `
    : `
      <div class="stack-sm">
        <div class="item-card-top">
          <div>
            <h2 class="item-title">${dict.spotLabel(spot.label)}</h2>
            <p class="item-meta">${zoneText}${owned ? ` · ${dict.badgeMine}` : ''}</p>
          </div>
          <div class="badge-row">${badgeHtml}</div>
        </div>
        ${bodyHtml}
        ${actionsHtml ? `<div class="item-actions">${actionsHtml}</div>` : ''}
      </div>
    `;

  container.querySelector('[data-sheet-close]')?.addEventListener('click', closeSpotSheet);
  container.querySelector('[data-spot-act="reserve"]')?.addEventListener('click', () => {
    if (showClose) closeSpotSheet();
    if (fromFullscreen) closeFullscreenMap();
    openReserveModal(spot.id, info.availability);
  });
  container.querySelector('[data-spot-act="openAvail"]')?.addEventListener('click', () => {
    if (showClose) closeSpotSheet();
    if (fromFullscreen) closeFullscreenMap();
    openAvailabilityModal(spot.id);
  });
  container.querySelector('[data-spot-act="requestWa"]')?.addEventListener('click', () => {
    if (showClose) closeSpotSheet();
    if (fromFullscreen) closeFullscreenMap();
    openRequestModal();
  });
  container.querySelector('[data-spot-act="closeWin"]')?.addEventListener('click', () => {
    if (showClose) closeSpotSheet();
    confirmCloseAvailability(info.availability);
  });
  container.querySelector('[data-spot-act="reclaim"]')?.addEventListener('click', () => {
    if (showClose) closeSpotSheet();
    if (fromFullscreen) closeFullscreenMap();
    confirmReclaimBooking(info.booking);
  });
  container.querySelector('[data-spot-act="cancelBook"]')?.addEventListener('click', () => {
    if (showClose) closeSpotSheet();
    confirmCancelBooking(info.booking);
  });
}

/* ===========================
   Deep-Link Spotlight (/r/:id)
   =========================== */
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
  const ownedSpots = getMyOwnedSpots();
  const defaultSpot = getMyDefaultSpot();
  let chosenSpotId = ownedSpots.some((s) => s.id === defaultSpot) ? defaultSpot : (ownedSpots[0]?.id || defaultSpot);

  wrap.classList.remove('hidden');

  if (req.status === 'filled' && booking) {
    wrap.innerHTML = `
      <div class="spotlight-card">
        <div class="spotlight-header">
          <span class="badge badge-free">${ICONS.check} ${dict.badgeFilled}</span>
        </div>
        <h2 class="item-title">${dict.spotlightFilledTitle}</h2>
        <p class="time-pill">${range}</p>
        <p class="item-meta">
          ${dict.spotlightFilledDesc(booking.spotLabel, `${dict.aptPrefix} ${booking.lenderApt}`, `${dict.aptPrefix} ${booking.borrowerApt}`)}
        </p>
        <button type="button" class="btn btn-secondary btn-full" id="dismissSpotlightBtn">${dict.spotlightBackBtn}</button>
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
        <span class="badge badge-amber">${ICONS.clock} ${dict.spotlightOpenTitle}</span>
      </div>
      <h2 class="item-title">${range}</h2>
      <p class="item-meta">${dict.requestedBy(req.requesterApt)}</p>
      ${req.note ? `<div class="item-note">${escapeHtml(req.note)}</div>` : ''}

      ${
        isMine
          ? `
            <p class="item-meta">${dict.ownRequestNote}</p>
            <div class="item-actions">
              <button type="button" class="btn btn-whatsapp" id="spotShareWaBtn">${dict.shareWaBtn}</button>
              <button type="button" class="btn btn-secondary" id="spotCopyMsgBtn">${dict.copyMsgBtn}</button>
              <button type="button" class="btn btn-danger-outline" id="spotCancelReqBtn">${dict.cancelRequestBtn}</button>
            </div>
          `
          : `
            ${
              ownedSpots.length > 1
                ? `
                  <div class="field">
                    <label for="spotlightSpotSelect">${dict.spotToOfferLabel}</label>
                    <select id="spotlightSpotSelect"></select>
                  </div>
                `
                : ''
            }
            <button type="button" class="btn btn-primary btn-lg btn-full" id="spotlightOfferBtn">${dict.offerMySpotBtn(getSpotLabel(chosenSpotId))}</button>
            <div class="tip-banner">
              <span aria-hidden="true">👍</span>
              <span>${dict.waTipBanner}</span>
            </div>
            <p class="field-hint">${dict.reclaimHint}</p>
          `
      }
      <button type="button" class="btn btn-secondary btn-full" id="dismissSpotlightBtn">${dict.spotlightBackBtn}</button>
    </div>
  `;

  document.getElementById('dismissSpotlightBtn').addEventListener('click', clearDeepLink);

  if (isMine) {
    document.getElementById('spotShareWaBtn').addEventListener('click', () => openWhatsApp(waMsg));
    document.getElementById('spotCopyMsgBtn').addEventListener('click', () => copyText(waMsg));
    document.getElementById('spotCancelReqBtn').addEventListener('click', () => confirmCancelRequest(req));
  } else {
    const sel = document.getElementById('spotlightSpotSelect');
    if (sel) {
      populateSpotSelect(sel, ownedSpots, chosenSpotId);
      sel.addEventListener('change', () => {
        chosenSpotId = sel.value;
        document.getElementById('spotlightOfferBtn').textContent = dict.offerMySpotBtn(getSpotLabel(chosenSpotId));
      });
    }
    document.getElementById('spotlightOfferBtn').addEventListener('click', () => confirmOfferSpot(req, chosenSpotId));
  }
}

function clearDeepLink() {
  state.deepLinkRequestId = null;
  state.deepLinkData = null;
  window.history.replaceState({}, '', '/');
  renderDeepLinkSpotlight();
}

/* ===========================
   TAB 2: Pyynnöt / Requests
   =========================== */
function renderRequestsTab() {
  const dict = t();
  const sorted = state.openRequests.slice().sort((a, b) => a.startMs - b.startMs);
  const neighborReqs = sorted.filter((r) => r.requesterApt !== state.apt);
  const myReqs = sorted.filter((r) => r.requesterApt === state.apt);

  document.getElementById('neighborRequestsHeading').textContent = dict.neighborRequestsHeading(neighborReqs.length);
  const neighborList = document.getElementById('neighborRequestsList');
  if (neighborReqs.length === 0) {
    neighborList.innerHTML = `<div class="empty-card"><span>${dict.emptyNeighborRequests}</span></div>`;
  } else {
    neighborList.innerHTML = '';
    for (const req of neighborReqs) {
      neighborList.appendChild(buildRequestCard(req));
    }
  }

  document.getElementById('myRequestsHeading').textContent = dict.myRequestsHeading(myReqs.length);
  const myList = document.getElementById('myOpenRequestsList');
  if (myReqs.length === 0) {
    myList.innerHTML = `<div class="empty-card"><span>${dict.emptyMyRequests}</span></div>`;
  } else {
    myList.innerHTML = '';
    for (const req of myReqs) {
      myList.appendChild(buildRequestCard(req));
    }
  }
}

function buildRequestCard(req) {
  const dict = t();
  const card = document.createElement('article');
  card.className = 'item-card item-card-request';
  const range = formatRange(req.startMs, req.endMs, state.lang);
  const isMine = req.requesterApt === state.apt;
  const link = `${getBaseShareUrl()}/r/${req.id}`;
  const waMsg = dict.waRequestMsg(range, link, req.note);

  const ownedSpots = getMyOwnedSpots();
  const defaultSpot = getMyDefaultSpot();
  let chosenSpotId = ownedSpots.some((s) => s.id === defaultSpot) ? defaultSpot : (ownedSpots[0]?.id || defaultSpot);
  const selectId = `offerSpotSel-${req.id}`;

  card.innerHTML = `
    <div class="item-card-top">
      <span class="badge badge-amber">${ICONS.clock} ${isMine ? dict.badgeWaiting : dict.badgeOpenRequest}</span>
      ${isToday(req.startMs) ? `<span class="badge badge-free">${dict.badgeToday}</span>` : ''}
    </div>
    <h3 class="item-title">${range}</h3>
    ${isMine ? '' : `<p class="item-meta">${dict.requestedBy(req.requesterApt)}</p>`}
    ${req.note ? `<div class="item-note">${escapeHtml(req.note)}</div>` : ''}
    ${
      !isMine && ownedSpots.length > 1
        ? `
          <div class="field">
            <label for="${selectId}">${dict.spotToOfferLabel}</label>
            <select id="${selectId}"></select>
          </div>
        `
        : ''
    }
    <div class="item-actions">
      ${
        isMine
          ? `
            <button type="button" class="btn btn-whatsapp" data-act="share">${dict.shareWaBtn}</button>
            <button type="button" class="btn btn-secondary" data-act="copy">${dict.copyMsgBtn}</button>
            <button type="button" class="btn btn-danger-outline" data-act="cancel">${dict.cancelRequestBtn}</button>
          `
          : `
            <button type="button" class="btn btn-primary btn-lg btn-full" data-act="offer">${dict.offerMySpotBtn(getSpotLabel(chosenSpotId))}</button>
          `
      }
    </div>
  `;

  if (isMine) {
    card.querySelector('[data-act="share"]')?.addEventListener('click', () => openWhatsApp(waMsg));
    card.querySelector('[data-act="copy"]')?.addEventListener('click', () => copyText(waMsg));
    card.querySelector('[data-act="cancel"]')?.addEventListener('click', () => confirmCancelRequest(req));
  } else {
    const sel = card.querySelector(`#${selectId}`);
    const offerBtn = card.querySelector('[data-act="offer"]');
    if (sel) {
      populateSpotSelect(sel, ownedSpots, chosenSpotId);
      sel.addEventListener('change', () => {
        chosenSpotId = sel.value;
        offerBtn.textContent = dict.offerMySpotBtn(getSpotLabel(chosenSpotId));
      });
    }
    offerBtn.addEventListener('click', () => confirmOfferSpot(req, chosenSpotId));
  }
  return card;
}

/* ===========================
   TAB 3: Varaukset / Bookings
   =========================== */
function renderBookingsTab() {
  const dict = t();

  // 1. User's own upcoming bookings & lent spots
  const myBookings = state.confirmedBookings
    .filter((b) => b.borrowerApt === state.apt || b.lenderApt === state.apt)
    .slice()
    .sort((a, b) => a.startMs - b.startMs);

  const myGroup = document.getElementById('myUpcomingBookingsGroup');
  myGroup.classList.toggle('hidden', myBookings.length === 0);
  document.getElementById('myUpcomingHeading').textContent = dict.myUpcomingHeading(myBookings.length);
  const myList = document.getElementById('myUpcomingBookingsList');
  myList.innerHTML = '';
  for (const b of myBookings) {
    myList.appendChild(buildBookingCard(b, { showRoleBadge: true }));
  }

  // 2. Community schedule (Bookings + Open Free Windows)
  const visibleWindows = getVisibleWindows();
  const bookingsCount = state.confirmedBookings.length;
  const windowsCount = visibleWindows.length;
  const allCount = bookingsCount + windowsCount;

  document.getElementById('schedFilterAll').textContent = dict.filterAll(allCount);
  document.getElementById('schedFilterBookings').textContent = dict.filterReserved(bookingsCount);
  document.getElementById('schedFilterWindows').textContent = dict.filterOpenSpots(windowsCount);

  document.querySelectorAll('#scheduleFilterChips .chip').forEach((btn) => {
    const active = btn.dataset.scheduleFilter === state.scheduleFilter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  const items = [];
  if (state.scheduleFilter === 'all' || state.scheduleFilter === 'bookings') {
    for (const b of state.confirmedBookings) {
      items.push({ kind: 'booking', sortStartMs: b.startMs, sortEndMs: b.endMs, data: b });
    }
  }
  if (state.scheduleFilter === 'all' || state.scheduleFilter === 'windows') {
    for (const w of visibleWindows) {
      items.push({ kind: 'window', sortStartMs: getWindowSortStart(w), sortEndMs: w.endMs, data: w });
    }
  }

  items.sort((a, b) => a.sortStartMs - b.sortStartMs || a.sortEndMs - b.sortEndMs);

  const container = document.getElementById('communityScheduleList');
  if (items.length === 0) {
    let emptyText = dict.emptyScheduleAll;
    if (state.scheduleFilter === 'bookings') emptyText = dict.emptyScheduleReserved;
    else if (state.scheduleFilter === 'windows') emptyText = dict.emptyScheduleOpen;

    container.innerHTML = `
      <div class="empty-card">
        <span>${emptyText}</span>
        <button type="button" class="btn btn-primary" id="emptySchedBookBtn">${dict.goBookBtn}</button>
      </div>
    `;
    document.getElementById('emptySchedBookBtn').addEventListener('click', () => setActiveTab('book'));
    return;
  }

  container.innerHTML = '';
  const groups = new Map();
  for (const item of items) {
    const dayKey = getDayKey(item.sortStartMs);
    if (!groups.has(dayKey)) {
      groups.set(dayKey, { dayMs: item.sortStartMs, items: [] });
    }
    groups.get(dayKey).items.push(item);
  }

  for (const group of groups.values()) {
    const section = document.createElement('div');
    section.className = 'timeline-day-group';

    const header = document.createElement('div');
    header.className = 'timeline-day-header';
    header.textContent = formatDayHeading(group.dayMs, state.lang);
    section.appendChild(header);

    const list = document.createElement('div');
    list.className = 'card-list';
    for (const item of group.items) {
      if (item.kind === 'booking') list.appendChild(buildBookingCard(item.data));
      else list.appendChild(buildWindowCard(item.data));
    }
    section.appendChild(list);
    container.appendChild(section);
  }
}

function buildBookingCard(b, { showRoleBadge = false } = {}) {
  const dict = t();
  const card = document.createElement('article');
  const isBorrower = b.borrowerApt === state.apt;
  const isLender = b.lenderApt === state.apt;
  card.className = `item-card ${isBorrower || isLender ? 'item-card-mine' : 'item-card-booking'}`;

  const range = formatRange(b.startMs, b.endMs, state.lang);
  const todayBadge = isToday(b.startMs) ? `<span class="badge badge-free">${dict.badgeToday}</span>` : '';

  let primaryBadge = `<span class="badge badge-taken">${ICONS.car} ${dict.badgeTaken}</span>`;
  let metaLine = `${dict.aptPrefix} ${b.lenderApt} → ${dict.aptPrefix} ${b.borrowerApt}`;

  if (isBorrower) {
    primaryBadge = `<span class="badge badge-teal">${ICONS.check} ${dict.badgeMyBooking}</span>`;
    if (showRoleBadge) metaLine = dict.lenderLine(b.lenderApt);
  } else if (isLender) {
    primaryBadge = `<span class="badge badge-amber">${ICONS.arrowOut} ${dict.badgeLentOut}</span>`;
    if (showRoleBadge) metaLine = dict.borrowerLine(b.borrowerApt);
  }

  const actionsHtml =
    isLender || isBorrower
      ? `
        <div class="item-actions">
          ${isLender ? `<button type="button" class="btn btn-danger-outline" data-act="reclaim">${dict.reclaimBtn}</button>` : ''}
          ${isBorrower ? `<button type="button" class="btn btn-secondary" data-act="cancelBook">${dict.cancelBookingBtn}</button>` : ''}
        </div>
      `
      : '';

  card.innerHTML = `
    <div class="item-card-top">
      <div class="badge-row">
        ${primaryBadge}
        ${todayBadge}
      </div>
      <span class="time-pill">${range}</span>
    </div>
    <h3 class="item-title">${dict.spotLabel(b.spotLabel)}</h3>
    <p class="item-meta">${metaLine}</p>
    ${b.note ? `<div class="item-note">${escapeHtml(b.note)}</div>` : ''}
    ${actionsHtml}
  `;

  card.querySelector('[data-act="reclaim"]')?.addEventListener('click', () => confirmReclaimBooking(b));
  card.querySelector('[data-act="cancelBook"]')?.addEventListener('click', () => confirmCancelBooking(b));
  return card;
}

function buildWindowCard(w) {
  const dict = t();
  const card = document.createElement('article');
  const isMine = w.ownerApt === state.apt;
  card.className = `item-card ${isMine ? 'item-card-mine' : 'item-card-free'}`;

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
      <div class="segment-section">
        <div class="segment-label">${dict.alreadyBookedLabel}</div>
        <div class="segment-list">
          ${booked.map((b) => `<span class="segment-chip segment-chip-booked">${formatRange(b.startMs, b.endMs, state.lang)} (${dict.aptPrefix} ${b.borrowerApt})</span>`).join('')}
        </div>
      </div>
    `
    : '';

  card.innerHTML = `
    <div class="item-card-top">
      <div class="badge-row">
        ${
          isMine
            ? `<span class="badge badge-teal">${ICONS.star} ${dict.badgeYourOpenSpot}</span>`
            : `<span class="badge badge-free">${ICONS.check} ${dict.badgeReadyToBook}</span>`
        }
        ${isPartial ? `<span class="badge badge-amber">${dict.badgePartiallyBooked}</span>` : ''}
      </div>
      <span class="time-pill">${range}</span>
    </div>
    <h3 class="item-title">${dict.spotLabel(w.spotLabel)}</h3>
    <p class="item-meta">${dict.ownerLine(w.ownerApt)}</p>
    ${segmentsHtml}
    ${w.note ? `<div class="item-note">${escapeHtml(w.note)}</div>` : ''}
    <div class="item-actions">
      ${
        isMine
          ? `<button type="button" class="btn btn-danger-outline" data-act="close">${dict.closeFreeTimeBtn}</button>`
          : `<button type="button" class="btn btn-primary" data-act="book">${dict.bookSpotBtn(w.spotLabel)}</button>`
      }
    </div>
  `;

  card.querySelector('[data-act="close"]')?.addEventListener('click', () => confirmCloseAvailability(w));
  card.querySelector('[data-act="book"]')?.addEventListener('click', () => {
    state.selectedSpotId = w.spotId;
    openReserveModal(w.spotId, w);
  });
  return card;
}

/* ===========================
   TAB 4: Oma paikka / My Space
   =========================== */
function renderMySpaceTab() {
  const dict = t();
  const ownedSpots = getMyOwnedSpots();
  const myLentBookings = state.confirmedBookings
    .filter((b) => b.lenderApt === state.apt)
    .slice()
    .sort((a, b) => a.startMs - b.startMs);
  const myWindows = getVisibleWindows()
    .filter((w) => w.ownerApt === state.apt)
    .slice()
    .sort((a, b) => getWindowSortStart(a) - getWindowSortStart(b));

  // Guardrail #2: Derive each owned spot's hero status from actual upcoming lent bookings & open windows,
  // completely independent of Tab 1's date filter!
  const spotRowsHtml = ownedSpots
    .map((spot) => {
      const spotLoans = myLentBookings.filter((b) => b.spotId === spot.id);
      const spotWins = myWindows.filter((w) => w.spotId === spot.id);

      let badgeHtml = `<span class="badge badge-closed">${ICONS.lock} ${dict.spaceStatusClosed}</span>`;
      let subText = spot.zone === 'island' ? dict.spotZoneIsland : dict.spotZoneFront;

      if (spotLoans.length > 0 && spotWins.length > 0) {
        badgeHtml = `<span class="badge badge-amber">${ICONS.arrowOut} ${dict.spaceStatusOpenAndLent(spotLoans[0].borrowerApt)}</span>`;
        subText = formatRange(spotLoans[0].startMs, spotLoans[0].endMs, state.lang);
      } else if (spotLoans.length > 0) {
        badgeHtml = `<span class="badge badge-amber">${ICONS.arrowOut} ${dict.spaceStatusLent(spotLoans[0].borrowerApt)}</span>`;
        subText = formatRange(spotLoans[0].startMs, spotLoans[0].endMs, state.lang);
      } else if (spotWins.length > 0) {
        badgeHtml = `<span class="badge badge-free">${ICONS.check} ${dict.spaceStatusOpen}</span>`;
        subText = formatRange(spotWins[0].startMs, spotWins[0].endMs, state.lang);
      }

      return `
        <div class="space-spot-row">
          <div class="space-spot-info">
            <span class="space-spot-name">${dict.spotLabel(spot.label)}</span>
            <span class="space-spot-sub">${subText}</span>
          </div>
          ${badgeHtml}
        </div>
      `;
    })
    .join('');

  const hero = document.getElementById('mySpaceHero');
  hero.innerHTML = `
    <div>
      <h1 class="page-h1">${dict.spaceTitle}</h1>
      <p class="panel-subtitle">${dict.spaceSubtitle(state.apt)}</p>
    </div>
    <div class="space-spots-list">${spotRowsHtml}</div>
    <button type="button" class="btn btn-primary btn-lg btn-full" id="spaceOpenSpotBtn">${dict.openMySpotBtn}</button>
    <p class="item-meta">${dict.spaceHelperText}</p>
  `;
  document.getElementById('spaceOpenSpotBtn').addEventListener('click', () => openAvailabilityModal());

  // Section 1: Lent to neighbors
  document.getElementById('myLentHeading').textContent = dict.lentOutHeading(myLentBookings.length);
  const lentList = document.getElementById('myLentList');
  if (myLentBookings.length === 0) {
    lentList.innerHTML = `<div class="empty-card"><span>${dict.emptyLentOut}</span></div>`;
  } else {
    lentList.innerHTML = '';
    for (const b of myLentBookings) {
      lentList.appendChild(buildBookingCard(b, { showRoleBadge: true }));
    }
  }

  // Section 2: Your open free times
  document.getElementById('myOpenWindowsHeading').textContent = dict.myOpenWindowsHeading(myWindows.length);
  const winList = document.getElementById('myOpenWindowsList');
  if (myWindows.length === 0) {
    winList.innerHTML = `<div class="empty-card"><span>${dict.emptyMyOpenWindows}</span></div>`;
  } else {
    winList.innerHTML = '';
    for (const w of myWindows) {
      winList.appendChild(buildWindowCard(w));
    }
  }

  // Section 3: Apartment & default spot settings card
  const defaultSpotLabel = getSpotLabel(getMyDefaultSpot());
  const settingsCard = document.getElementById('mySpaceSettingsCard');
  settingsCard.innerHTML = `
    <div>
      <h2 class="item-title">${dict.settingsCardTitle}</h2>
      <p class="item-meta">${dict.settingsCardDesc(state.apt, defaultSpotLabel)}</p>
    </div>
    <button type="button" class="btn btn-secondary" id="spaceChangeSettingsBtn">${dict.changeAptOrSpotBtn}</button>
  `;
  document.getElementById('spaceChangeSettingsBtn').addEventListener('click', openSettingsModal);
}

/* ===========================
   Modals & Confirmation Matrix
   =========================== */
function openModal(title, bodyHtml) {
  const dict = t();
  if (!state.lastModalTrigger) {
    state.lastModalTrigger = document.activeElement;
  }
  const backdrop = document.getElementById('modalBackdrop');
  const card = document.getElementById('modalCard');
  card.innerHTML = `
    <div class="modal-head">
      <h2 class="modal-title" id="activeModalTitle">${title}</h2>
      <button type="button" class="modal-close" data-modal-close aria-label="${dict.closeAria}">×</button>
    </div>
    <div class="modal-body">${bodyHtml}</div>
  `;
  backdrop.setAttribute('aria-labelledby', 'activeModalTitle');
  backdrop.classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  card.querySelectorAll('[data-modal-close]').forEach((btn) => {
    btn.addEventListener('click', closeModal);
  });

  // Move focus to the dialog container so keyboard/screen-reader focus enters
  // cleanly without triggering native <select> dropdowns or keyboards on mobile.
  card.focus({ preventScroll: true });
}

function closeModal() {
  const backdrop = document.getElementById('modalBackdrop');
  if (backdrop.classList.contains('hidden')) return;
  backdrop.classList.add('hidden');
  document.getElementById('modalCard').innerHTML = '';
  if (!state.fsMapOpen && document.getElementById('spotSheetBackdrop').classList.contains('hidden')) {
    document.body.style.overflow = '';
  }
  const trigger = state.lastModalTrigger;
  state.lastModalTrigger = null;
  if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) {
    trigger.focus();
  }
}

function openConfirmModal({ title, body, confirmLabel, cancelLabel, isDanger = false, onConfirm }) {
  openModal(
    title,
    `
      <div class="stack-md">
        <p class="item-meta" style="color:var(--text);font-size:16px;">${body}</p>
        <div class="confirm-actions">
          <button type="button" class="btn ${isDanger ? 'btn-danger-solid' : 'btn-primary'} btn-lg btn-full" id="confirmYesBtn">${confirmLabel}</button>
          <button type="button" class="btn btn-secondary btn-lg btn-full" data-modal-close>${cancelLabel}</button>
        </div>
      </div>
    `
  );

  document.getElementById('confirmYesBtn').addEventListener('click', async () => {
    const btn = document.getElementById('confirmYesBtn');
    btn.disabled = true;
    await onConfirm();
  });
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

/* Wire same-day-simple + overnight/multi-day checkbox toggle (moves "To" next to "End date") */
function wireMultiDayDateInputs({
  startGroupEl,
  startDateLabelEl = null,
  startDateEl,
  endDateWrap,
  endDateEl,
  multiDayCheckbox,
  startTimeEl,
  endTimeEl,
  onChange,
  skipInitialCallback = false,
}) {
  const endTimeField = endTimeEl.closest('.field');

  const syncEndDateVisibility = (fireChange = true) => {
    const dict = t();
    const isMulti = multiDayCheckbox.checked;
    if (startGroupEl) startGroupEl.classList.toggle('is-multiday', isMulti);
    endDateWrap.classList.toggle('hidden', !isMulti);

    if (endTimeField) {
      if (isMulti) {
        if (endTimeField.parentElement !== endDateWrap) {
          endDateWrap.appendChild(endTimeField);
        }
      } else if (startGroupEl && endTimeField.parentElement !== startGroupEl) {
        startGroupEl.appendChild(endTimeField);
      }
    }

    if (startDateLabelEl) {
      startDateLabelEl.textContent = isMulti ? dict.fieldStartDate : dict.fieldDate;
    }

    if (!isMulti) {
      endDateEl.value = startDateEl.value;
      if (TIME_SLOTS.indexOf(startTimeEl.value) >= TIME_SLOTS.indexOf(endTimeEl.value)) {
        endTimeEl.value = nextSlotAfter(startTimeEl.value, 2);
      }
    } else if (!endDateEl.value || endDateEl.value <= startDateEl.value) {
      endDateEl.value = addDaysToDateStr(startDateEl.value, 1);
      // If start was late evening and end was clamped to 23:59, default to next morning (09:00)
      if (endTimeEl.value === '23:59') {
        endTimeEl.value = '09:00';
      }
    }
    if (fireChange && onChange) onChange();
  };

  multiDayCheckbox.addEventListener('change', () => syncEndDateVisibility(true));

  startDateEl.addEventListener('change', () => {
    if (!multiDayCheckbox.checked) {
      endDateEl.value = startDateEl.value;
    } else if (
      !endDateEl.value ||
      endDateEl.value < startDateEl.value ||
      (endDateEl.value === startDateEl.value && TIME_SLOTS.indexOf(startTimeEl.value) >= TIME_SLOTS.indexOf(endTimeEl.value))
    ) {
      endDateEl.value = addDaysToDateStr(startDateEl.value, 1);
    }
    if (onChange) onChange();
  });

  startTimeEl.addEventListener('change', () => {
    const sameDay = !multiDayCheckbox.checked || startDateEl.value === endDateEl.value;
    if (sameDay && TIME_SLOTS.indexOf(startTimeEl.value) >= TIME_SLOTS.indexOf(endTimeEl.value)) {
      endTimeEl.value = nextSlotAfter(startTimeEl.value, 2);
    }
    if (onChange) onChange();
  });

  endDateEl.addEventListener('change', () => {
    if (endDateEl.value < startDateEl.value) {
      endDateEl.value = startDateEl.value;
    }
    if (endDateEl.value === startDateEl.value && TIME_SLOTS.indexOf(startTimeEl.value) >= TIME_SLOTS.indexOf(endTimeEl.value)) {
      endTimeEl.value = nextSlotAfter(startTimeEl.value, 2);
    }
    if (onChange) onChange();
  });
  endTimeEl.addEventListener('change', () => {
    if (onChange) onChange();
  });

  syncEndDateVisibility(!skipInitialCallback);
  return { sync: () => syncEndDateVisibility(false) };
}

function openRequestModal() {
  const dict = t();
  const s = new Date(state.queryStartMs);
  const e = new Date(state.queryEndMs);
  const initMulti = toDateInputValue(s) !== toDateInputValue(e);

  openModal(
    dict.modalRequestTitle,
    `
      <form id="requestForm" class="stack-md">
        <div class="quick-chips" id="reqQuickChips">
          <button type="button" class="chip" data-req-preset="today">${dict.chipToday}</button>
          <button type="button" class="chip" data-req-preset="tomorrow">${dict.chipTomorrow}</button>
          <button type="button" class="chip" data-req-preset="weekend">${dict.chipWeekend}</button>
        </div>

        <div class="date-time-group" id="reqStartGroup">
          <div class="field date-time-date-field">
            <label for="reqDate" id="reqDateLabel">${initMulti ? dict.fieldStartDate : dict.fieldDate}</label>
            <input type="date" id="reqDate" value="${toDateInputValue(s)}" required />
          </div>
          <div class="field">
            <label for="reqStart">${dict.fieldStart}</label>
            <select id="reqStart" required></select>
          </div>
          <div class="field">
            <label for="reqEnd">${dict.fieldEnd}</label>
            <select id="reqEnd" required></select>
          </div>
        </div>

        <label class="checkbox-row" for="reqMultiDay">
          <input type="checkbox" id="reqMultiDay" ${initMulti ? 'checked' : ''} />
          <span>${dict.multiDayToggle}</span>
        </label>

        <div class="field-row-date-time ${initMulti ? '' : 'hidden'}" id="reqEndDateWrap">
          <div class="field">
            <label for="reqEndDate">${dict.fieldEndDate}</label>
            <input type="date" id="reqEndDate" value="${toDateInputValue(e)}" required />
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

        <p class="form-error hidden" id="reqFormErr" role="alert"></p>
        <button type="submit" class="btn btn-whatsapp btn-lg btn-full" id="reqPrimaryBtn">${dict.postAndShareWa}</button>
        <button type="button" class="btn btn-secondary btn-full" id="reqPostOnlyBtn">${dict.postOnlyBtn}</button>
      </form>
    `
  );

  const reqStartGroup = document.getElementById('reqStartGroup');
  const reqDateLabel = document.getElementById('reqDateLabel');
  const reqDateEl = document.getElementById('reqDate');
  const reqEndDateEl = document.getElementById('reqEndDate');
  const reqEndDateWrap = document.getElementById('reqEndDateWrap');
  const reqMultiDay = document.getElementById('reqMultiDay');
  const reqStartEl = document.getElementById('reqStart');
  const reqEndEl = document.getElementById('reqEnd');
  populateTimeSelect(reqStartEl, toTimeInputValue(s));
  populateTimeSelect(reqEndEl, toTimeInputValue(e));

  const updatePreview = () => {
    const effEndDate = reqMultiDay.checked ? reqEndDateEl.value : reqDateEl.value;
    const startMs = parseLocalDateTime(reqDateEl.value, reqStartEl.value);
    const endMs = parseLocalDateTime(effEndDate, reqEndEl.value);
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
        primaryBtn.className = 'btn btn-primary btn-lg btn-full';
        primaryBtn.textContent = dict.autoAssignBtn;
      } else {
        autoBanner.classList.add('hidden');
        previewWrap.classList.remove('hidden');
        postOnlyBtn.classList.remove('hidden');
        primaryBtn.className = 'btn btn-whatsapp btn-lg btn-full';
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

  const reqDateCtrl = wireMultiDayDateInputs({
    startGroupEl: reqStartGroup,
    startDateLabelEl: reqDateLabel,
    startDateEl: reqDateEl,
    endDateWrap: reqEndDateWrap,
    endDateEl: reqEndDateEl,
    multiDayCheckbox: reqMultiDay,
    startTimeEl: reqStartEl,
    endTimeEl: reqEndEl,
    onChange: updatePreview,
  });

  document.querySelectorAll('#reqQuickChips [data-req-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.reqPreset;
      const { start, end } = getPresetRange(preset, preset === 'weekend');
      reqDateEl.value = toDateInputValue(start);
      reqEndDateEl.value = toDateInputValue(end);
      reqStartEl.value = toTimeInputValue(start);
      reqEndEl.value = toTimeInputValue(end);
      const isMulti = toDateInputValue(start) !== toDateInputValue(end);
      reqMultiDay.checked = isMulti;
      reqDateCtrl.sync();
      document.querySelectorAll('#reqQuickChips .chip').forEach((c) => c.classList.toggle('active', c === btn));
      updatePreview();
    });
  });

  document.getElementById('reqNote').addEventListener('input', updatePreview);
  updatePreview();

  const submitRequest = async (shareToWa) => {
    const errEl = document.getElementById('reqFormErr');
    errEl.classList.add('hidden');
    const effEndDate = reqMultiDay.checked ? reqEndDateEl.value : reqDateEl.value;
    const startMs = parseLocalDateTime(reqDateEl.value, reqStartEl.value);
    const endMs = parseLocalDateTime(effEndDate, reqEndEl.value);
    const note = document.getElementById('reqNote').value.trim();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      errEl.textContent = dict.errInvalidTime;
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const created = await dataClient.createRequest({ requesterApt: state.apt, startMs, endMs, note });

      if (created.autoAssigned && created.booking) {
        const b = created.booking;
        state.selectedSpotId = b.spotId;
        closeModal();
        await refreshAll();
        openModal(
          dict.modalAutoAssignedTitle,
          `
            <div class="stack-md">
              <p class="item-meta" style="color:var(--text);font-size:16px;">
                ${dict.autoAssignedBody(b.spotLabel, `${dict.aptPrefix} ${b.lenderApt}`, formatRange(b.startMs, b.endMs, state.lang))}
              </p>
              <button type="button" class="btn btn-primary btn-lg btn-full" data-modal-close>${dict.doneBtn}</button>
            </div>
          `
        );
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
  const initMulti = toDateInputValue(s) !== toDateInputValue(e);
  const ownedSpots = getMyOwnedSpots();
  const defaultSpot =
    preselectedSpotId && ownedSpots.some((sp) => sp.id === preselectedSpotId)
      ? preselectedSpotId
      : ownedSpots.some((sp) => sp.id === getMyDefaultSpot())
        ? getMyDefaultSpot()
        : ownedSpots[0]?.id || getMyDefaultSpot();

  openModal(
    dict.modalAvailTitle,
    `
      <form id="availForm" class="stack-md">
        <div class="field">
          <label for="availSpot">${dict.fieldSpot}</label>
          <select id="availSpot" required></select>
        </div>

        <div class="quick-chips" id="availQuickChips">
          <button type="button" class="chip" data-avail-preset="today">${dict.chipToday}</button>
          <button type="button" class="chip" data-avail-preset="tomorrow">${dict.chipTomorrow}</button>
          <button type="button" class="chip" data-avail-preset="weekend">${dict.chipWeekend}</button>
        </div>

        <div class="date-time-group" id="availStartGroup">
          <div class="field date-time-date-field">
            <label for="availStartDate" id="availStartDateLabel">${initMulti ? dict.fieldStartDate : dict.fieldDate}</label>
            <input type="date" id="availStartDate" value="${toDateInputValue(s)}" required />
          </div>
          <div class="field">
            <label for="availStartTime">${dict.fieldStart}</label>
            <select id="availStartTime" required></select>
          </div>
          <div class="field">
            <label for="availEndTime">${dict.fieldEnd}</label>
            <select id="availEndTime" required></select>
          </div>
        </div>

        <label class="checkbox-row" for="availMultiDay">
          <input type="checkbox" id="availMultiDay" ${initMulti ? 'checked' : ''} />
          <span>${dict.multiDayToggle}</span>
        </label>

        <div class="field-row-date-time ${initMulti ? '' : 'hidden'}" id="availEndDateWrap">
          <div class="field">
            <label for="availEndDate">${dict.fieldEndDate}</label>
            <input type="date" id="availEndDate" value="${toDateInputValue(e)}" required />
          </div>
        </div>

        <div class="field">
          <label for="availNote">${dict.fieldNote}</label>
          <input type="text" id="availNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
        </div>

        <p class="field-hint">${dict.availHint}</p>
        <p class="form-error hidden" id="availFormErr" role="alert"></p>
        <button type="submit" class="btn btn-primary btn-lg btn-full">${dict.saveOpenWindow}</button>
      </form>
    `
  );

  populateSpotSelect(document.getElementById('availSpot'), ownedSpots, defaultSpot);
  const availStartGroup = document.getElementById('availStartGroup');
  const availStartDateLabel = document.getElementById('availStartDateLabel');
  const startDateEl = document.getElementById('availStartDate');
  const endDateEl = document.getElementById('availEndDate');
  const endDateWrap = document.getElementById('availEndDateWrap');
  const multiDay = document.getElementById('availMultiDay');
  const startTimeEl = document.getElementById('availStartTime');
  const endTimeEl = document.getElementById('availEndTime');
  populateTimeSelect(startTimeEl, toTimeInputValue(s));
  populateTimeSelect(endTimeEl, toTimeInputValue(e));

  const availDateCtrl = wireMultiDayDateInputs({
    startGroupEl: availStartGroup,
    startDateLabelEl: availStartDateLabel,
    startDateEl,
    endDateWrap,
    endDateEl,
    multiDayCheckbox: multiDay,
    startTimeEl,
    endTimeEl,
  });

  document.querySelectorAll('#availQuickChips [data-avail-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.availPreset;
      const { start, end } = getPresetRange(preset, preset === 'weekend');
      startDateEl.value = toDateInputValue(start);
      endDateEl.value = toDateInputValue(end);
      startTimeEl.value = toTimeInputValue(start);
      endTimeEl.value = toTimeInputValue(end);
      const isMulti = toDateInputValue(start) !== toDateInputValue(end);
      multiDay.checked = isMulti;
      availDateCtrl.sync();
      document.querySelectorAll('#availQuickChips .chip').forEach((c) => c.classList.toggle('active', c === btn));
    });
  });

  document.getElementById('availForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('availFormErr');
    errEl.classList.add('hidden');
    const spotId = document.getElementById('availSpot').value;
    const effEndDate = multiDay.checked ? endDateEl.value : startDateEl.value;
    const startMs = parseLocalDateTime(startDateEl.value, startTimeEl.value);
    const endMs = parseLocalDateTime(effEndDate, endTimeEl.value);
    const note = document.getElementById('availNote').value.trim();

    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      errEl.textContent = dict.errInvalidTime;
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const created = await dataClient.createAvailability({ spotId, ownerApt: state.apt, startMs, endMs, note });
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
  const initMulti = toDateInputValue(s) !== toDateInputValue(e);

  const windowSummaryHtml = win
    ? `<p class="item-meta" style="color:var(--text);font-weight:700;">${dict.reserveWindowLabel(`${dict.aptPrefix} ${win.ownerApt}`, formatRange(win.startMs, win.endMs, state.lang))}</p>`
    : '';

  const freeChipsHtml =
    remaining.length > 0
      ? `
        <div class="segment-section">
          <div class="segment-label">${dict.pickFreeSlotHeading}</div>
          <div class="segment-list" id="reserveFreeChips">
            ${remaining
              .map(
                (seg, idx) =>
                  `<button type="button" class="segment-chip segment-chip-free segment-chip-btn" data-seg-idx="${idx}">${formatRange(seg.startMs, seg.endMs, state.lang)}</button>`
              )
              .join('')}
          </div>
        </div>
      `
      : '';

  const bookedChipsHtml =
    booked.length > 0
      ? `
        <div class="segment-section">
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

  openModal(
    dict.modalReserveTitle(label),
    `
      <form id="reserveForm" class="stack-md">
        ${windowSummaryHtml}
        ${freeChipsHtml}
        ${bookedChipsHtml}

        <div class="date-time-group" id="resStartGroup">
          <div class="field date-time-date-field">
            <label for="resStartDate" id="resStartDateLabel">${initMulti ? dict.fieldStartDate : dict.fieldDate}</label>
            <input type="date" id="resStartDate" value="${toDateInputValue(s)}" required />
          </div>
          <div class="field">
            <label for="resStartTime">${dict.fieldStart}</label>
            <select id="resStartTime" required></select>
          </div>
          <div class="field">
            <label for="resEndTime">${dict.fieldEnd}</label>
            <select id="resEndTime" required></select>
          </div>
        </div>

        <label class="checkbox-row" for="resMultiDay">
          <input type="checkbox" id="resMultiDay" ${initMulti ? 'checked' : ''} />
          <span>${dict.bookOvernightToggle}</span>
        </label>

        <div class="field-row-date-time ${initMulti ? '' : 'hidden'}" id="resEndDateWrap">
          <div class="field">
            <label for="resEndDate">${dict.fieldEndDate}</label>
            <input type="date" id="resEndDate" value="${toDateInputValue(e)}" required />
          </div>
        </div>

        <p class="field-hint">${dict.reservePartialHint}</p>

        <div class="field">
          <label for="reserveNote">${dict.fieldNote}</label>
          <input type="text" id="reserveNote" maxlength="80" placeholder="${dict.notePlaceholder}" />
        </div>

        <p class="form-error hidden" id="reserveFormErr" role="alert"></p>
        <button type="submit" class="btn btn-primary btn-lg btn-full">${dict.confirmReserve}</button>
      </form>
    `
  );

  const resStartGroup = document.getElementById('resStartGroup');
  const resStartDateLabel = document.getElementById('resStartDateLabel');
  const resStartDateEl = document.getElementById('resStartDate');
  const resEndDateEl = document.getElementById('resEndDate');
  const resEndDateWrap = document.getElementById('resEndDateWrap');
  const resMultiDay = document.getElementById('resMultiDay');
  const resStartTimeEl = document.getElementById('resStartTime');
  const resEndTimeEl = document.getElementById('resEndTime');
  populateTimeSelect(resStartTimeEl, toTimeInputValue(s));
  populateTimeSelect(resEndTimeEl, toTimeInputValue(e));

  const resDateCtrl = wireMultiDayDateInputs({
    startGroupEl: resStartGroup,
    startDateLabelEl: resStartDateLabel,
    startDateEl: resStartDateEl,
    endDateWrap: resEndDateWrap,
    endDateEl: resEndDateEl,
    multiDayCheckbox: resMultiDay,
    startTimeEl: resStartTimeEl,
    endTimeEl: resEndTimeEl,
  });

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
      const isMulti = toDateInputValue(segS) !== toDateInputValue(segE);
      resMultiDay.checked = isMulti;
      resDateCtrl.sync();
    });
  });

  document.getElementById('reserveForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('reserveFormErr');
    errEl.classList.add('hidden');
    const effEndDate = resMultiDay.checked ? resEndDateEl.value : resStartDateEl.value;
    const startMs = parseLocalDateTime(resStartDateEl.value, resStartTimeEl.value);
    const endMs = parseLocalDateTime(effEndDate, resEndTimeEl.value);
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
      await dataClient.createInstantBooking({
        spotId,
        borrowerApt: state.apt,
        startMs,
        endMs,
        note,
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
  openModal(
    dict.modalSettingsTitle,
    `
      <form id="settingsForm" class="stack-md">
        <div class="field">
          <label for="settingsApt">${dict.settingsAptLabel}</label>
          <select id="settingsApt"></select>
        </div>
        <div class="field">
          <label for="settingsSpot">${dict.settingsSpotLabel}</label>
          <select id="settingsSpot"></select>
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-full">${dict.settingsSaveBtn}</button>
        <button type="button" class="btn btn-danger-outline btn-full" id="forgetDeviceBtn">${dict.settingsForgetBtn}</button>
        <p class="privacy-footnote" style="margin-top:4px;">${dict.settingsPrivacy}</p>
      </form>
    `
  );

  const aptSel = document.getElementById('settingsApt');
  const spotSel = document.getElementById('settingsSpot');
  populateAptSelect(aptSel, state.layout.apartments, state.apt);
  populateSpotSelect(spotSel, getSelectableDefaultSpots(state.apt, state.layout.spots), getMyDefaultSpot());

  aptSel.addEventListener('change', () => {
    const nextApt = aptSel.value;
    const saved =
      state.apartmentSettings[nextApt] ||
      state.layout.apartments.find((a) => a.id === nextApt)?.defaultSpot ||
      '26';
    populateSpotSelect(spotSel, getSelectableDefaultSpots(nextApt, state.layout.spots), saved);
  });

  document.getElementById('settingsForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const newApt = aptSel.value;
    const newSpot = spotSel.value;
    try {
      await dataClient.setApartmentDefaultSpot(newApt, newSpot);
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
    confirmSignOut();
  });
}

/* ===========================
   6 Sensitive Actions -> Confirm First
   =========================== */

// 1. Offer my spot
function confirmOfferSpot(req, spotId) {
  const dict = t();
  const range = formatRange(req.startMs, req.endMs, state.lang);
  openConfirmModal({
    title: dict.confirmOfferTitle,
    body: dict.confirmOfferBody(getSpotLabel(spotId), req.requesterApt, range),
    confirmLabel: dict.confirmOfferYes,
    cancelLabel: dict.confirmOfferNo,
    isDanger: false,
    onConfirm: async () => {
      try {
        const res = await dataClient.offerSpotForRequest(req.id, { lenderApt: state.apt, spotId });
        await refreshAll();
        openModal(
          dict.modalOfferedTitle,
          `
            <div class="stack-md">
              <p class="item-meta" style="color:var(--text);font-size:16px;">
                ${dict.offeredDoneBody(res.booking.spotLabel, res.booking.borrowerApt)}
              </p>
              <div class="tip-banner">
                <span aria-hidden="true">👍</span>
                <span>${dict.waTipBanner}</span>
              </div>
              <button type="button" class="btn btn-primary btn-lg btn-full" data-modal-close>${dict.doneBtn}</button>
            </div>
          `
        );
      } catch (err) {
        closeModal();
        showToast(mapErrorMessage(err), true);
        await refreshAll();
      }
    },
  });
}

// 2. Reclaim spot
function confirmReclaimBooking(booking) {
  const dict = t();
  const range = formatRange(booking.startMs, booking.endMs, state.lang);
  openConfirmModal({
    title: dict.confirmReclaimTitle,
    body: dict.confirmReclaimBody(booking.spotLabel, booking.borrowerApt, range),
    confirmLabel: dict.confirmReclaimYes,
    cancelLabel: dict.confirmReclaimNo,
    isDanger: true,
    onConfirm: async () => {
      try {
        const res = await dataClient.reclaimBooking(booking.id, { lenderApt: state.apt });
        await refreshAll();

        const reopened = res.reopenedRequest;
        const link = `${getBaseShareUrl()}/r/${reopened.id}`;
        const msg = dict.waReclaimMsg(booking.spotLabel, booking.borrowerApt, range, link);

        openModal(
          dict.modalReclaimTitle,
          `
            <div class="stack-md">
              <p class="item-meta" style="color:var(--text);font-size:16px;">
                ${dict.reclaimDoneBody(booking.spotLabel, booking.borrowerApt)}
              </p>
              <div class="wa-preview">
                <div class="wa-preview-label">${dict.waPreviewLabel}</div>
                <div class="wa-preview-text">${escapeHtml(msg)}</div>
              </div>
              <button type="button" class="btn btn-whatsapp btn-lg btn-full" id="reclaimWaBtn">${dict.notifyWaBtn}</button>
              <button type="button" class="btn btn-secondary btn-full" id="reclaimCopyBtn">${dict.copyMsgBtn}</button>
              <button type="button" class="btn btn-secondary btn-full" data-modal-close>${dict.doneBtn}</button>
            </div>
          `
        );

        document.getElementById('reclaimWaBtn').addEventListener('click', () => openWhatsApp(msg));
        document.getElementById('reclaimCopyBtn').addEventListener('click', () => copyText(msg));
      } catch (err) {
        closeModal();
        showToast(mapErrorMessage(err), true);
      }
    },
  });
}

// 3. Cancel my booking
function confirmCancelBooking(booking) {
  const dict = t();
  const range = formatRange(booking.startMs, booking.endMs, state.lang);
  openConfirmModal({
    title: dict.confirmCancelBookingTitle,
    body: dict.confirmCancelBookingBody(booking.spotLabel, range),
    confirmLabel: dict.confirmCancelBookingYes,
    cancelLabel: dict.confirmCancelBookingNo,
    isDanger: true,
    onConfirm: async () => {
      try {
        await dataClient.cancelBookingByBorrower(booking.id, { borrowerApt: state.apt });
        closeModal();
        showToast(dict.toastBookingCancelled);
        await refreshAll();
      } catch (err) {
        closeModal();
        showToast(mapErrorMessage(err), true);
      }
    },
  });
}

// 4. Close free time
function confirmCloseAvailability(win) {
  const dict = t();
  const range = formatRange(win.startMs, win.endMs, state.lang);
  openConfirmModal({
    title: dict.confirmCloseWindowTitle,
    body: dict.confirmCloseWindowBody(win.spotLabel || getSpotLabel(win.spotId), range),
    confirmLabel: dict.confirmCloseWindowYes,
    cancelLabel: dict.confirmCloseWindowNo,
    isDanger: true,
    onConfirm: async () => {
      try {
        await dataClient.cancelAvailability(win.id, { ownerApt: state.apt });
        closeModal();
        showToast(dict.toastAvailClosed);
        await refreshAll();
      } catch (err) {
        closeModal();
        showToast(mapErrorMessage(err), true);
      }
    },
  });
}

// 5. Cancel my request
function confirmCancelRequest(req) {
  const dict = t();
  const range = formatRange(req.startMs, req.endMs, state.lang);
  openConfirmModal({
    title: dict.confirmCancelReqTitle,
    body: dict.confirmCancelReqBody(range),
    confirmLabel: dict.confirmCancelReqYes,
    cancelLabel: dict.confirmCancelReqNo,
    isDanger: true,
    onConfirm: async () => {
      try {
        await dataClient.cancelRequest(req.id);
        closeModal();
        if (String(state.deepLinkRequestId) === String(req.id)) {
          clearDeepLink();
        }
        showToast(dict.toastReqCancelled);
        await refreshAll();
      } catch (err) {
        closeModal();
        showToast(mapErrorMessage(err), true);
      }
    },
  });
}

// 6. Sign out / forget device
function confirmSignOut() {
  const dict = t();
  openConfirmModal({
    title: dict.confirmSignOutTitle,
    body: dict.confirmSignOutBody,
    confirmLabel: dict.confirmSignOutYes,
    cancelLabel: dict.confirmSignOutNo,
    isDanger: true,
    onConfirm: async () => {
      closeModal();
      await clearSession(true);
    },
  });
}

/* ===========================
   Event Wiring & Bootstrap
   =========================== */
function wireEvents() {
  document.getElementById('langBtnFi').addEventListener('click', () => setLanguage('fi'));
  document.getElementById('langBtnEn').addEventListener('click', () => setLanguage('en'));
  document.getElementById('aptSettingsBtn').addEventListener('click', openSettingsModal);
  document.getElementById('requestsNewBtn').addEventListener('click', openRequestModal);

  // Show/Hide PIN toggle
  document.getElementById('pinToggleBtn').addEventListener('click', () => {
    state.pinVisible = !state.pinVisible;
    const pinInput = document.getElementById('pinInput');
    pinInput.type = state.pinVisible ? 'text' : 'password';
    renderGateLabels();
    pinInput.focus();
  });

  // 4-tab navigation (desktop + mobile synced)
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  // Mobile List / Map view switcher
  document.getElementById('viewListBtn').addEventListener('click', () => setMobileBookView('list'));
  document.getElementById('viewMapBtn').addEventListener('click', () => setMobileBookView('map'));

  // Collapsible All 29 Spots accordion
  document.getElementById('allSpotsToggleBtn').addEventListener('click', () => {
    state.allSpotsExpanded = !state.allSpotsExpanded;
    renderBookTab();
  });

  // Tab 3 schedule filter chips
  document.querySelectorAll('#scheduleFilterChips [data-schedule-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.scheduleFilter = btn.dataset.scheduleFilter;
      renderBookingsTab();
    });
  });

  // Brand link returns to Book tab and clears deep link
  document.getElementById('brandLink').addEventListener('click', (evt) => {
    evt.preventDefault();
    clearDeepLink();
    setActiveTab('book');
  });

  // Backdrop click closes modals / sheets safely
  document.getElementById('modalBackdrop').addEventListener('click', (evt) => {
    if (evt.target.id === 'modalBackdrop') closeModal();
  });
  document.getElementById('spotSheetBackdrop').addEventListener('click', (evt) => {
    if (evt.target.id === 'spotSheetBackdrop') closeSpotSheet();
  });

  // Escape key closes top-most overlay safely
  document.addEventListener('keydown', (evt) => {
    if (evt.key === 'Escape') {
      if (!document.getElementById('modalBackdrop').classList.contains('hidden')) {
        closeModal();
      } else if (!document.getElementById('spotSheetBackdrop').classList.contains('hidden')) {
        closeSpotSheet();
      } else if (state.fsMapOpen) {
        closeFullscreenMap();
      }
    }
  });

  // Map zoom, center-island focus, and fullscreen controls
  const setMainZoom = (nextZoom, centerIsland = false) => {
    state.mapZoom = Math.max(1, Math.min(2.5, Math.round(nextZoom * 100) / 100));
    renderMap();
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

  // Quick date presets on Tab 1
  document.querySelectorAll('#quickChips .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      initQueryWindowPreset(btn.dataset.preset);
      refreshAll();
    });
  });

  // Manual date/time filter inputs with overnight/multi-day support
  const filterDateEl = document.getElementById('filterDate');
  const filterEndDateEl = document.getElementById('filterEndDate');
  const filterEndDateWrap = document.getElementById('filterEndDateWrap');
  const filterOvernightEl = document.getElementById('filterOvernight');
  const filterStartEl = document.getElementById('filterStart');
  const filterEndEl = document.getElementById('filterEnd');

  const onFilterChange = () => {
    const effEndDate = filterOvernightEl.checked ? filterEndDateEl.value : filterDateEl.value;
    const startMs = parseLocalDateTime(filterDateEl.value, filterStartEl.value);
    const endMs = parseLocalDateTime(effEndDate, filterEndEl.value);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      state.queryStartMs = startMs;
      state.queryEndMs = endMs;
      state.activePreset = '';
      syncPresetChipStyles();
      refreshAll();
    }
  };

  filterDateCtrl = wireMultiDayDateInputs({
    startGroupEl: document.getElementById('filterInputs'),
    startDateLabelEl: document.getElementById('filterDateLabel'),
    startDateEl: filterDateEl,
    endDateWrap: filterEndDateWrap,
    endDateEl: filterEndDateEl,
    multiDayCheckbox: filterOvernightEl,
    startTimeEl: filterStartEl,
    endTimeEl: filterEndEl,
    onChange: onFilterChange,
    skipInitialCallback: true,
  });

  function populateGateStep2(apartments, spots) {
    const aptSel = document.getElementById('gateAptSelect');
    const spotSel = document.getElementById('gateSpotSelect');
    const initialApt = state.apt || apartments[0]?.id || 'D7';
    populateAptSelect(aptSel, apartments, initialApt);
    const initialSpot =
      state.apartmentSettings[initialApt] ||
      apartments.find((a) => a.id === initialApt)?.defaultSpot ||
      '26';
    populateSpotSelect(spotSel, getSelectableDefaultSpots(initialApt, spots), initialSpot);

    aptSel.onchange = () => {
      const chosen = aptSel.value;
      const suggested =
        state.apartmentSettings[chosen] ||
        apartments.find((a) => a.id === chosen)?.defaultSpot ||
        '26';
      populateSpotSelect(spotSel, getSelectableDefaultSpots(chosen, spots), suggested);
    };
  }

  // Gate Step 1: Community password form
  document.getElementById('pinForm').addEventListener('submit', async (evt) => {
    evt.preventDefault();
    const errEl = document.getElementById('pinError');
    const submitBtn = document.getElementById('pinSubmitBtn');
    state.pinError = null;
    errEl.classList.add('hidden');
    const password = document.getElementById('pinInput').value.trim();

    submitBtn.disabled = true;
    try {
      const res = await dataClient.signIn(password);
      state.authenticated = true;
      state.apartmentSettings = res.apartmentSettings || {};
      populateGateStep2(res.apartments, res.spots);
      showGate('apt');
    } catch (err) {
      state.pinError = err;
      errEl.textContent = mapErrorMessage(err);
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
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
      await dataClient.setApartmentDefaultSpot(chosenApt, chosenSpot);
    } catch {
      // Proceed even if saving preference fails transiently
    }

    await enterApp();
  });

  return { populateGateStep2 };
}

async function enterApp() {
  try {
    await refreshAll();
    connectRealtime();
  } catch (err) {
    if (err.status === 401) {
      state.authenticated = false;
      showGate('pin');
    } else {
      showToast(mapErrorMessage(err), true);
    }
  }
}

async function boot() {
  document.documentElement.lang = state.lang;
  renderStaticLabels();
  initQueryWindowPreset('today');
  const { populateGateStep2 } = wireEvents();

  dataClient = await createDataClient();
  dataClient.onAuthLost(() => {
    state.authenticated = false;
    disconnectRealtime();
    showGate('pin');
  });

  const session = await dataClient.init();
  state.authenticated = Boolean(session.authenticated);
  if (session.apartmentSettings) {
    state.apartmentSettings = session.apartmentSettings;
  }

  if (state.authenticated && state.apt) {
    await enterApp();
  } else if (state.authenticated && session.layout) {
    populateGateStep2(session.layout.apartments, session.layout.spots);
    showGate('apt');
  } else {
    showGate('pin');
  }
}

boot();
