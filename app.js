/* SafarPilot — private, browser-first family Islamic travel planner. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const DB_KEY = 'safarpilot_profiles_v1';
  const ACTIVE_KEY = 'safarpilot_active_profile';
  const AI_FALLBACK_MODELS = [
    'google/gemma-3-27b-it:free',
    'meta-llama/llama-3.3-70b-instruct:free',
    'mistralai/mistral-small-3.1-24b-instruct:free'
  ];

  const INTEREST_OPTIONS = [
    { id: 'nature', label: 'Nature & outdoors' },
    { id: 'culture', label: 'Culture & heritage' },
    { id: 'muslim', label: 'Muslim-friendly' },
    { id: 'family', label: 'Family fun' },
    { id: 'coastal', label: 'Coastal & lakes' },
    { id: 'roadtrip', label: 'Scenic road trips' }
  ];

  const WORLD_PLACES = [
    { name: 'New York City, NY', lat: 40.7128, lon: -74.006, type: 'culture', tags: ['culture', 'muslim', 'family'], tag: 'City & halal dining', highlights: 'Iconic skylines, Central Park, family museums, and one of the largest halal food scenes in the US.' },
    { name: 'Dallas, TX', lat: 32.7767, lon: -96.797, type: 'muslim', tags: ['muslim', 'family', 'roadtrip'], tag: 'Muslim-friendly', highlights: 'Vibrant Muslim community, abundant Zabihah halal restaurants, science museums, and spacious parks.' },
    { name: 'San Francisco, CA', lat: 37.7749, lon: -122.4194, type: 'coastal', tags: ['coastal', 'culture', 'family'], tag: 'Coastal & culture', highlights: 'Golden Gate views, bay ferries, Exploratorium for kids, and scenic Northern California drives.' },
    { name: 'Los Angeles, CA', lat: 34.0522, lon: -118.2437, type: 'family', tags: ['family', 'coastal', 'muslim'], tag: 'Family favorite', highlights: 'Sunny beaches, science centers, family attractions, and diverse halal dining across SoCal.' },
    { name: 'Chicago, IL', lat: 41.8781, lon: -87.6298, type: 'family', tags: ['family', 'muslim', 'culture', 'coastal'], tag: 'City & lakefront', highlights: 'Lakefront parks, world-class museums, riverfront walks, and a thriving halal food scene.' },
    { name: 'Atlanta, GA', lat: 33.749, lon: -84.388, type: 'family', tags: ['family', 'muslim', 'culture'], tag: 'Southern hub', highlights: 'Georgia Aquarium, Piedmont Park, welcoming masjids, and great halal dining across the metro.' },
    { name: 'Orlando, FL', lat: 28.5383, lon: -81.3792, type: 'family', tags: ['family', 'muslim', 'roadtrip'], tag: 'Family getaway', highlights: 'Top family attractions, warm weather, lakeside parks, and growing halal food options.' },
    { name: 'Houston, TX', lat: 29.7604, lon: -95.3698, type: 'muslim', tags: ['muslim', 'family', 'culture'], tag: 'Halal food hub', highlights: 'Space Center Houston, huge Muslim community, and one of America’s best halal dining cities.' },
    { name: 'Seattle, WA', lat: 47.6062, lon: -122.3321, type: 'nature', tags: ['nature', 'coastal', 'family'], tag: 'Nature & coast', highlights: 'Waterfront ferries, emerald parks, mountain views, and scenic Pacific Northwest road trips.' },
    { name: 'Miami, FL', lat: 25.7617, lon: -80.1918, type: 'coastal', tags: ['coastal', 'family', 'roadtrip'], tag: 'Sunny coast', highlights: 'Warm ocean breezes, family beaches, Everglades day trips, and scenic coastal drives.' },
    { name: 'Denver, CO', lat: 39.7392, lon: -104.9903, type: 'nature', tags: ['nature', 'roadtrip', 'family'], tag: 'Mountain gateway', highlights: 'Gateway to the Rockies, easy scenic overlooks, wildlife spots, and crisp mountain air.' },
    { name: 'Blue Ridge Parkway, NC', lat: 35.7596, lon: -82.2651, type: 'nature', tags: ['roadtrip', 'nature', 'family'], tag: 'Scenic road trip', highlights: 'Gentle mountain overlooks, picnic stops, waterfalls, and easy family-friendly trails.' }
  ];

  const state = {
    profiles: {}, activeId: null, profile: null,
    currentStep: 1, maxUnlockedStep: 1,
    route: null, routeAlternatives: [], selectedRouteIdx: 0,
    pois: [], explorePois: [], prayers: null,
    weatherDest: null, weatherMid: null, weatherNotice: '',
    startCoords: null, destinationCoords: null,
    map: null, exploreMap: null, worldMap: null,
    googleMap: null, googleDirectionsService: null, googleDirectionsRenderer: null, googleTrafficLayer: null,
    googleReady: false, googleLoading: false, googleFailed: false,
    mapEngine: 'google', exploreEngine: 'google',
    mapMarkers: [], exploreMarkers: [], routeLine: null, mapLayers: {}, mapCatFilter: 'all', routePrayerHints: [],
    isFlightTrip: false, pendingFlightData: null,
    chatHistory: [], itinerary: [], selectedWorld: null,
    autocompleteTimers: {}, overpassCache: new Map(), lastGoogleUrl: null, tripRequestId: 0,
    packingItems: []
  };

  const safeParse = (value, fallback) => { try { return JSON.parse(value) ?? fallback; } catch { return fallback; } };
  const readDB = () => safeParse(localStorage.getItem(DB_KEY), {});
  const writeDB = () => localStorage.setItem(DB_KEY, JSON.stringify(state.profiles));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const getDepartTime24 = () => {
    const raw = String($('departTime')?.value || '8:00 AM').trim();
    const m = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
    if (!m) return '08:00';
    let h = Number(m[1]), min = Number(m[2]);
    if (h > 23 || min > 59) return '08:00';
    if (m[3]) { const ap = m[3].toUpperCase(); h = (h % 12) + (ap === 'PM' ? 12 : 0); }
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };
  const fmtTime12 = (value) => {
    if (!value) return '—';
    const m = String(value).match(/(\d{1,2}):(\d{2})/);
    if (!m) return String(value);
    const h = Number(m[1]), mins = m[2], suffix = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${mins} ${suffix}`;
  };
  const toast = (msg) => { const el = $('toast'); if (!el) return; el.textContent = msg; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3200); };
  const setMessage = (id, msg, err = false) => { const el = $(id); if (!el) return; el.textContent = msg; el.style.color = err ? 'var(--danger)' : 'var(--primary)'; };
  const profileList = () => Object.values(state.profiles);
  const saveCurrent = () => { if (!state.profile) return; state.profiles[state.profile.id] = state.profile; writeDB(); };
  const fmtDuration = (seconds) => {
    const mins = Math.max(1, Math.round(seconds / 60));
    const h = Math.floor(mins / 60), m = mins % 60;
    return h > 0 ? `${h} hr ${m} min` : `${m} min`;
  };
  const fmtMilesAndKm = (meters) => {
    const km = meters / 1000;
    const mi = km * 0.621371;
    return `${Math.round(mi)} mi (${Math.round(km)} km)`;
  };
  const weatherInfo = (code) => {
    if (code === 0) return { label: 'Clear skies', emoji: '☀️', rainy: false, severe: false };
    if (code <= 3) return { label: 'Partly cloudy', emoji: '⛅', rainy: false, severe: false };
    if ([45, 48].includes(code)) return { label: 'Foggy', emoji: '🌫️', rainy: false, severe: true };
    if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return { label: 'Rain expected', emoji: '🌧️', rainy: true, severe: code >= 63 };
    if ([71, 73, 75, 85, 86].includes(code)) return { label: 'Snow', emoji: '❄️', rainy: true, severe: true };
    if ([95, 96, 99].includes(code)) return { label: 'Thunderstorms', emoji: '⛈️', rainy: true, severe: true };
    return { label: 'Variable', emoji: '🌤️', rainy: false, severe: false };
  };
  const categoryIcon = (c) => ({ masjid: '🕌', halal: '🍽️', food: '🍴', sight: '📍', family: '🌳' }[c] || '📍');

  const hashPassword = async (password, saltHex) => {
    const salt = saltHex ? Uint8Array.from(saltHex.match(/.{1,2}/g).map((x) => parseInt(x, 16))) : crypto.getRandomValues(new Uint8Array(16));
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, material, 256);
    return {
      hash: Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, '0')).join(''),
      salt: Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join('')
    };
  };

  const defaultProfile = (name, passwordHash, passwordSalt) => ({
    id: crypto.randomUUID ? crypto.randomUUID() : `p_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    name, passwordHash, passwordSalt, createdAt: new Date().toISOString(),
    preferences: {
      homeCity: '', adults: 2, children: [], accessibility: false, stroller: false,
      strictZabihah: false, pace: 'balanced', pastTrips: '', interests: ['muslim', 'family', 'nature']
    },
    settings: {
      theme: 'emerald', mode: 'light', size: 'standard',
      showActiveTrip: true, showIdeas: true, showPastTrips: true
    },
    trips: [], apiKey: '', customPacking: []
  });

  const ensureProfileShape = (p) => {
    p.preferences = p.preferences || {};
    if (!Array.isArray(p.preferences.interests)) p.preferences.interests = ['muslim', 'family', 'nature'];
    if (!Array.isArray(p.preferences.children)) p.preferences.children = [];
    p.settings = Object.assign({ theme: 'emerald', mode: 'light', size: 'standard', showActiveTrip: true, showIdeas: true, showPastTrips: true }, p.settings || {});
    if (!Array.isArray(p.trips)) p.trips = [];
    if (!Array.isArray(p.customPacking)) p.customPacking = [];
    if (typeof p.apiKey !== 'string') p.apiKey = '';
    return p;
  };

  // --- Auth & Profile Activation ---
  const renderLoginProfiles = () => {
    const profiles = profileList();
    $('profileChoices').innerHTML = profiles.length
      ? '<div class="tiny muted" style="width:100%">Saved on this device:</div>' +
        profiles.map((p) => `<button type="button" class="profile-choice" data-profile="${esc(p.id)}">${esc(p.name)}</button>`).join('')
      : '';
    document.querySelectorAll('[data-profile]').forEach((btn) => btn.addEventListener('click', () => {
      const p = state.profiles[btn.dataset.profile];
      $('profileName').value = p.name;
      $('profileName').dataset.profileId = p.id;
      document.querySelectorAll('[data-profile]').forEach((b) => b.classList.toggle('selected', b === btn));
      setMessage('loginMessage', 'Enter this profile’s local password/PIN to unlock.');
    }));
  };

  const unlock = async () => {
    const name = $('profileName').value.trim();
    const pass = $('profilePassword').value;
    const id = $('profileName').dataset.profileId;
    const p = id ? state.profiles[id] : profileList().find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!p || !p.passwordHash || (await hashPassword(pass, p.passwordSalt)).hash !== p.passwordHash) {
      return setMessage('loginMessage', 'Profile or password/PIN not recognized. Try again or create a new profile.', true);
    }
    activateProfile(p);
  };

  const create = async () => {
    const name = $('profileName').value.trim();
    const pass = $('profilePassword').value;
    if (!name) return setMessage('loginMessage', 'Please enter your first name.', true);
    if (pass.length < 4) return setMessage('loginMessage', 'Choose a local password/PIN with at least 4 characters.', true);
    if (!crypto.subtle) return setMessage('loginMessage', 'Secure hashing is unavailable in this browser.', true);
    if (profileList().some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      return setMessage('loginMessage', 'A profile with that name already exists. Select it to unlock.', true);
    }
    const cred = await hashPassword(pass);
    const p = defaultProfile(name, cred.hash, cred.salt);
    state.profiles[p.id] = p;
    writeDB();
    activateProfile(p);
  };

  const activateProfile = (profile) => {
    state.profile = ensureProfileShape(profile);
    state.activeId = profile.id;
    state.profiles[profile.id] = state.profile;
    localStorage.setItem(ACTIVE_KEY, profile.id);
    saveCurrent();

    $('loginScreen').classList.add('hidden');
    $('appShell').classList.remove('hidden');

    applySettings();
    hydrateProfileForm();
    refreshHeader();
    renderSwitcher();
    updateDashboard();
    updateAiStatusUI();
    renderInterestChips();
    renderQuickDestinations();
    renderExploreIdeaChips();
    ensurePlannerMap(); ensureExploreMap();
    updateMapsBadges();
    setStep(1);
  };

  const applySettings = () => {
    const s = state.profile.settings || {};
    document.body.dataset.theme = s.theme || 'emerald';
    document.body.dataset.mode = s.mode || 'light';
    document.body.dataset.size = s.size || 'standard';
    $('themeSelect').value = document.body.dataset.theme;
    $('modeSelect').value = document.body.dataset.mode;
    $('sizeSelect').value = document.body.dataset.size;
    $('showActiveTripOpt').checked = s.showActiveTrip !== false;
    $('showIdeasOpt').checked = s.showIdeas !== false;
    $('showPastTripsOpt').checked = s.showPastTrips !== false;
    $('currentTripSection').classList.toggle('hidden', s.showActiveTrip === false);
    $('ideasSection').classList.toggle('hidden', s.showIdeas === false);
    $('previousTripsSection').classList.toggle('hidden', s.showPastTrips === false);
  };

  const refreshHeader = () => {
    $('headerName').textContent = state.profile.name;
    $('avatar').textContent = state.profile.name.slice(0, 1).toUpperCase();
    $('welcomeTitle').textContent = `Assalamu Alaikum, ${state.profile.name}!`;
  };

  // --- Navigation & Tabs ---
  const switchTab = (tab, focus) => {
    document.querySelectorAll('.tab-panel').forEach((x) => x.classList.toggle('active', x.id === `${tab}Tab`));
    document.querySelectorAll('.nav-link').forEach((x) => {
      const active = x.dataset.tab === tab;
      x.classList.toggle('active', active);
      if (active) x.setAttribute('aria-current', 'page');
      else x.removeAttribute('aria-current');
    });
    $('customizeMenu').classList.add('hidden');
    $('switcherMenu').classList.add('hidden');
    if (tab === 'map') setTimeout(() => { ensureExploreMap(); state.exploreMap?.invalidateSize(); }, 100);
    if (tab === 'planner' && state.currentStep === 3) setTimeout(updateGoogleEmbedFrame, 80);
    if (tab === 'dashboard') updateDashboard();
    if (tab === 'profile' && focus === 'likes') setTimeout(() => $('likesHeading')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
    if (tab === 'profile' && focus === 'history') setTimeout(() => $('historyPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  const setStep = (step) => {
    const n = Number(step);
    if (n > 1 && !state.route) {
      toast('Enter your starting point and destination first.');
      return;
    }
    state.currentStep = n;
    if (n > state.maxUnlockedStep) state.maxUnlockedStep = n;
    document.querySelectorAll('.step-view').forEach((el, idx) => el.classList.toggle('active', idx + 1 === n));
    document.querySelectorAll('.step-pill').forEach((btn) => {
      const s = Number(btn.dataset.step);
      btn.classList.toggle('active', s === n);
      btn.classList.toggle('done', s < n || (s <= state.maxUnlockedStep && s !== n));
      if (s === 2) btn.disabled = !state.route;
      if (s === 3) btn.disabled = !state.route;
    });
    $('resetJourneyBtn').classList.toggle('hidden', !state.route && n === 1);
    if (n === 3) setTimeout(updateGoogleEmbedFrame, 80);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // --- Free map search + Google Maps links (no Google API key) ---
  // Photon provides search-as-you-type from OpenStreetMap data. Its public demo
  // is intended for occasional project use and has no availability guarantee.
  const PHOTON_URL = 'https://photon.komoot.io/api/';
  const geocodeCache = new Map();
  const formatPhotonFeature = (feature) => {
    const p = feature?.properties || {};
    const parts = [
      p.name,
      p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street,
      p.district || p.suburb,
      p.city || p.town || p.village,
      p.state,
      p.postcode,
      p.country
    ].filter((value, index, arr) => value && arr.indexOf(value) === index);
    return {
      title: p.name || p.street || p.city || p.town || p.village || 'Location',
      subtitle: parts.filter((part) => part !== (p.name || p.street || p.city || p.town || p.village)).join(', ') || p.country || 'OpenStreetMap location',
      full: parts.join(', '),
      lat: Number(feature.geometry.coordinates[1]),
      lon: Number(feature.geometry.coordinates[0])
    };
  };
  const photonSearch = async (query, limit = 6, signal) => {
    const key = `${query.toLocaleLowerCase()}|${limit}`;
    if (geocodeCache.has(key)) return geocodeCache.get(key);
    const url = `${PHOTON_URL}?q=${encodeURIComponent(query)}&limit=${limit}&lang=en`;
    const timeoutSignal = AbortSignal.timeout(4500);
    const requestSignal = signal && AbortSignal.any ? AbortSignal.any([signal, timeoutSignal]) : (signal || timeoutSignal);
    const response = await fetch(url, { signal: requestSignal, cache: 'default' });
    if (!response.ok) throw new Error('Location search is temporarily unavailable.');
    const data = await response.json();
    const results = (data.features || []).map(formatPhotonFeature)
      .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lon));
    if (geocodeCache.size > 120) geocodeCache.clear();
    geocodeCache.set(key, results);
    return results;
  };
  const updateMapsBadges = () => {
    const badge = $('mapsEngineBadge');
    const keyStatus = $('mapKeyStatus');
    const sub = $('mapEngineSub');
    if (badge) badge.textContent = 'Free in-site map ready';
    if (keyStatus) keyStatus.textContent = 'Map & search: OpenStreetMap · Google Maps navigation links';
    if (sub) sub.textContent = 'Interactive route map · open turn-by-turn directions in Google Maps';
  };

  // --- Dashboard ---
  const renderInterestChips = () => {
    const selected = state.profile.preferences.interests || [];
    const renderInto = (containerId) => {
      const el = $(containerId);
      if (!el) return;
      el.innerHTML = INTEREST_OPTIONS.map((opt) =>
        `<button type="button" class="chip ${selected.includes(opt.id) ? 'active' : ''}" data-interest="${opt.id}">${esc(opt.label)}</button>`
      ).join('');
      el.querySelectorAll('[data-interest]').forEach((btn) => btn.addEventListener('click', () => {
        const id = btn.dataset.interest;
        const arr = state.profile.preferences.interests || [];
        const idx = arr.indexOf(id);
        if (idx >= 0) arr.splice(idx, 1); else arr.push(id);
        state.profile.preferences.interests = arr;
        saveCurrent();
        renderInterestChips();
        updateDashboard();
      }));
    };
    renderInto('dashboardInterestChips');
    renderInto('profileInterestChips');
  };

  const renderQuickDestinations = () => {
    const el = $('quickDestChips');
    if (!el) return;
    const picks = [
      { label: 'NYC', name: 'New York City, NY', lat: 40.7128, lon: -74.006 },
      { label: 'Dallas', name: 'Dallas, TX', lat: 32.7767, lon: -96.797 },
      { label: 'San Francisco', name: 'San Francisco, CA', lat: 37.7749, lon: -122.4194 },
      { label: 'Los Angeles', name: 'Los Angeles, CA', lat: 34.0522, lon: -118.2437 },
      { label: 'Chicago', name: 'Chicago, IL', lat: 41.8781, lon: -87.6298 },
      { label: 'Atlanta', name: 'Atlanta, GA', lat: 33.749, lon: -84.388 },
      { label: 'Orlando', name: 'Orlando, FL', lat: 28.5383, lon: -81.3792 },
      { label: 'Houston', name: 'Houston, TX', lat: 29.7604, lon: -95.3698 }
    ];
    el.innerHTML = picks.map((p, i) => `<button type="button" class="chip" data-quick-dest="${i}">${esc(p.label)}</button>`).join('');
    el.querySelectorAll('[data-quick-dest]').forEach((b) => b.addEventListener('click', () => {
      const p = picks[Number(b.dataset.quickDest)];
      $('destination').value = p.name;
      $('destination').dataset.lat = p.lat;
      $('destination').dataset.lon = p.lon;
      updateStep1Preview();
      toast(`${p.name} selected as destination.`);
    }));
  };

  const getPackingProgress = (tripKey) => {
    const storageKey = `safarpilot_packing_${state.profile.id}_${tripKey || 'default'}`;
    const checked = safeParse(localStorage.getItem(storageKey), {});
    const total = state.packingItems.length || 10;
    const done = Object.values(checked).filter(Boolean).length;
    return { done: Math.min(done, total), total, pct: total ? Math.min(100, Math.round((done / total) * 100)) : 0 };
  };

  const updateDashboard = () => {
    const p = state.profile.preferences;
    const trips = state.profile.trips || [];
    const completed = trips.filter((t) => t.status === 'completed').length;
    const upcoming = trips.filter((t) => t.status !== 'completed');
    const kidsCount = (p.children || []).length;
    const familyBits = [`${p.adults || 1} adult${(p.adults || 1) === 1 ? '' : 's'}`];
    if (kidsCount) familyBits.push(`${kidsCount} ${kidsCount === 1 ? 'child' : 'children'}`);

    $('homeCityStat').textContent = p.homeCity || 'Add your home city';
    $('familySummaryStat').textContent = familyBits.join(' · ') + (p.stroller ? ' · Stroller-friendly' : '');
    $('paceStat').textContent = ({ relaxed: 'Relaxed pace', balanced: 'Balanced pace', efficient: 'Efficient pace' }[p.pace] || 'Balanced pace');
    const interestLabels = (p.interests || []).slice(0, 2).map((id) => INTEREST_OPTIONS.find((x) => x.id === id)?.label).filter(Boolean);
    $('likesSummaryStat').textContent = interestLabels.length ? interestLabels.join(', ') : 'Pick interests for ideas';
    $('tripCount').textContent = `${trips.length} ${trips.length === 1 ? 'trip' : 'trips'}`;
    $('tripBreakdownStat').textContent = trips.length ? `${upcoming.length} planned · ${completed} completed` : 'Start your first journey';

    // Current / Active Trip Card
    const activeTrip = state.route
      ? { live: true, start: $('startCity').value.trim(), destination: $('destination').value.trim(), date: $('departDate').value, distance: state.route.distance, duration: state.route.duration }
      : upcoming[0] || null;
    if (activeTrip) {
      const prog = getPackingProgress(activeTrip.id || activeTrip.destination);
      const weatherSnippet = state.weatherDest?.daily?.weather_code?.length
        ? `${weatherInfo(state.weatherDest.daily.weather_code[0]).emoji} ${weatherInfo(state.weatherDest.daily.weather_code[0]).label}`
        : 'Weather ready inside';
      $('currentTripCard').innerHTML = `
        <div class="current-trip-main">
          <span class="status-pill">${activeTrip.live ? 'In progress' : 'Upcoming saved trip'}</span>
          <div class="current-trip-route">${esc(activeTrip.start || 'Your start')} → ${esc(activeTrip.destination || 'Destination')}</div>
          <div class="current-trip-meta">
            <span>📅 ${esc(activeTrip.date || 'Date not set')}</span>
            ${activeTrip.distance ? `<span>🚗 ${esc(fmtMilesAndKm(activeTrip.distance))}</span>` : ''}
            ${activeTrip.duration ? `<span>⏱ ${esc(fmtDuration(activeTrip.duration))}</span>` : ''}
            <span>${esc(weatherSnippet)}</span>
          </div>
          <div class="mini-progress">
            <div class="tiny muted" style="margin-bottom:4px">Packing progress: ${prog.done} of ${prog.total} ready</div>
            <div class="progress-bar" style="margin:0"><div class="progress-fill" style="width:${prog.pct}%"></div></div>
          </div>
        </div>
        <div class="current-trip-actions">
          <button type="button" class="btn secondary" id="dashContinuePackingBtn">${activeTrip.live ? 'Weather & packing' : 'Open trip'}</button>
          <button type="button" class="btn primary" id="dashStartDriveBtn">${activeTrip.live ? 'Customize drive →' : 'Plan route →'}</button>
        </div>
      `;
      $('dashContinuePackingBtn').addEventListener('click', () => {
        if (activeTrip.live) { switchTab('planner'); setStep(2); }
        else { reopenTrip(activeTrip); }
      });
      $('dashStartDriveBtn').addEventListener('click', () => {
        if (activeTrip.live) { switchTab('planner'); setStep(3); }
        else { reopenTrip(activeTrip); }
      });
    } else {
      $('currentTripCard').innerHTML = `
        <div class="current-trip-main">
          <div class="current-trip-route">No active trip right now</div>
          <p class="muted tiny" style="margin:0">Search a starting point and destination to get weather, a smart packing list, prayer windows, and customizable route options.</p>
        </div>
        <div class="current-trip-actions">
          <button type="button" class="btn primary" id="dashStartNewBtn">＋ Plan a journey</button>
        </div>
      `;
      $('dashStartNewBtn').addEventListener('click', () => switchTab('planner'));
    }

    // Personalized Destination Ideas
    const likes = p.interests || [];
    const scored = WORLD_PLACES.map((place) => {
      const matches = place.tags.filter((t) => likes.includes(t));
      return { ...place, score: matches.length, matches };
    }).sort((a, b) => b.score - a.score);
    const ideas = scored.slice(0, 4);
    $('destinationIdeas').innerHTML = ideas.map((d) => {
      const reason = d.matches.length
        ? `Matches: ${d.matches.map((id) => INTEREST_OPTIONS.find((x) => x.id === id)?.label || id).slice(0, 2).join(', ')}`
        : 'Popular family pick';
      return `<article class="idea-card">
        <div class="idea-top"><span class="idea-tag">${esc(d.tag)}</span></div>
        <strong>${esc(d.name)}</strong>
        <p>${esc(d.highlights)}</p>
        <span class="idea-reason">${esc(reason)}</span>
        <button type="button" class="btn secondary small" data-idea-plan="${esc(d.name)}">Plan this trip →</button>
      </article>`;
    }).join('');
    document.querySelectorAll('[data-idea-plan]').forEach((b) => b.addEventListener('click', () => {
      $('destination').value = b.dataset.ideaPlan;
      if (!$('startCity').value && p.homeCity) $('startCity').value = p.homeCity;
      switchTab('planner');
      setStep(1);
      updateStep1Preview();
      toast(`${b.dataset.ideaPlan} added to your trip planner.`);
    }));

    // Previous Trips
    const pastEl = $('dashboardPastTrips');
    if (!trips.length) {
      pastEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1">Your saved and completed journeys will appear here after you plan a trip.</div>`;
    } else {
      pastEl.innerHTML = trips.slice(0, 3).map((t) => `
        <article class="past-trip-card">
          <div class="idea-top">
            <span class="status-pill ${t.status === 'completed' ? '' : 'warn'}">${t.status === 'completed' ? 'Completed' : 'Saved'}</span>
            <span class="tiny muted">${esc(t.date || '')}</span>
          </div>
          <strong>${esc(t.destination || 'Saved destination')}</strong>
          <div class="past-trip-meta">From ${esc(t.start || 'Start')}${t.distance ? ` · ${fmtMilesAndKm(t.distance)}` : ''}</div>
          ${t.notes ? `<div class="past-trip-note">${esc(t.notes.slice(0, 90))}${t.notes.length > 90 ? '…' : ''}</div>` : ''}
          <div class="past-trip-actions">
            <button type="button" class="btn secondary small" data-dash-reopen="${t.id}">Re-open</button>
            <button type="button" class="text-btn" data-dash-toggle-status="${t.id}">${t.status === 'completed' ? 'Mark upcoming' : 'Mark completed'}</button>
          </div>
        </article>
      `).join('');
      pastEl.querySelectorAll('[data-dash-reopen]').forEach((b) => b.addEventListener('click', () => {
        const t = state.profile.trips.find((x) => String(x.id) === b.dataset.dashReopen);
        if (t) reopenTrip(t);
      }));
      pastEl.querySelectorAll('[data-dash-toggle-status]').forEach((b) => b.addEventListener('click', () => {
        const t = state.profile.trips.find((x) => String(x.id) === b.dataset.dashToggleStatus);
        if (t) {
          t.status = t.status === 'completed' ? 'saved' : 'completed';
          saveCurrent();
          updateDashboard();
          renderTripHistory();
        }
      }));
    }
  };

  const reopenTrip = (t) => {
    $('startCity').value = t.start || '';
    $('destination').value = t.destination || '';
    if (t.date) $('departDate').value = t.date;
    switchTab('planner');
    setStep(1);
    updateStep1Preview();
    toast('Trip restored. Tap Continue to refresh weather and route options.');
  };

  // --- Profile ---
  const hydrateProfileForm = () => {
    const p = state.profile.preferences;
    $('homeCity').value = p.homeCity || '';
    $('adults').value = p.adults ?? 2;
    $('accessibility').checked = !!p.accessibility;
    $('stroller').checked = !!p.stroller;
    $('strictZabihah').checked = !!p.strictZabihah;
    $('pace').value = p.pace || 'balanced';
    $('pastTrips').value = p.pastTrips || '';
    if (!$('startCity').value && p.homeCity) $('startCity').value = p.homeCity;
    renderChildren();
    renderTripHistory();
    renderInterestChips();
  };

  const renderChildren = () => {
    const children = state.profile.preferences.children || [];
    $('childrenList').innerHTML = children.map((child, i) => `
      <article class="child-card" data-child="${i}">
        <div class="child-card-head"><strong>Child ${i + 1}</strong><button class="text-btn danger" type="button" data-remove-child="${i}">Remove</button></div>
        <div class="child-fields">
          <div><label>Name / nickname</label><input data-child-name="${i}" value="${esc(child.name || '')}" placeholder="Nickname"></div>
          <div><label>Age</label><input data-child-age="${i}" type="number" min="0" max="18" value="${esc(child.age ?? '')}" placeholder="Age"></div>
        </div>
        <label>Interests / needs</label><input data-child-needs="${i}" value="${esc(child.interests || '')}" placeholder="Playgrounds, science museums, stroller-friendly…">
      </article>
    `).join('') || '<div class="empty-state">Add children to personalize activities and packing tips.</div>';
    document.querySelectorAll('[data-remove-child]').forEach((b) => b.addEventListener('click', () => {
      state.profile.preferences.children.splice(Number(b.dataset.removeChild), 1);
      renderChildren();
    }));
  };

  const readChildren = () => Array.from(document.querySelectorAll('[data-child]')).map((card) => {
    const i = Number(card.dataset.child);
    return {
      name: card.querySelector(`[data-child-name="${i}"]`).value.trim(),
      age: card.querySelector(`[data-child-age="${i}"]`).value,
      interests: card.querySelector(`[data-child-needs="${i}"]`).value.trim()
    };
  }).filter((x) => x.name || x.age || x.interests);

  const savePreferences = () => {
    const p = state.profile.preferences;
    Object.assign(p, {
      homeCity: $('homeCity').value.trim(),
      adults: Math.max(1, Number($('adults').value) || 1),
      children: readChildren(),
      accessibility: $('accessibility').checked,
      stroller: $('stroller').checked,
      strictZabihah: $('strictZabihah').checked,
      pace: $('pace').value,
      pastTrips: $('pastTrips').value.trim()
    });
    saveCurrent();
    updateDashboard();
    if (!$('startCity').value && p.homeCity) $('startCity').value = p.homeCity;
    setMessage('profileMessage', 'Family preferences saved on this device.');
    toast('Preferences saved.');
  };

  const renderTripHistory = () => {
    const trips = state.profile?.trips || [];
    $('tripHistory').innerHTML = trips.length
      ? trips.map((t) => `
        <article class="trip-history-card">
          <strong>${esc(t.destination || 'Saved destination')} ${t.status === 'completed' ? '· Completed' : ''}</strong>
          <p>${esc(t.date || 'Date not set')} · From ${esc(t.start || 'Start')}</p>
          <label class="tiny">Family notes</label>
          <textarea rows="2" data-trip-notes="${t.id}" placeholder="What did the family enjoy?">${esc(t.notes || '')}</textarea>
          <div>
            <button type="button" class="btn secondary small" data-reopen-trip="${t.id}">Re-open</button>
            <button type="button" class="btn secondary small" data-complete-trip="${t.id}">${t.status === 'completed' ? 'Completed' : 'Mark completed'}</button>
            <button type="button" class="btn secondary small danger" data-delete-trip="${t.id}">Delete trip</button>
          </div>
        </article>
      `).join('')
      : '<div class="empty-state">Saved journeys will appear here after you save a trip.</div>';
    document.querySelectorAll('[data-reopen-trip]').forEach((b) => b.addEventListener('click', () => {
      const t = state.profile.trips.find((x) => String(x.id) === b.dataset.reopenTrip);
      if (t) reopenTrip(t);
    }));
    document.querySelectorAll('[data-trip-notes]').forEach((el) => el.addEventListener('change', () => {
      const t = state.profile.trips.find((x) => String(x.id) === el.dataset.tripNotes);
      if (t) { t.notes = el.value; saveCurrent(); updateDashboard(); }
    }));
    document.querySelectorAll('[data-complete-trip]').forEach((b) => b.addEventListener('click', () => {
      const t = state.profile.trips.find((x) => String(x.id) === b.dataset.completeTrip);
      if (t) { t.status = t.status === 'completed' ? 'saved' : 'completed'; saveCurrent(); renderTripHistory(); updateDashboard(); }
    }));
    document.querySelectorAll('[data-delete-trip]').forEach((b) => b.addEventListener('click', () => {
      const trip = state.profile.trips.find((x) => String(x.id) === b.dataset.deleteTrip);
      if (!trip || !confirm(`Delete the saved trip to ${trip.destination || 'this destination'}? This cannot be undone.`)) return;
      state.profile.trips = state.profile.trips.filter((x) => String(x.id) !== b.dataset.deleteTrip);
      saveCurrent(); renderTripHistory(); updateDashboard(); toast('Trip deleted.');
    }));
  };

  // --- Free Photon autocomplete; selected places open in Google Maps ---
  const geocode = async (query) => {
    const results = await photonSearch(query, 1);
    if (!results.length) throw new Error(`Could not find “${query}”. Choose a suggestion from the dropdown or refine the search.`);
    return { lat: results[0].lat, lon: results[0].lon, name: results[0].full || query, source: 'OpenStreetMap / Photon' };
  };

  const setupAutocomplete = (inputId, listId, badgeId) => {
    const input = $(inputId), list = $(listId);
    if (!input || !list) return;
    let sequence = 0;
    let controller = null;
    const renderHelp = (message, query = '') => {
      const googleLink = query
        ? `<a class="autocomplete-option google-lookup" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}" target="_blank" rel="noopener">Open this search in Google Maps ↗</a>`
        : '';
      list.innerHTML = `<div class="autocomplete-option autocomplete-help">${esc(message)}</div>${googleLink}<div class="autocomplete-attribution">Search powered by Photon · © OpenStreetMap contributors</div>`;
      list.classList.remove('hidden');
    };
    input.addEventListener('input', () => {
      delete input.dataset.lat;
      delete input.dataset.lon;
      const q = input.value.trim(), seq = ++sequence;
      clearTimeout(state.autocompleteTimers[inputId]);
      if (controller) controller.abort();
      if (badgeId && $(badgeId)) $(badgeId).textContent = '';
      if (q.length < 3) { list.classList.add('hidden'); return; }
      state.autocompleteTimers[inputId] = setTimeout(async () => {
        controller = new AbortController();
        try {
          const items = await photonSearch(q, 6, controller.signal);
          if (seq !== sequence) return;
          if (!items.length) { renderHelp('No matching locations found. Try a city, street, or landmark.', q); return; }
          list.innerHTML = items.map((item, i) => `<button type="button" class="autocomplete-option" data-choice="${i}"><strong>${esc(item.title)}</strong><small>${esc(item.subtitle)}</small></button>`).join('') + '<div class="autocomplete-attribution">Search powered by Photon · © OpenStreetMap contributors</div>';
          list.classList.remove('hidden');
          list.querySelectorAll('[data-choice]').forEach((button) => button.addEventListener('click', () => {
            const item = items[Number(button.dataset.choice)];
            if (!item) return;
            input.value = item.full || item.title;
            input.dataset.lat = String(item.lat);
            input.dataset.lon = String(item.lon);
            list.classList.add('hidden');
            if (badgeId && $(badgeId)) $(badgeId).textContent = 'Location selected';
            if (inputId === 'homeCity' && !$('startCity').value) {
              $('startCity').value = input.value;
              $('startCity').dataset.lat = input.dataset.lat;
              $('startCity').dataset.lon = input.dataset.lon;
            }
            if (inputId === 'startCity' || inputId === 'destination') updateStep1Preview();
            if (inputId === 'explorePlace') { ensureExploreMap(); state.exploreMap?.setView([item.lat, item.lon], 13); $('exploreMapTitle').textContent = item.title; $('exploreGoogleLink').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.full || item.title)}`; }
          }));
        } catch (error) {
          if (error.name === 'AbortError' || seq !== sequence) return;
          renderHelp('Location suggestions are temporarily unavailable. You can still open the search in Google Maps.', q);
        }
      }, 280);
    });
    input.addEventListener('blur', () => setTimeout(() => list.classList.add('hidden'), 180));
    input.addEventListener('focus', () => {
      if (input.value.trim().length >= 3 && !input.dataset.lat) input.dispatchEvent(new Event('input'));
    });
  };

  const updateStep1Preview = () => {
    const start = $('startCity').value.trim();
    const dest = $('destination').value.trim();
    const box = $('step1MapPreview');
    if (!box) return;
    if (!start && !dest) {
      box.innerHTML = `<div class="empty-map-note"><span class="empty-map-icon">🗺️</span><strong>Search a starting point and destination</strong><p class="tiny muted">We’ll preview your route, check the forecast along the way, and build your packing list next.</p><button type="button" class="text-btn" id="openGoogleSearchHint">Search addresses on Google Maps ↗</button></div>`;
      $('openGoogleSearchHint')?.addEventListener('click', () => window.open('https://www.google.com/maps', '_blank', 'noopener'));
      return;
    }
    const query = dest || start;
    const embedSrc = start && dest
      ? `https://maps.google.com/maps?saddr=${encodeURIComponent(start)}&daddr=${encodeURIComponent(dest)}&output=embed`
      : `https://maps.google.com/maps?q=${encodeURIComponent(query)}&output=embed`;
    box.innerHTML = `<iframe title="Google Maps preview" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${embedSrc}"></iframe>`;
  };

  // --- Google Maps embeds (no alternate interactive map engine) ---
  const initMap = () => {};

  const updateMapLegendCounts = () => {
    const counts = { all: state.pois.length, masjid: 0, halal: 0, sight: 0, family: 0 };
    state.pois.forEach((p) => { if (counts[p.category] != null) counts[p.category]++; });
    if ($('cntAll')) $('cntAll').textContent = counts.all;
    if ($('cntMasjid')) $('cntMasjid').textContent = counts.masjid;
    if ($('cntHalal')) $('cntHalal').textContent = counts.halal;
    if ($('cntSight')) $('cntSight').textContent = counts.sight;
    if ($('cntFamily')) $('cntFamily').textContent = counts.family;

    const hint = $('mapNoPinsHint');
    if (hint) {
      const dest = $('destination').value.trim();
      hint.classList.toggle('hidden', state.pois.length > 0 || !state.route);
      if (dest) {
        $('mapFindMasjidsLink').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`masjid near ${dest}`)}`;
        $('mapFindHalalLink').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`halal food near ${dest}`)}`;
      }
    }
  };

  const drawRouteOnLeaflet = () => updateMapLegendCounts();

  const renderGoogleLiveRoute = () => updateGoogleEmbedFrame();

  const updateGoogleEmbedFrame = () => {
    // Keep an in-page interactive map so category markers and popups work without a paid Google key.
    ensurePlannerMap();
    if (!state.route || !state.startCoords || !state.destinationCoords) {
      state.map?.setView([39.5, -98.35], 4);
      return;
    }
    const activeRoute = state.selectedRouteIdx === 1 && state.routeAlternatives[1]
      ? state.routeAlternatives[1]
      : state.route;
    const coords = activeRoute.geometry?.coordinates || [];
    if (coords.length && window.L) {
      const latlngs = coords.map(([lon, lat]) => [lat, lon]);
      if (state.routeLine) state.map.removeLayer(state.routeLine);
      state.routeLine = L.polyline(latlngs, { color: '#2779c7', weight: 5, opacity: .85 }).addTo(state.map);
      state.map.fitBounds(state.routeLine.getBounds(), { padding: [28, 28] });
    } else state.map.fitBounds([[state.startCoords.lat, state.startCoords.lon], [state.destinationCoords.lat, state.destinationCoords.lon]], { padding: [28, 28] });
    renderMapMarkers('planner');
    setTimeout(() => state.map?.invalidateSize(), 60);
  };

  const setTripMapView = (useGoogle) => {
    $('map')?.classList.toggle('hidden', useGoogle);
    $('googleEmbedWrap')?.classList.toggle('hidden', !useGoogle);
    $('tripInteractiveMapBtn')?.classList.toggle('active', !useGoogle);
    $('tripGoogleMapBtn')?.classList.toggle('active', useGoogle);
    $('tripInteractiveMapBtn')?.setAttribute('aria-pressed', String(!useGoogle));
    $('tripGoogleMapBtn')?.setAttribute('aria-pressed', String(useGoogle));
    if (!useGoogle) {
      setTimeout(() => state.map?.invalidateSize(), 60);
      return;
    }
    const start = $('startCity').value.trim();
    const dest = $('destination').value.trim();
    if (!start || !dest) return;
    const src = new URL('https://maps.google.com/maps');
    src.searchParams.set('saddr', start);
    src.searchParams.set('daddr', dest);
    src.searchParams.set('output', 'embed');
    const flags = getGoogleDirFlags();
    if (flags) src.searchParams.set('dirflg', flags);
    $('googleMapIframe').src = src.toString();
  };

  const setExploreMapView = (useGoogle) => {
    $('exploreMap')?.classList.toggle('hidden', useGoogle);
    $('exploreGoogleEmbedWrap')?.classList.toggle('hidden', !useGoogle);
    $('exploreInteractiveMapBtn')?.classList.toggle('active', !useGoogle);
    $('exploreGoogleMapBtn')?.classList.toggle('active', useGoogle);
    $('exploreInteractiveMapBtn')?.setAttribute('aria-pressed', String(!useGoogle));
    $('exploreGoogleMapBtn')?.setAttribute('aria-pressed', String(useGoogle));
    if (!useGoogle) {
      setTimeout(() => state.exploreMap?.invalidateSize(), 60);
      return;
    }
    const place = $('explorePlace').value.trim();
    if (place) $('exploreGoogleIframe').src = `https://maps.google.com/maps?q=${encodeURIComponent(place)}&output=embed`;
  };

  const setMapEngine = () => { state.mapEngine = 'google'; updateGoogleEmbedFrame(); updateMapsBadges(); };

  // --- Data Fetchers (OSRM, Overpass, Open-Meteo, Aladhan) ---
  const ALCOHOL_NAME_RE = /\b(bar|pub|tavern|brewery|brewhouse|taproom|wine|winery|cocktail|lounge|liquor|saloon|alehouse|nightclub|beer|spirits|izakaya|distillery)\b/i;

  const getOverpass = async (lat, lon, radius = 25000) => {
    const cacheKey = `${lat.toFixed(3)}:${lon.toFixed(3)}:${radius}`;
    const cached = state.overpassCache.get(cacheKey);
    if (cached && Date.now() - cached.time < 15 * 60 * 1000) return cached.data;

    // Separate output limits stop popular sightseeing data from crowding out
    // masjids and halal-tagged restaurants in the same Overpass response.
    const around = `around:${radius},${lat},${lon}`;
    const query = `[out:json][timeout:12];
      (nwr(${around})[amenity=place_of_worship][religion~"^(muslim|islam)$",i];
       nwr(${around})[amenity=place_of_worship][name~"mosque|masjid|musalla|musallah|islamic center|islamic centre",i];
       nwr(${around})[building=mosque];
       nwr(${around})[building=religious][name~"mosque|masjid|islamic",i];
       nwr(${around})[amenity=community_centre][name~"islamic|masjid|muslim",i];);
      out center tags 180;
      (nwr(${around})[amenity~"^(restaurant|fast_food|cafe|food_court)$"]["diet:halal"~"^(yes|only)$",i];
       nwr(${around})[amenity~"^(restaurant|fast_food|cafe|food_court)$"][cuisine~"halal",i];
       nwr(${around})[amenity~"^(restaurant|fast_food|cafe|food_court)$"][halal=yes];
       nwr(${around})[amenity~"^(restaurant|fast_food|cafe|food_court)$"][name~"halal",i];
       nwr(${around})[amenity~"^(restaurant|fast_food|cafe|food_court)$"][cuisine~"middle_eastern|lebanese|persian|iranian|pakistani|afghan|bangladeshi|indian|turkish|somali|arab|yemeni|moroccan|egyptian|syrian|iraqi|kurdish|levantine",i];);
      out center tags 180;
      (nwr(${around})[tourism~"^(museum|attraction|zoo|viewpoint|aquarium|theme_park)$"];
       nwr(${around})[amenity=museum];);
      out center tags 55;`;
    let data;
    const endpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter',
      'https://overpass.private.coffee/api/interpreter'
    ];
    for (const endpoint of endpoints) {
      try {
        $('mapLoading')?.classList.remove('hidden');
        $('mapLoadingExplore')?.classList.remove('hidden');
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: 'data=' + encodeURIComponent(query),
          signal: AbortSignal.timeout(12500)
        });
        if (r.ok) { data = await r.json(); break; }
      } catch { /* try another community-run Overpass instance */ }
    }
    $('mapLoading')?.classList.add('hidden');
    $('mapLoadingExplore')?.classList.add('hidden');
    if (!data) return [];

    const result = [];
    const seen = new Set();
    for (const el of data.elements || []) {
      const t = el.tags || {}, plat = el.lat ?? el.center?.lat, plon = el.lon ?? el.center?.lon;
      if (plat == null || plon == null) continue;
      const amenity = t.amenity || '', tourism = t.tourism || '';
      const rawName = t.name || t['name:en'] || '';
      let category = '', label = '', icon = '';
      if (amenity === 'place_of_worship' || t.building === 'mosque' || (t.building === 'religious' && /mosque|masjid|islamic/i.test(rawName))) {
        if (!(t.religion === 'muslim' || t.religion === 'islam' || t.building === 'mosque' || /mosque|masjid|musalla|musallah|islamic/i.test(rawName))) continue;
        category = 'masjid'; label = 'Masjid / prayer'; icon = '🕌';
      } else if (amenity === 'community_centre' && /islamic|masjid|muslim/i.test(rawName)) {
        category = 'masjid'; label = 'Islamic center / prayer facility'; icon = '🕌';
      } else if (['restaurant', 'fast_food', 'cafe', 'food_court'].includes(amenity)) {
        const cuisine = String(t.cuisine || '').toLowerCase();
        const strictHalal = /^(yes|only)$/i.test(t['diet:halal'] || t.diet_halal || '') || t.halal === 'yes' || cuisine.includes('halal') || /halal/i.test(rawName);
        const cuisineLead = /middle_eastern|lebanese|persian|iranian|pakistani|afghan|bangladeshi|indian|turkish|somali|arab|yemeni|moroccan|egyptian|syrian|iraqi|kurdish|levantine/.test(cuisine);
        const alcohol = t.bar === 'yes' || t['drink:alcohol'] === 'yes' || ALCOHOL_NAME_RE.test(rawName);
        if ((!strictHalal && !cuisineLead) || alcohol) continue;
        category = 'halal';
        label = strictHalal ? 'Halal-tagged · confirm with venue' : 'Potential halal option · status unverified';
        icon = '🍽️';
      } else if (tourism || amenity === 'museum') {
        category = 'sight'; label = 'Museum / point of interest'; icon = '🏛️';
      } else continue;

      const name = rawName || (category === 'masjid' ? 'Masjid (unnamed on map)' : category === 'halal' ? 'Restaurant (unnamed on map)' : 'Point of interest');
      const address = [
        t['addr:housenumber'], t['addr:street'], t['addr:unit'], t['addr:suburb'],
        t['addr:city'] || t['addr:town'] || t['addr:village'], t['addr:state'], t['addr:postcode']
      ].filter(Boolean).join(' ');
      const id = `${el.type}/${el.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      result.push({
        id, name, category, categoryLabel: label, icon,
        lat: Number(plat), lon: Number(plon), address,
        phone: t.phone || t['contact:phone'] || '',
        website: t.website || t['contact:website'] || '',
        halalVerifiedTag: category === 'halal' && label.startsWith('Halal-tagged'),
        tags: t
      });
    }
    const categoryRank = (p) => p.category === 'sight' ? 1 : 0;
    result.sort((a, b) => categoryRank(a) - categoryRank(b) || haversineMeters(a, { lat, lon }) - haversineMeters(b, { lat, lon }));
    state.overpassCache.set(cacheKey, { time: Date.now(), data: result });
    return result;
  };

  const getRoute = async (start, dest) => {
    const url = `https://router.project-osrm.org/route/v1/driving/${start.lon},${start.lat};${dest.lon},${dest.lat}?overview=simplified&geometries=geojson&alternatives=true&steps=false`;
    const r = await fetch(url, { signal: AbortSignal.timeout(3500) });
    if (!r.ok) throw new Error('Driving route service is unavailable right now.');
    const data = await r.json();
    if (data.code !== 'Ok' || !data.routes?.length) throw new Error('No driving route found between those two US locations.');
    return data.routes;
  };

  const getPrayerTimes = async (coords, date) => {
    const stamp = Math.floor(new Date(`${date || new Date().toISOString().slice(0, 10)}T12:00:00`).getTime() / 1000);
    const r = await fetch(`https://api.aladhan.com/v1/timings/${stamp}?latitude=${coords.lat}&longitude=${coords.lon}&method=2`, { signal: AbortSignal.timeout(3500) });
    if (!r.ok) throw new Error('Prayer times unavailable.');
    const d = await r.json();
    if (d.code !== 200) throw new Error('Prayer times unavailable.');
    return { ...d.data.timings, _timezone: d.data.meta?.timezone || '' };
  };

  const getWeather = async (coords, date) => {
    const start = date || new Date().toISOString().slice(0, 10);
    const trip = new Date(`${start}T12:00:00`), today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.floor((trip.getTime() - today.getTime()) / 86400000);
    if (!Number.isFinite(days) || days < 0 || days > 15) {
      return { fallback: true, reason: 'Live forecast unavailable for distant dates — using seasonal packing & planning defaults' };
    }
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(coords.lat)}&longitude=${encodeURIComponent(coords.lon)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(start)}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
      if (!response.ok) throw new Error('Forecast request failed');
      const data = await response.json();
      if (data.error || !data.daily?.time?.length) throw new Error('Forecast unavailable');
      return data;
    } catch {
      return { fallback: true, reason: 'Live forecast unavailable for distant dates — using seasonal packing & planning defaults' };
    }
  };

  // --- Weather & Smart Packing ---
  const renderStep2Weather = () => {
    const dest = state.weatherDest;
    const mid = state.weatherMid;
    const fallbackEl = $('weatherFallback');
    const grid = $('step2WeatherCards');
    const adviceEl = $('weatherAdviceBox');

    const isFallback = (!dest || dest.fallback) && (!mid || mid.fallback);
    if (isFallback) {
      fallbackEl.hidden = false;
      fallbackEl.textContent = dest?.reason || 'Live forecast unavailable — using seasonal packing & planning defaults.';
      grid.innerHTML = `
        <div class="weather-tile"><div class="weather-tile-head"><strong>Destination</strong><span class="weather-emoji">🌤️</span></div><div class="weather-temp">Seasonal</div><div class="weather-meta">Pack modest breathable layers + a light rain shell just in case.</div></div>
        <div class="weather-tile"><div class="weather-tile-head"><strong>Along your route</strong><span class="weather-emoji">🛣️</span></div><div class="weather-temp">Check live</div><div class="weather-meta">Recheck forecast within 24–48 hours of leaving.</div></div>
      `;
      adviceEl.classList.add('hidden');
      $('weatherSummary').textContent = fallbackEl.textContent;
      return;
    }

    fallbackEl.hidden = true;
    const tile = (title, data) => {
      if (!data || data.fallback || !data.daily?.time?.length) {
        return `<div class="weather-tile"><div class="weather-tile-head"><strong>${esc(title)}</strong><span class="weather-emoji">🌤️</span></div><div class="weather-temp">Mild</div><div class="weather-meta">Forecast unavailable for this point</div></div>`;
      }
      const code = data.daily.weather_code[0];
      const hi = Math.round(data.daily.temperature_2m_max[0]);
      const lo = Math.round(data.daily.temperature_2m_min[0]);
      const rain = data.daily.precipitation_probability_max[0] ?? 0;
      const info = weatherInfo(code);
      return `<div class="weather-tile">
        <div class="weather-tile-head"><strong>${esc(title)}</strong><span class="weather-emoji">${info.emoji}</span></div>
        <div class="weather-temp">${hi}° / ${lo}°F</div>
        <div class="weather-meta">${info.label} · ${rain}% precip chance</div>
      </div>`;
    };
    grid.innerHTML = mid ? tile('Destination', dest) + tile('Route midpoint', mid) : tile('Destination forecast', dest);

    const destCode = dest?.daily?.weather_code?.[0] ?? 0;
    const midCode = mid?.daily?.weather_code?.[0] ?? 0;
    const destRain = dest?.daily?.precipitation_probability_max?.[0] ?? 0;
    const destHi = dest?.daily?.temperature_2m_max?.[0] ?? 72;
    const destLo = dest?.daily?.temperature_2m_min?.[0] ?? 55;
    const advice = [];
    if (weatherInfo(destCode).rainy || weatherInfo(midCode).rainy || destRain >= 40) {
      advice.push('Rain or wet roads are likely — consider leaving slightly earlier, packing waterproof outerwear, and keeping “Avoid bad weather” turned on in Step 3.');
    }
    if (destHi >= 82) advice.push('Warm temperatures ahead — pack extra water bottles, breathable modest wear, and sun protection.');
    if (destLo <= 45) advice.push('Cooler temperatures expected — bring warm layers and a travel blanket for the car.');
    if (!advice.length) advice.push('Looks like pleasant travel weather! Keep light layers handy for prayer stops and indoor stops.');

    adviceEl.textContent = advice.join(' ');
    adviceEl.classList.remove('hidden');
    $('weatherSummary').textContent = `${$('destination').value || 'Destination'}: ${weatherInfo(destCode).label}, ${Math.round(destLo)}–${Math.round(destHi)}°F, ${destRain}% rain chance.`;
  };

  const buildPackingItems = () => {
    const p = state.profile.preferences;
    const d = state.weatherDest?.daily;
    const hi = d?.temperature_2m_max?.[0] ?? 70;
    const lo = d?.temperature_2m_min?.[0] ?? 52;
    const rain = (d?.precipitation_probability_max?.[0] ?? 0) >= 35 || weatherInfo(d?.weather_code?.[0] ?? 0).rainy;

    const groups = [
      { title: 'Prayer & essentials', items: ['Travel prayer mats', 'Wudu-friendly slip-on shoes', 'Qibla / prayer time plan', 'Refillable water bottles'] },
      { title: 'Weather & clothing', items: ['Modest layers for changing temps'] },
      { title: 'Road trip & comfort', items: ['Phone chargers & car mount', 'First-aid kit & medications', 'Wet wipes, tissues & sanitizer', 'Emergency roadside kit & flashlight'] }
    ];
    if (rain) groups[1].items.unshift('Rain jackets & compact umbrellas', 'Extra dry socks');
    if (hi >= 80) groups[1].items.unshift('Sun hats, sunglasses & sunscreen', 'Cooling towel / breathable fabrics');
    if (lo <= 48) groups[1].items.unshift('Warm jackets & light gloves', 'Car travel blanket');
    if ((p.children || []).length > 0) {
      groups.push({ title: 'Kids & family', items: ['Travel snacks & spill-proof cups', 'Quiet car activities / books', 'Spare change of clothes for kids'] });
    }
    if (p.stroller) groups[groups.length - 1].items.push('Compact stroller & rain cover');
    if (state.profile.customPacking?.length) {
      groups.push({ title: 'Your custom items', items: [...state.profile.customPacking] });
    }
    state.packingItems = groups.flatMap((g) => g.items);
    return groups;
  };

  const renderPackingList = () => {
    const groups = buildPackingItems();
    const tripKey = $('destination').value.trim() || 'default';
    const key = `safarpilot_packing_${state.profile.id}_${tripKey}`;
    const checked = safeParse(localStorage.getItem(key), {});

    const renderHtml = (categorized) => groups.map((g) =>
      (categorized ? `<div class="packing-group-title">${esc(g.title)}</div>` : '') +
      g.items.map((label) => `
        <label class="packing-item ${checked[label] ? 'checked' : ''}">
          <input type="checkbox" data-pack="${esc(label)}" ${checked[label] ? 'checked' : ''}>
          <span>${esc(label)}</span>
        </label>
      `).join('')
    ).join('');

    if ($('step2PackingList')) $('step2PackingList').innerHTML = renderHtml(true);
    if ($('packingList')) $('packingList').innerHTML = renderHtml(false);

    const updateProgress = () => {
      const done = state.packingItems.filter((item) => checked[item]).length;
      const total = state.packingItems.length;
      const pct = total ? Math.round((done / total) * 100) : 0;
      if ($('packingProgressText')) $('packingProgressText').textContent = `${done} of ${total} packed`;
      if ($('packingProgressBar')) $('packingProgressBar').style.width = `${pct}%`;
    };
    updateProgress();

    document.querySelectorAll('[data-pack]').forEach((cb) => cb.addEventListener('change', () => {
      checked[cb.dataset.pack] = cb.checked;
      localStorage.setItem(key, JSON.stringify(checked));
      document.querySelectorAll(`[data-pack="${CSS.escape(cb.dataset.pack)}"]`).forEach((other) => {
        other.checked = cb.checked;
        other.closest('.packing-item')?.classList.toggle('checked', cb.checked);
      });
      updateProgress();
    }));
  };

  // --- POIs, Prayers & Itinerary ---
  const googlePlaceUrl = (p) => {
    const query = p.address ? `${p.name}, ${p.address}` : `${p.name} ${p.lat},${p.lon}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  };

  const renderPois = (list, target = 'poiList') => {
    const el = $(target);
    if (!el) return;
    if (!list.length) { el.innerHTML = '<div class="empty-state">No matching mapped places were returned for this area yet. Try a nearby town or explore again in a moment; public map coverage varies.</div>'; if (target === 'poiList') renderMapMarkers('planner'); if (target === 'explorePoiList') renderMapMarkers('explore'); return; }
    el.innerHTML = list.slice(0, 62).map((p) => `
      <article class="poi-item">
        <span class="poi-type">${categoryIcon(p.category)}</span>
        <div>
          <strong>${esc(p.name)}</strong>
          <small>${esc(p.categoryLabel)}${p.address ? ' · ' + esc(p.address) : ''}</small>
          ${p.distanceLabel ? `<small>${esc(p.distanceLabel)}</small>` : ''}
          ${p.prayerHint ? `<small class="prayer-hint">${esc(p.prayerHint)}</small>` : ''}
          <small>${p.category === 'halal' ? (p.halalVerifiedTag ? 'Map data marks this venue as halal; confirm preparation and certification directly.' : 'Cuisine suggests this may be a suitable lead, but halal status is unverified. Call before visiting.') : p.category === 'masjid' ? 'Confirm prayer timetable and wudu access before arriving.' : 'Verify opening hours before driving.'}</small>
          ${p.phone ? `<small>${esc(p.phone)}</small>` : ''}
          <a href="${googlePlaceUrl(p)}" target="_blank" rel="noopener">Google Maps ↗</a>
        </div>
      </article>`).join('');
    if (target === 'poiList') renderMapMarkers('planner');
    if (target === 'explorePoiList') renderMapMarkers('explore');
  };

  const mapIcon = (category) => {
    const colors = { masjid: '#168b68', halal: '#c48b32', family: '#9b64b5', sight: '#4c7ec4' };
    return L.divIcon({ className: 'safar-marker-wrap', html: `<span class="safar-marker" style="background:${colors[category] || '#4c7ec4'}"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] });
  };
  const ensurePlannerMap = () => {
    if (!window.L || !$('map') || state.map) return;
    state.map = L.map('map', { scrollWheelZoom: true }).setView([39.5, -98.35], 4);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(state.map);
  };
  const ensureExploreMap = () => {
    if (!window.L || !$('exploreMap') || state.exploreMap) return;
    state.exploreMap = L.map('exploreMap', { scrollWheelZoom: true }).setView([39.5, -98.35], 4);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(state.exploreMap);
  };
  const renderMapMarkers = (which) => {
    if (!window.L) return;
    const isExplore = which === 'explore';
    const map = isExplore ? state.exploreMap : state.map;
    if (!map) return;
    const old = isExplore ? state.exploreMarkers : state.mapMarkers;
    old.forEach((m) => map.removeLayer(m)); old.length = 0;
    const source = isExplore ? (state.explorePois || []) : (state.pois || []);
    const filtered = isExplore ? source.filter((p) => $('poiFilter').value === 'all' || p.category === $('poiFilter').value) : source.filter((p) => state.mapCatFilter === 'all' || p.category === state.mapCatFilter);
    filtered.forEach((p) => {
      const marker = L.marker([p.lat, p.lon], { icon: mapIcon(p.category) }).addTo(map);
      marker.bindPopup(`<strong>${esc(p.name)}</strong><br>${esc(p.categoryLabel)}${p.distanceLabel ? `<br>${esc(p.distanceLabel)}` : ''}${p.prayerHint ? `<br>${esc(p.prayerHint)}` : ''}<br><a target="_blank" rel="noopener" href="${googlePlaceUrl(p)}">Open in Google Maps ↗</a>`);
      old.push(marker);
    });
  };

  const renderPrayer = (times, date, driveStart, driveEnd) => {
    const keys = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const toMin = (v) => { const m = String(v || '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const startMin = driveStart.getHours() * 60 + driveStart.getMinutes();
    const endMin = startMin + Math.round((driveEnd - driveStart) / 60000);
    $('prayerTimeline').innerHTML = keys.map((k, i) => {
      const at = toMin(times[k]), next = i < keys.length - 1 ? toMin(times[keys[i + 1]]) : null;
      const winEnd = next === null ? at + 90 : next;
      const overlaps = k !== 'Sunrise' && at !== null && at < endMin && winEnd > startMin;
      return `<div class="timeline-item prayer ${overlaps ? 'overlap' : ''}">
        <small>${k === 'Sunrise' ? 'Sunrise' : k}</small>
        <strong>${esc(fmtTime12(times[k]))}</strong>
        <small>${overlaps ? 'During drive window' : esc(date)}</small>
      </div>`;
    }).join('');
    $('prayerDateLabel').textContent = `Local destination times · ${date}`;
  };

  const getRouteModifier = () => {
    let mult = 1;
    const notes = [];
    if ($('avoidTraffic').checked) { mult *= 1.12; notes.push('traffic buffer'); }
    if ($('avoidWeather').checked && weatherInfo(state.weatherDest?.daily?.weather_code?.[0] ?? 0).rainy) {
      mult *= 1.15; notes.push('safer weather pace');
    }
    if ($('avoidHighways').checked) { mult *= 1.24; notes.push('avoiding highways'); }
    if ($('avoidTolls').checked) notes.push('avoiding tolls');
    if ($('avoidFerries').checked) notes.push('avoiding ferries');
    return { mult, notes };
  };

  const getGoogleDirFlags = () => {
    let f = '';
    if ($('avoidHighways').checked) f += 'h';
    if ($('avoidTolls').checked) f += 't';
    if ($('avoidFerries').checked) f += 'f';
    return f;
  };

  const updateGoogleMapsUrl = () => {
    const start = $('startCity').value.trim();
    const dest = $('destination').value.trim();
    if (!start || !dest) return;
    if (state.isFlightTrip) {
      state.lastGoogleUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dest)}`;
      $('googleMapsBtn').disabled = false;
      return;
    }
    const url = new URL('https://www.google.com/maps/dir/');
    url.searchParams.set('api', '1');
    url.searchParams.set('origin', start);
    url.searchParams.set('destination', dest);
    url.searchParams.set('travelmode', 'driving');
    const dirflg = getGoogleDirFlags();
    if (dirflg) url.searchParams.set('dirflg', dirflg);
    if ($('includePrayerStops').checked && state.itinerary[0]?.items) {
      const waypoints = state.itinerary[0].items.filter((x) => x.selected && ['masjid', 'halal'].includes(x.selected.category)).slice(0, 3).map((x) => `${x.selected.name}${x.selected.address ? ', ' + x.selected.address : ` ${x.selected.lat},${x.selected.lon}`}`);
      if (waypoints.length) url.searchParams.set('waypoints', waypoints.join('|'));
    }
    state.lastGoogleUrl = url.toString();
    $('googleMapsBtn').disabled = false;
  };

  const renderRouteOptions = () => {
    const alts = state.routeAlternatives.length ? state.routeAlternatives : (state.route ? [state.route] : []);
    const { mult, notes } = getRouteModifier();
    const hasBadWeather = weatherInfo(state.weatherDest?.daily?.weather_code?.[0] ?? 0).rainy || weatherInfo(state.weatherMid?.daily?.weather_code?.[0] ?? 0).rainy;
    const hasAlternate = Boolean(alts[1]);

    const options = [
      { idx: 0, title: 'Fastest route', desc: 'Most direct driving corridor', dur: alts[0].duration * mult, dist: alts[0].distance },
      { idx: hasAlternate ? 1 : 0, title: hasBadWeather ? 'Weather-safer route' : 'Alternate route', desc: hasBadWeather ? 'Allows gentler speed & fewer wet-road surprises' : 'Alternative highway/scenic option', dur: (alts[1]?.duration || alts[0].duration * 1.09) * mult, dist: alts[1]?.distance || alts[0].distance * 1.06 },
      { idx: 0, title: 'Prayer & halal breaks', desc: 'Adds time for masjid, halal meal & family breaks', dur: alts[0].duration * mult + 40 * 60, dist: alts[0].distance }
    ];

    $('routeOptionsList').innerHTML = options.map((opt, i) => `
      <button type="button" class="route-option-card ${i === state.selectedRouteIdx ? 'selected' : ''}" data-route-opt="${i}">
        <div class="route-option-head">
          <strong>${esc(opt.title)}</strong>
          <span class="route-option-eta">${fmtDuration(opt.dur)}</span>
        </div>
        <div class="route-option-meta">${fmtMilesAndKm(opt.dist)} · ${esc(opt.desc)}</div>
      </button>
    `).join('');

    document.querySelectorAll('[data-route-opt]').forEach((b) => b.addEventListener('click', () => {
      state.selectedRouteIdx = Number(b.dataset.routeOpt);
      renderRouteOptions();
      updateRouteSummaryAndItinerary();
      updateGoogleEmbedFrame();
    }));

    $('routePrefNote').textContent = notes.length
      ? `Adjusted for: ${notes.join(', ')}. Preferences are also passed to Google Maps.`
      : 'Standard fastest route selected.';
  };

  const makeItinerary = (route, pois, prayers, departAt, durationSeconds) => {
    const start = new Date(departAt);
    const end = new Date(start.getTime() + durationSeconds * 1000);
    const candidates = pois.filter((p) => ['masjid', 'halal', 'family', 'sight'].includes(p.category));
    const chosen = [];
    const add = (cat, label, time) => {
      const options = candidates.filter((p) => p.category === cat && !chosen.some((x) => x.id === p.id)).slice(0, 3);
      if (options.length) { chosen.push(options[0]); return { label, time, selected: options[0], options }; }
      return null;
    };
    const items = [{ label: 'Depart', time: start.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }), selected: null, options: [] }];
    const firstPrayer = ['Dhuhr', 'Asr', 'Maghrib'].find((k) => prayers[k]);
    if (firstPrayer) items.push({ label: `Prayer window · ${firstPrayer}`, time: fmtTime12(prayers[firstPrayer]), selected: null, options: [] });
    if ($('includePrayerStops').checked) {
      const masjid = add('masjid', 'Masjid / prayer stop', 'Along route');
      if (masjid) items.push(masjid);
      const food = add('halal', 'Halal food stop', 'Meal break');
      if (food) items.push(food);
    }
    const act = add('sight', 'Optional museum / point of interest', 'Optional · near destination');
    if (act) items.push(act);
    const actualDestination = $('destination').value.trim();
    items.push({ label: 'Planned destination', time: end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true }), destination: actualDestination, selected: null, options: [] });
    return [{ day: 1, date: departAt.slice(0, 10), items }];
  };

  const renderItinerary = () => {
    if (!state.itinerary.length) { $('itinerary').innerHTML = '<div class="empty-state">No itinerary generated yet.</div>'; return; }
    $('itinerary').innerHTML = state.itinerary.map((day) => `
      <div class="itinerary-day">
        <strong>${esc(day.date)}</strong>
        ${day.items.map((item, i) => `
          <div class="itinerary-stop">
            <span class="stop-time">${esc(item.time)}</span>
            <div class="stop-main">
              <strong>${esc(item.label)}</strong>
              ${item.selected ? `<div class="tiny muted">${esc(item.selected.name)}</div><a class="google-stop" target="_blank" rel="noopener" href="${googlePlaceUrl(item.selected)}">Open in Google Maps ↗</a>` : ''}
              ${item.destination ? `<div class="tiny muted">${esc(item.destination)}</div><a class="google-stop" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.destination)}">Open planned destination in Google Maps ↗</a>` : ''}
              ${item.options?.length > 1 ? `<select class="swap-select" data-day="${day.day}" data-item="${i}">${item.options.map((p) => `<option value="${esc(p.id)}" ${p.id === item.selected.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
    `).join('');
    document.querySelectorAll('.swap-select').forEach((sel) => sel.addEventListener('change', () => {
      const d = state.itinerary.find((x) => x.day === Number(sel.dataset.day));
      const item = d.items[Number(sel.dataset.item)];
      item.selected = item.options.find((p) => p.id === sel.value);
      renderItinerary();
      updateGoogleMapsUrl();
    }));
  };

  const updateRouteSummaryAndItinerary = () => {
    if (!state.route) return;
    const { mult } = getRouteModifier();
    const extraBreak = state.selectedRouteIdx === 2 ? 40 * 60 : 0;
    const alt = state.selectedRouteIdx === 1 && state.routeAlternatives[1] ? state.routeAlternatives[1] : state.route;
    const eta = alt.duration * mult + extraBreak;
    const date = $('departDate').value || new Date().toISOString().slice(0, 10);
    const depart = `${date}T${getDepartTime24()}`;
    const arrival = new Date(new Date(depart).getTime() + eta * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });

    $('routeSummary').innerHTML = `
      <div class="stat-grid" style="margin:0;grid-template-columns:repeat(3,1fr)">
        <div><small class="muted">Distance</small><strong>${fmtMilesAndKm(alt.distance)}</strong></div>
        <div><small class="muted">Estimated drive</small><strong>${fmtDuration(eta)}</strong></div>
        <div><small class="muted">Estimated arrival</small><strong>${esc(arrival)}</strong></div>
      </div>
    `;
    state.itinerary = makeItinerary(alt, state.pois, state.prayers || {}, depart, eta);
    renderItinerary();
    if (state.prayers) renderPrayer(state.prayers, date, new Date(depart), new Date(new Date(depart).getTime() + eta * 1000));
    updateGoogleMapsUrl();
  };

  // --- Overseas / un-drivable trip check ---
  const haversineMeters = (a, b) => {
    const R = 6371000;
    const dLat = (b.lat - a.lat) * Math.PI / 180;
    const dLon = (b.lon - a.lon) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  };

  const applyTripToSteps = (startText, destText, date, isFlight, routes, destWeather, midWeather, prayers, pois) => {
    state.isFlightTrip = isFlight;
    state.startCoords = state.startCoords || null; state.destinationCoords = state.destinationCoords || null;
    state.routeAlternatives = routes;
    state.route = routes[0];
    state.weatherDest = destWeather;
    state.weatherMid = midWeather;
    state.prayers = prayers;
    state.pois = pois;
    state.selectedRouteIdx = 0;
    state.mapCatFilter = 'all';

    $('step2RouteTitle').textContent = isFlight ? `✈️ ${startText} → ${destText} (Flight)` : `${startText} → ${destText}`;
    $('step2RouteMeta').textContent = isFlight
      ? `${date} · Flight trip · Weather, packing & local stops at ${destText}`
      : `${date} · ${fmtMilesAndKm(state.route.distance)} · Est. ${fmtDuration(state.route.duration)}`;
    $('step3RouteTitle').textContent = isFlight ? `Explore ${destText} on arrival` : `Drive to ${destText}`;
    $('mapCaption').textContent = isFlight ? `${destText} area map` : `${startText} → ${destText}`;
    $('saveTripBtn').disabled = false;

    const masjidsBtn = $('gmapsMasjidsBtn');
    const halalBtn = $('gmapsHalalBtn');
    if (masjidsBtn) masjidsBtn.href = `https://www.google.com/maps/search/${encodeURIComponent(`masjid near ${destText}`)}`;
    if (halalBtn) halalBtn.href = `https://www.google.com/maps/search/${encodeURIComponent(`halal restaurant near ${destText}`)}`;

    renderStep2Weather();
    renderPackingList();
    renderPois(state.pois, 'poiList');
    updateMapLegendCounts();
    if (!state.prayers) {
      $('prayerTimeline').innerHTML = '<div class="empty-state">Prayer times could not be loaded right now. Check a local masjid app before leaving.</div>';
    }
    renderRouteOptions();
    updateRouteSummaryAndItinerary();
    updateDashboard();
    setMessage('routeStatus', '');
    $('overseasNotice')?.classList.add('hidden');
    setStep(2);
  };

  const getCoordsFast = async (inputId, query) => {
    const el = $(inputId);
    if (el?.dataset?.lat && el?.dataset?.lon) {
      return { lat: Number(el.dataset.lat), lon: Number(el.dataset.lon), name: query, source: 'Selected address' };
    }
    return geocode(query);
  };

  const attachPrayerHints = (list) => (list || []).map((poi) => {
    if (poi.category !== 'masjid' || !state.routePrayerHints.length) return poi;
    const nearest = state.routePrayerHints.map((hint) => ({ hint, distance: haversineMeters(poi, hint) })).sort((a, b) => a.distance - b.distance)[0];
    return nearest && nearest.distance < 35000 ? { ...poi, prayerHint: `Near estimated ${nearest.hint.key} time (${nearest.hint.time})` } : poi;
  });

  const loadRoutePrayerHints = async (date, requestId) => {
    const coords = state.route?.geometry?.coordinates || [];
    if (coords.length < 2) return;
    const fractions = [0.18, 0.38, 0.58, 0.78];
    const points = fractions.map((fraction) => {
      const index = Math.max(0, Math.min(coords.length - 1, Math.round((coords.length - 1) * fraction)));
      return { fraction, lat: coords[index][1], lon: coords[index][0] };
    });
    const results = await Promise.allSettled(points.map((point) => getPrayerTimes(point, date)));
    if (state.tripRequestId !== requestId) return;
    const departure = new Date(`${date}T${getDepartTime24()}`);
    const duration = state.route?.duration || 0;
    const keys = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    state.routePrayerHints = results.flatMap((result, i) => {
      if (result.status !== 'fulfilled') return [];
      const timings = result.value, timezone = timings._timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const eta = new Date(departure.getTime() + duration * points[i].fraction * 1000);
      let clock = '';
      try { clock = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(eta); } catch { clock = eta.toTimeString().slice(0, 5); }
      const [hour, minute] = clock.split(':').map(Number), etaMinutes = hour * 60 + minute;
      const upcoming = keys.map((key) => ({ key, raw: timings[key], mins: Number(String(timings[key] || '').slice(0, 2)) * 60 + Number(String(timings[key] || '').slice(3, 5)) }))
        .filter((item) => Number.isFinite(item.mins) && item.mins >= etaMinutes)
        .sort((a, b) => a.mins - b.mins)[0];
      if (!upcoming || upcoming.mins - etaMinutes > 100) return [];
      return [{ ...points[i], key: upcoming.key, time: fmtTime12(upcoming.raw), timezone }];
    });
    state.pois = attachPrayerHints(state.pois);
    renderPois(state.pois, 'poiList');
  };

  const loadTripDetailsInBackground = (start, dest, date, requestId) => {
    state.routePrayerHints = [];
    loadRoutePrayerHints(date, requestId).catch(() => {});
    const midPoint = { lat: (start.lat + dest.lat) / 2, lon: (start.lon + dest.lon) / 2 };

    // Fast single destination weather forecast (high/low & precipitation)
    getWeather(dest, date).then((dWeather) => {
      if (state.tripRequestId !== requestId) return;
      state.weatherDest = dWeather;
      state.weatherMid = null;
      renderStep2Weather();
      renderPackingList();
      renderRouteOptions();
      updateDashboard();
    }).catch(() => {
      if (state.tripRequestId !== requestId) return;
      state.weatherDest = { fallback: true, reason: 'Live forecast unavailable right now — using seasonal defaults.' };
      state.weatherMid = null;
      renderStep2Weather();
      renderPackingList();
      updateDashboard();
    });

    // Prayer times
    getPrayerTimes(dest, date).then((prayers) => {
      if (state.tripRequestId !== requestId) return;
      state.prayers = prayers;
      updateRouteSummaryAndItinerary();
    }).catch(() => {
      if (state.tripRequestId !== requestId) return;
      $('prayerTimeline').innerHTML = '<div class="empty-state">Prayer times could not be loaded right now. Check a local masjid app before leaving.</div>';
    });

    // Search the destination and several points along the actual route corridor.
    const routeCoords = state.route?.geometry?.coordinates || [];
    const sampleCount = routeCoords.length ? 7 : 3;
    const samples = [];
    for (let i = 0; i < sampleCount; i++) {
      const idx = Math.round((routeCoords.length - 1) * (sampleCount === 1 ? 0 : i / (sampleCount - 1)));
      const c = routeCoords.length ? routeCoords[idx] : [midPoint.lon, midPoint.lat];
      samples.push({ lat: c[1], lon: c[0] });
    }
    const searchPoints = [dest, ...samples].filter((point, i, arr) => arr.findIndex(x => haversineMeters(x, point) < 3500) === i);
    Promise.allSettled(searchPoints.map((point) => getOverpass(point.lat, point.lon, 25000))).then((results) => {
      if (state.tripRequestId !== requestId) return;
      const byId = new Map();
      results.forEach((res) => { if (res.status === 'fulfilled') (res.value || []).forEach((p) => byId.set(p.id, p)); });
      const route = routeCoords.map(([lon, lat]) => ({ lat, lon }));
      const pointToSegmentMeters = (p, a, b) => {
        const meanLat = (a.lat + b.lat + p.lat) / 3 * Math.PI / 180;
        const x = (v) => v.lon * Math.cos(meanLat) * 111320, y = (v) => v.lat * 110540;
        const px=x(p), py=y(p), ax=x(a), ay=y(a), bx=x(b), by=y(b), dx=bx-ax, dy=by-ay;
        const t=Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy||1)));
        return Math.hypot(px-(ax+t*dx),py-(ay+t*dy));
      };
      const convenience = (p) => {
        let minRoute = route.length > 1 ? Infinity : haversineMeters(p, midPoint);
        for (let i=1;i<route.length;i++) minRoute=Math.min(minRoute,pointToSegmentMeters(p,route[i-1],route[i]));
        const destDistance = haversineMeters(p,dest);
        return { minRoute, destDistance, detour: Math.round((minRoute*2)/1609.344*10)/10 };
      };
      const ranked = [...byId.values()].map((p) => {
        const c = convenience(p);
        const detour = Math.round((c.minRoute * 2) / 1609.344 * 10) / 10;
        return { ...p, ...c, detour, distanceLabel: `${detour.toFixed(1)} mi approximate off-route detour · ${Math.round(c.destDistance / 1609.344)} mi from destination` };
      }).sort((a, b) => {
        const rank = (p) => p.category === 'sight' ? 1 : 0;
        return rank(a) - rank(b) || a.minRoute - b.minRoute || a.destDistance - b.destDistance;
      });
      // Keep the list focused: masjids and halal options first, with a small
      // selection of museums / attractions rather than parks or large POI lists.
      const focused = [
        ...ranked.filter(p => p.category === 'masjid').slice(0, 32),
        ...ranked.filter(p => p.category === 'halal').slice(0, 40),
        ...ranked.filter(p => p.category === 'sight').slice(0, 5)
      ];
      state.pois = attachPrayerHints(focused);
      renderPois(state.pois, 'poiList'); updateMapLegendCounts(); updateRouteSummaryAndItinerary();
      if (state.currentStep === 3) updateGoogleEmbedFrame();
    }).catch(() => { if (state.tripRequestId === requestId) updateMapLegendCounts(); });
  };

  // --- Main Trip Build Flow (Step 1 → Step 2, fast & non-blocking!) ---
  const buildTrip = async () => {
    const startText = $('startCity').value.trim();
    const destText = $('destination').value.trim();
    const date = $('departDate').value || new Date().toISOString().slice(0, 10);
    if (!startText || !destText) return setMessage('routeStatus', 'Please enter both a starting point and a destination.', true);

    const requestId = ++state.tripRequestId;
    clearActiveTripResults();
    $('overseasNotice')?.classList.add('hidden');
    $('buildRouteBtn').disabled = true;
    setMessage('routeStatus', 'Finding route…');
    try {
      const [start, dest] = await Promise.all([
        getCoordsFast('startCity', startText),
        getCoordsFast('destination', destText)
      ]);
      if (state.tripRequestId !== requestId) return;
      state.startCoords = start;
      state.destinationCoords = dest;
      const straightDist = haversineMeters(start, dest);

      let routes = null;
      let routeFailed = false;
      try {
        routes = await getRoute(start, dest);
      } catch {
        routeFailed = true;
      }
      if (state.tripRequestId !== requestId) return;

      const appearsOverseas = routeFailed
        ? straightDist > 1200000
        : Boolean(routes?.[0]?.distance > straightDist * 2.2 && straightDist > 1200000);
      if (appearsOverseas) {
        state.pendingFlightData = { startText, destText, date, straightDist, start, dest, requestId };
        const mi = Math.round((straightDist / 1000) * 0.621371);
        $('overseasTitle').textContent = `Can’t drive from ${startText} to ${destText}`;
        $('overseasText').textContent = `These places are ~${mi.toLocaleString()} miles apart with no driving route between them (flight required). You can still plan this as a flight trip with weather, packing, prayer times, and local stops!`;
        $('overseasNotice').classList.remove('hidden');
        setMessage('routeStatus', '');
        return;
      }
      if (routeFailed || !routes?.length) {
        throw new Error('The driving route could not be loaded. Check both locations and try again, or open the addresses in Google Maps.');
      }

      // Open Step 2 immediately, then populate weather, prayer times & places in the background!
      applyTripToSteps(startText, destText, date, false, routes, null, null, null, []);
      $('step2WeatherCards').innerHTML = '<div class="empty-state">Loading forecast…</div>';
      $('poiList').innerHTML = '<div class="empty-state">Loading nearby masjids, halal food &amp; family stops…</div>';
      loadTripDetailsInBackground(start, dest, date, requestId);
    } catch (e) {
      setMessage('routeStatus', e.message || 'Could not start this journey. Please check your addresses and try again.', true);
    } finally {
      if (state.tripRequestId === requestId) $('buildRouteBtn').disabled = false;
    }
  };

  const clearActiveTripResults = () => {
    state.route = null; state.routeAlternatives = []; state.selectedRouteIdx = 0;
    state.pois = []; state.prayers = null; state.routePrayerHints = [];
    state.startCoords = null; state.destinationCoords = null;
    state.weatherDest = null; state.weatherMid = null; state.weatherNotice = '';
    state.itinerary = []; state.lastGoogleUrl = null; state.isFlightTrip = false; state.pendingFlightData = null;
    state.mapCatFilter = 'all'; state.maxUnlockedStep = 1;
    if ($('plannerPoiFilter')) $('plannerPoiFilter').value = 'all';
    if ($('poiFilter')) $('poiFilter').value = 'all';
    if (state.routeLine && state.map) state.map.removeLayer(state.routeLine);
    state.routeLine = null;
    state.mapMarkers.forEach(m => state.map?.removeLayer(m)); state.mapMarkers = [];
    if (state.map) state.map.setView([39.5, -98.35], 4);
    $('routeSummary').innerHTML = '<div class="empty-state">Your route summary will appear here.</div>';
    $('routeOptionsList').innerHTML = '';
    $('poiList').innerHTML = '<div class="empty-state">Masjids and halal options will appear here after the new route is searched.</div>';
    $('prayerTimeline').innerHTML = '<div class="empty-state">Prayer times will appear after planning your journey.</div>';
    $('step2WeatherCards').innerHTML = '<div class="empty-state">Weather will load for the new destination.</div>';
    $('itinerary').innerHTML = '<div class="empty-state">Your new itinerary will appear here.</div>';
    $('saveTripBtn').disabled = true;
    $('googleMapsBtn').disabled = true;
    ['cntAll', 'cntMasjid', 'cntHalal', 'cntSight', 'cntFamily'].forEach((id) => {
      if ($(id)) $(id).textContent = '0';
    });
    $('mapNoPinsHint')?.classList.add('hidden');
    updateDashboard();
    if ($('map')) setTimeout(() => state.map?.invalidateSize(), 50);
    setStep(1);
  };

  const resetJourney = () => {
    state.tripRequestId++;
    clearActiveTripResults();
    $('destination').value = '';
    delete $('destination').dataset.lat;
    delete $('destination').dataset.lon;
    updateStep1Preview();
  };

  const saveTrip = () => {
    if (!state.route) return;
    const trip = {
      id: Date.now(),
      start: $('startCity').value.trim(),
      destination: $('destination').value.trim(),
      date: $('departDate').value || new Date().toISOString().slice(0, 10),
      distance: state.route.distance,
      duration: state.route.duration,
      itinerary: state.itinerary,
      notes: '',
      status: 'saved',
      createdAt: new Date().toISOString()
    };
    state.profile.trips.unshift(trip);
    saveCurrent();
    updateDashboard();
    renderTripHistory();
    toast('Trip saved to your dashboard.');
  };

  // --- Explore Map & World ---
  const renderExploreIdeaChips = () => {
    const el = $('exploreIdeaChips');
    if (!el) return;
    el.innerHTML = WORLD_PLACES.slice(0, 6).map((p) =>
      `<button type="button" class="chip" data-explore-idea="${esc(p.name)}">${esc(p.name)}</button>`
    ).join('');
    el.querySelectorAll('[data-explore-idea]').forEach((b) => b.addEventListener('click', () => {
      $('explorePlace').value = b.dataset.exploreIdea;
      discoverExplore();
    }));
  };

  const discoverExplore = async () => {
    const place = $('explorePlace').value.trim();
    if (!place) return toast('Enter an address or city to explore.');
    $('exploreBtn').disabled = true;
    state.explorePois = [];
    state.exploreMarkers.forEach(m => state.exploreMap?.removeLayer(m)); state.exploreMarkers = [];
    $('explorePoiList').innerHTML = '<div class="empty-state">Searching masjids and halal-friendly places…</div>';
    $('exploreMapTitle').textContent = place;
    $('exploreGoogleLink').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
    $('exploreMapSub').textContent = 'Explore map · Google Maps available for navigation';
    ensureExploreMap();
    $('explorePlanHereBtn').classList.remove('hidden');
    $('explorePlanHereBtn').onclick = () => {
      $('destination').value = place;
      if (!$('startCity').value && state.profile.preferences.homeCity) $('startCity').value = state.profile.preferences.homeCity;
      switchTab('planner');
      setStep(1);
      updateStep1Preview();
      toast(`${place} added to your trip planner.`);
    };
    try {
      const loc = await getCoordsFast('explorePlace', place);
      const pois = await getOverpass(loc.lat, loc.lon, 18000);
      state.explorePois = pois;
      if (state.exploreMap) { state.exploreMap.setView([loc.lat, loc.lon], 13); }
      $('exploreResultsSection').classList.remove('hidden');
      filterExplore();
    } catch (e) {
      toast(e.message || 'Could not load places for that area.');
    } finally {
      $('exploreBtn').disabled = false;
    }
  };

  const filterExplore = () => {
    const f = $('poiFilter').value;
    const list = state.explorePois || [];
    renderPois(f === 'all' ? list : list.filter((p) => p.category === f), 'explorePoiList');
    renderMapMarkers('explore');
  };

  const renderWorld = () => {
    const filter = $('worldFilter').value;
    const list = WORLD_PLACES.filter((p) => filter === 'all' || p.type === filter || p.tags.includes(filter));
    $('worldDestinations').innerHTML = list.map((p) => `
      <button type="button" class="world-destination ${state.selectedWorld?.name === p.name ? 'selected' : ''}" data-world="${esc(p.name)}">
        <strong>${esc(p.name)}</strong><small>${esc(p.tag)}</small>
      </button>
    `).join('');
    document.querySelectorAll('[data-world]').forEach((b) => b.addEventListener('click', () => selectWorld(b.dataset.world)));
  };

  const selectWorld = (name) => {
    const p = WORLD_PLACES.find((x) => x.name === name);
    if (!p) return;
    state.selectedWorld = p;
    state.worldMap?.flyTo?.({ center: [p.lon, p.lat], zoom: 4.2, speed: 0.7 });
    $('worldHighlight').innerHTML = `
      <h2>${esc(p.name)}</h2>
      <p>${esc(p.highlights)}</p>
      <button type="button" id="planWorldTrip" class="btn primary">Plan a trip here →</button>
    `;
    $('planWorldTrip').addEventListener('click', () => {
      $('destination').value = p.name;
      if (!$('startCity').value && state.profile.preferences.homeCity) $('startCity').value = state.profile.preferences.homeCity;
      switchTab('planner');
      setStep(1);
      updateStep1Preview();
      toast(`${p.name} added to your trip planner.`);
    });
    renderWorld();
  };


  // --- AI Co-Pilot (One solid AI, no model selector + built-in smart helper) ---
  const updateAiStatusUI = () => {
    const hasKey = Boolean(state.profile?.apiKey);
    $('aiStatusPill').textContent = hasKey ? '● Connected AI ready' : '● Built-in helper ready';
    $('aiSubtitle').textContent = hasKey
      ? 'SafarPilot AI · Grounded in your trip data'
      : 'Works instantly using your weather, packing & route data';
    $('editKeyBtn').textContent = hasKey ? 'AI key connected' : 'Connect AI key (optional)';
  };

  const saveApiKey = () => {
    const key = $('apiKey').value.trim();
    if (!key.startsWith('sk-or-')) {
      return setMessage('aiSetupMessage', 'Please enter a valid OpenRouter API key starting with sk-or-.', true);
    }
    state.profile.apiKey = key;
    saveCurrent();
    $('aiSetup').classList.add('hidden');
    $('aiWorkspace').classList.remove('hidden');
    updateAiStatusUI();
    toast('AI key saved. Your Co-Pilot is ready.');
  };

  const generateLocalCoPilotReply = (prompt, isFirstReply) => {
    const q = prompt.toLowerCase();
    const dest = $('destination').value.trim() || 'your destination';
    const name = state.profile.name || 'friend';
    const greeting = isFirstReply ? `Assalamu alaikum, ${name}! ` : '';
    const p = state.profile.preferences;
    const d = state.weatherDest?.daily;
    const hi = d?.temperature_2m_max?.[0] != null ? Math.round(d.temperature_2m_max[0]) : null;
    const lo = d?.temperature_2m_min?.[0] != null ? Math.round(d.temperature_2m_min[0]) : null;
    const rain = d?.precipitation_probability_max?.[0] ?? null;
    const masjids = state.pois.filter((x) => x.category === 'masjid').slice(0, 3);
    const halal = state.pois.filter((x) => x.category === 'halal').slice(0, 3);

    if (q.includes('pack')) {
      const items = state.packingItems.length ? state.packingItems.slice(0, 10) : ['Travel prayer mats', 'Wudu-friendly shoes', 'Modest layers', 'Water bottles', 'Phone chargers & power bank'];
      const wx = hi != null ? `For ${dest} (${lo}–${hi}°F, ${rain ?? 0}% rain chance):` : `Essentials for ${dest}:`;
      return `${greeting}${wx}\n\n• ${items.join('\n• ')}\n\nYou can check off items and add your own inside Trip planner → Weather & packing.`;
    }
    if (q.includes('rain') || q.includes('weather') || q.includes('storm')) {
      const advice = rain != null && rain >= 35
        ? `Rain is possible (${rain}% chance) on your trip to ${dest}. Keep “Avoid bad weather” turned on in Step 3, pack rain jackets, and consider leaving 15–20 minutes early.`
        : `No heavy rain is showing for ${dest} right now, though keeping a compact umbrella handy is always smart. You can adjust route options in Step 3.`;
      return `${greeting}${advice}`;
    }
    if (q.includes('late') || q.includes('delay') || q.includes('hour')) {
      const prayerLine = state.prayers?.Dhuhr ? `Local prayer times: Dhuhr ${state.prayers.Dhuhr}, Asr ${state.prayers.Asr}, Maghrib ${state.prayers.Maghrib}.` : 'Open Step 2 to review prayer windows for your trip.';
      return `${greeting}If you're running an hour late, combine your meal and prayer stop into one stop so everyone stays relaxed without rushing. ${prayerLine}`;
    }
    if (q.includes('masjid') || q.includes('halal') || q.includes('food') || q.includes('stop')) {
      const lines = [];
      if (masjids.length) lines.push(`Masjids nearby:\n• ${masjids.map((m) => m.name).join('\n• ')}`);
      if (halal.length) lines.push(`Halal-tagged / possible halal leads:\n• ${halal.map((h) => h.name).join('\n• ')}`);
      if (!lines.length) return `${greeting}Plan a trip first so I can look up mapped masjids and halal-tagged stops for ${dest}.`;
      return `${greeting}Mapped stops for ${dest} (please verify hours & halal status directly):\n\n${lines.join('\n\n')}`;
    }
    return `${greeting}I can help you plan ${dest} with ${(p.children || []).length ? 'your family' : 'your group'}.\n\nTry asking:\n• “What should we pack?”\n• “Plan for rain and suggest safer timing”\n• “We’re running 1 hour late”\n• “Best masjid and halal stops”`;
  };

  const contextForAI = () => ({
    name: state.profile.name,
    familyPreferences: state.profile.preferences,
    start: $('startCity').value || null,
    destination: $('destination').value || null,
    date: $('departDate').value || null,
    route: state.route ? { distanceMeters: state.route.distance, durationSeconds: state.route.duration } : null,
    weatherDest: state.weatherDest?.daily || null,
    weatherMid: state.weatherMid?.daily || null,
    prayerTimes: state.prayers || null,
    mappedPlaces: state.pois.slice(0, 20).map((p) => ({ name: p.name, category: p.categoryLabel }))
  });

  const appendChat = (text, who) => {
    const div = document.createElement('div');
    div.className = who === 'user' ? 'user-bubble' : 'assistant-bubble';
    div.textContent = text;
    $('chatMessages').appendChild(div);
    $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
    return div;
  };

  const askAI = async (prompt) => {
    if (!prompt.trim()) return;
    const isFirstReply = !state.chatHistory.some((m) => m.role === 'assistant');
    appendChat(prompt, 'user');
    state.chatHistory.push({ role: 'user', content: prompt });
    const sendBtn = $('chatForm').querySelector('button');
    sendBtn.disabled = true;
    const pending = appendChat('Thinking…', 'assistant');

    // If no OpenRouter key is configured, answer right away using the built-in grounded helper
    if (!state.profile.apiKey) {
      const reply = generateLocalCoPilotReply(prompt, isFirstReply);
      pending.textContent = reply;
      state.chatHistory.push({ role: 'assistant', content: reply });
      sendBtn.disabled = false;
      return;
    }

    const greetRule = isFirstReply
      ? `Begin this first reply with "Assalamu alaikum, ${state.profile.name}!" (with a lowercase "a" in "alaikum").`
      : `Do NOT repeat "Assalamu alaikum" or any greeting again — go straight into the answer.`;
    const system = `You are SafarPilot, a warm, concise Islamic family travel co-pilot. ${greetRule} Only mention mapped places, weather, and prayer times supplied in the context; never invent businesses or claim halal certification. Be practical about packing, road-trip timing, and avoiding bad weather/traffic.`;
    const messages = [{ role: 'system', content: `${system}\n\nTRIP CONTEXT:\n${JSON.stringify(contextForAI())}` }, ...state.chatHistory.slice(-10)];

    // Try a solid fallback chain silently so the user never hits model-picker confusion or random free-model outages
    for (const model of AI_FALLBACK_MODELS) {
      try {
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${state.profile.apiKey}`,
            'Content-Type': 'application/json',
            'X-Title': 'SafarPilot'
          },
          body: JSON.stringify({ model, messages, temperature: 0.3 }),
          signal: AbortSignal.timeout(16000)
        });
        if (!res.ok) continue;
        const data = await res.json();
        const answer = data.choices?.[0]?.message?.content;
        if (answer) {
          pending.textContent = answer;
          state.chatHistory.push({ role: 'assistant', content: answer });
          sendBtn.disabled = false;
          return;
        }
      } catch { /* try next fallback model */ }
    }

    // Graceful fallback if all remote calls failed (e.g., offline or expired key)
    const fallbackReply = `${generateLocalCoPilotReply(prompt, isFirstReply)}\n\n(Note: Live AI could not be reached right now, so I answered using your trip data on this device.)`;
    pending.textContent = fallbackReply;
    state.chatHistory.push({ role: 'assistant', content: fallbackReply });
    sendBtn.disabled = false;
  };

  // --- Backup & Switcher ---
  const exportBackup = () => {
    const payload = { format: 'SafarPilot backup', version: 2, exportedAt: new Date().toISOString(), profile: { ...state.profile } };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = `safarpilot-${state.profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-backup.json`; a.click();
    URL.revokeObjectURL(url);
    setMessage('backupMessage', 'Backup exported.');
  };

  const importBackup = async (file) => {
    try {
      const data = safeParse(await file.text(), null);
      const p = data?.profile;
      if (data?.format !== 'SafarPilot backup' || !p?.name || !p?.preferences) throw new Error('That file is not a valid SafarPilot backup.');
      if (!confirm(`Import backup for ${p.name}? This replaces the current profile’s saved data.`)) return;
      state.profile = ensureProfileShape({ ...p, id: state.profile.id, passwordHash: state.profile.passwordHash, passwordSalt: state.profile.passwordSalt });
      saveCurrent(); applySettings(); hydrateProfileForm(); refreshHeader(); updateDashboard(); updateAiStatusUI();
      setMessage('backupMessage', 'Backup imported successfully.');
    } catch (e) { setMessage('backupMessage', e.message, true); }
  };

  const renderSwitcher = () => {
    $('switcherProfiles').innerHTML = profileList().map((p) => `<button type="button" class="text-btn" data-switch="${esc(p.id)}">${esc(p.name)}${p.id === state.profile.id ? ' · current' : ''}</button>`).join('');
    document.querySelectorAll('[data-switch]').forEach((b) => b.addEventListener('click', async () => {
      const p = state.profiles[b.dataset.switch];
      if (p.id === state.profile.id) { $('switcherMenu').classList.add('hidden'); return; }
      const pass = prompt(`Enter the local password/PIN for ${p.name}:`);
      if (pass === null) return;
      if ((await hashPassword(pass, p.passwordSalt)).hash !== p.passwordHash) return toast('Incorrect password/PIN.');
      activateProfile(p);
    }));
  };

  const lockApp = () => {
    saveCurrent(); state.profile = null; state.activeId = null;
    $('appShell').classList.add('hidden'); $('loginScreen').classList.remove('hidden');
    $('profileName').value = ''; $('profilePassword').value = ''; delete $('profileName').dataset.profileId;
    renderLoginProfiles();
  };

  const saveSetting = (key, value) => { state.profile.settings[key] = value; saveCurrent(); applySettings(); };

  // --- Wire Events ---
  const wire = () => {
    $('unlockBtn').addEventListener('click', unlock);
    $('createBtn').addEventListener('click', create);
    $('profilePassword').addEventListener('keydown', (e) => { if (e.key === 'Enter') unlock(); });

    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
    document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); switchTab(b.dataset.go, b.dataset.focus); }));
    $('tripsStatBtn').addEventListener('click', () => switchTab('profile', 'history'));

    $('customizeBtn').addEventListener('click', () => { $('customizeMenu').classList.toggle('hidden'); $('switcherMenu').classList.add('hidden'); });
    $('profileSwitcher').addEventListener('click', () => { $('switcherMenu').classList.toggle('hidden'); $('customizeMenu').classList.add('hidden'); });
    $('modeSelect').addEventListener('change', (e) => saveSetting('mode', e.target.value));
    $('themeSelect').addEventListener('change', (e) => saveSetting('theme', e.target.value));
    $('sizeSelect').addEventListener('change', (e) => saveSetting('size', e.target.value));
    $('showActiveTripOpt').addEventListener('change', (e) => saveSetting('showActiveTrip', e.target.checked));
    $('showIdeasOpt').addEventListener('change', (e) => saveSetting('showIdeas', e.target.checked));
    $('showPastTripsOpt').addEventListener('change', (e) => saveSetting('showPastTrips', e.target.checked));
    $('lockBtn').addEventListener('click', lockApp);
    $('newProfileBtn').addEventListener('click', lockApp);

    // Step navigation
    document.querySelectorAll('.step-pill').forEach((b) => b.addEventListener('click', () => setStep(b.dataset.step)));
    document.querySelectorAll('[data-step-go]').forEach((b) => b.addEventListener('click', () => setStep(b.dataset.stepGo)));
    $('resetJourneyBtn').addEventListener('click', resetJourney);

    // Autocomplete
    setupAutocomplete('startCity', 'startCitySuggestions', 'startSearchBadge');
    setupAutocomplete('destination', 'destinationSuggestions', 'destSearchBadge');
    setupAutocomplete('homeCity', 'homeCitySuggestions');
    setupAutocomplete('explorePlace', 'explorePlaceSuggestions');
    $('startCity').addEventListener('change', updateStep1Preview);
    $('destination').addEventListener('change', updateStep1Preview);
    $('openGoogleSearchHint')?.addEventListener('click', () => window.open('https://www.google.com/maps', '_blank', 'noopener'));

    // Planner actions
    $('buildRouteBtn').addEventListener('click', buildTrip);
    $('saveTripBtn').addEventListener('click', saveTrip);
    $('googleMapsBtn').addEventListener('click', () => { if (state.lastGoogleUrl) window.open(state.lastGoogleUrl, '_blank', 'noopener'); });
    $('tripInteractiveMapBtn').addEventListener('click', () => setTripMapView(false));
    $('tripGoogleMapBtn').addEventListener('click', () => setTripMapView(true));
    $('exploreInteractiveMapBtn').addEventListener('click', () => setExploreMapView(false));
    $('exploreGoogleMapBtn').addEventListener('click', () => setExploreMapView(true));
    $('askAiRouteBtn').addEventListener('click', () => { switchTab('copilot'); askAI('Review my route, weather, and stops. Suggest the best departure timing and any stops to prioritize.'); });
    $('copilotOpenPackingBtn').addEventListener('click', () => { switchTab('planner'); if (state.route) setStep(2); });

    $('refreshWeatherBtn').addEventListener('click', async () => {
      if (!state.destinationCoords) return;
      const button = $('refreshWeatherBtn'); button.disabled = true; button.textContent = 'Checking…';
      try {
        const date = $('departDate').value || new Date().toISOString().slice(0, 10);
        state.weatherDest = await getWeather(state.destinationCoords, date);
        renderStep2Weather(); renderPackingList(); renderRouteOptions();
        toast('Weather forecast updated.');
      } finally { button.disabled = false; button.textContent = 'Refresh'; }
    });

    $('generatePackingBtn').addEventListener('click', () => { renderPackingList(); toast('Packing list updated for your weather & family.'); });
    $('customPackForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = $('customPackInput').value.trim();
      if (!val) return;
      state.profile.customPacking.push(val);
      saveCurrent();
      $('customPackInput').value = '';
      renderPackingList();
    });

    $('plannerPoiFilter').addEventListener('change', () => {
      const f = $('plannerPoiFilter').value;
      state.mapCatFilter = f;
      document.querySelectorAll('[data-map-cat]').forEach((x) => x.classList.toggle('active', x.dataset.mapCat === f));
      renderPois(f === 'all' ? state.pois : state.pois.filter((p) => p.category === f), 'poiList');
      renderMapMarkers('planner');
    });

    // Route customization toggles
    ['avoidWeather', 'avoidTraffic', 'avoidHighways', 'avoidTolls', 'avoidFerries', 'includePrayerStops'].forEach((id) => {
      $(id).addEventListener('change', () => {
        renderRouteOptions();
        updateRouteSummaryAndItinerary();
        updateGoogleEmbedFrame();
        if (!$('googleEmbedWrap').classList.contains('hidden')) setTripMapView(true);
      });
    });

    // Google Maps is the only map display.

    document.querySelectorAll('[data-style]').forEach((b) => b.addEventListener('click', () => {
      const layers = state.mapLayers.trip;
      if (state.map && layers) {
        Object.values(layers).forEach((l) => { if (state.map.hasLayer(l)) state.map.removeLayer(l); });
        layers[b.dataset.style].addTo(state.map);
      }
      b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('selected', x === b));
    }));

    $('exploreBtn').addEventListener('click', discoverExplore);
    $('poiFilter').addEventListener('change', filterExplore);
    $('addChildBtn').addEventListener('click', () => { state.profile.preferences.children.push({ name: '', age: '', interests: '' }); renderChildren(); });
    $('saveProfileBtn').addEventListener('click', savePreferences);
    $('surpriseWorldBtn').addEventListener('click', () => {
      const pick = WORLD_PLACES[Math.floor(Math.random() * WORLD_PLACES.length)];
      $('explorePlace').value = pick.name;
      discoverExplore();
      toast(`Exploring ${pick.name}!`);
    });

    // Overseas / flight buttons
    $('planAsFlightBtn')?.addEventListener('click', () => {
      const d = state.pendingFlightData;
      if (!d) return;
      const flightRoute = {
        distance: d.straightDist,
        duration: d.straightDist / (220 * 1609.344) * 3600,
        geometry: { coordinates: [] }
      };
      applyTripToSteps(d.startText, d.destText, d.date, true, [flightRoute], null, null, null, []);
      $('step2WeatherCards').innerHTML = '<div class="empty-state">Loading forecast…</div>';
      $('poiList').innerHTML = '<div class="empty-state">Loading nearby masjids, halal food &amp; family stops…</div>';
      loadTripDetailsInBackground(d.start, d.dest, d.date, d.requestId);
      toast('Switched to a flight-friendly plan.');
    });
    $('dismissOverseasBtn')?.addEventListener('click', () => {
      $('overseasNotice').classList.add('hidden');
      $('destination').focus();
      $('destination').select();
    });

    // Clickable map legend filter chips
    document.querySelectorAll('[data-map-cat]').forEach((btn) => btn.addEventListener('click', () => {
      state.mapCatFilter = btn.dataset.mapCat;
      document.querySelectorAll('[data-map-cat]').forEach((x) => x.classList.toggle('active', x === btn));
      drawRouteOnLeaflet(); renderMapMarkers('planner');
    }));

    // Google Maps URLs need no API key; free Photon autocomplete is configured automatically.

    // AI Co-Pilot
    $('editKeyBtn').addEventListener('click', () => {
      $('apiKey').value = state.profile.apiKey || '';
      $('aiSetup').classList.toggle('hidden');
      $('aiWorkspace').classList.toggle('hidden', !$('aiSetup').classList.contains('hidden'));
    });
    $('closeAiSetupBtn').addEventListener('click', () => {
      $('aiSetup').classList.add('hidden');
      $('aiWorkspace').classList.remove('hidden');
    });
    $('saveKeyBtn').addEventListener('click', saveApiKey);
    $('chatForm').addEventListener('submit', (e) => { e.preventDefault(); const v = $('chatInput').value.trim(); if (v) { $('chatInput').value = ''; askAI(v); } });
    document.querySelectorAll('[data-prompt]').forEach((b) => b.addEventListener('click', () => askAI(b.dataset.prompt)));

    // Backup
    $('exportBtn').addEventListener('click', exportBackup);
    $('importFile').addEventListener('change', (e) => { if (e.target.files[0]) importBackup(e.target.files[0]); e.target.value = ''; });
    $('clearTripsBtn').addEventListener('click', () => {
      if (confirm('Delete all saved trips from this profile?')) {
        state.profile.trips = []; saveCurrent(); updateDashboard(); renderTripHistory(); toast('Saved trips cleared.');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#customizeMenu,#customizeBtn')) $('customizeMenu').classList.add('hidden');
      if (!e.target.closest('#switcherMenu,#profileSwitcher')) $('switcherMenu').classList.add('hidden');
    });
  };

  const boot = () => {
    state.profiles = readDB();
    renderLoginProfiles();
    wire();
    const active = localStorage.getItem(ACTIVE_KEY);
    if (active && state.profiles[active]) {
      const p = state.profiles[active];
      $('profileName').value = p.name;
      setMessage('loginMessage', `Welcome back, ${p.name}. Enter your local password/PIN to unlock.`);
    }
    $('departDate').value = new Date().toISOString().slice(0, 10);
    $('profileName').addEventListener('input', () => delete $('profileName').dataset.profileId);
  };
  boot();
})();
