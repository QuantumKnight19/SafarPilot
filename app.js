/* SafarPilot — static, browser-only application. External requests occur only on user actions. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const DB_KEY = 'safarpilot_profiles_v1';
  const ACTIVE_KEY = 'safarpilot_active_profile';
  const DEFAULT_MODEL = 'meta-llama/llama-3.3-70b-instruct:free';
  const state = {
    profiles: {}, activeId: null, profile: null, route: null, pois: [], prayers: null,
    weather: null, destinationCoords: null, startCoords: null, map: null, exploreMap: null,
    mapMarkers: [], exploreMarkers: [], chatHistory: [], itinerary: [], mapMode: '2d',
    exploreMode: '2d', lastGoogleUrl: null
  };

  const safeParse = (value, fallback) => { try { return JSON.parse(value) ?? fallback; } catch { return fallback; } };
  const readDB = () => safeParse(localStorage.getItem(DB_KEY), {});
  const writeDB = () => localStorage.setItem(DB_KEY, JSON.stringify(state.profiles));
  const hashPassword = async (password, saltHex) => {
    const salt = saltHex ? Uint8Array.from(saltHex.match(/.{1,2}/g).map(x => parseInt(x,16))) : crypto.getRandomValues(new Uint8Array(16));
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},material,256);
    return {hash:Array.from(new Uint8Array(bits)).map(b=>b.toString(16).padStart(2,'0')).join(''),salt:Array.from(salt).map(b=>b.toString(16).padStart(2,'0')).join('')};
  };
  const defaultProfile = (name, passwordHash, passwordSalt) => ({
    id: crypto.randomUUID ? crypto.randomUUID() : `p_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    name, passwordHash, passwordSalt, createdAt: new Date().toISOString(),
    preferences: { homeCity: '', adults: 2, kidsAges: '', accessibility: false, stroller: false, strictZabihah: false, detour: 15, pace: 'balanced', pastTrips: '' },
    settings: { theme: 'emerald', mode: 'light', size: 'standard' },
    trips: [], apiKey: '', model: DEFAULT_MODEL
  });
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const toast = (message) => { $('toast').textContent = message; $('toast').classList.add('show'); setTimeout(() => $('toast').classList.remove('show'), 3000); };
  const setMessage = (id, message, error=false) => { $(id).textContent = message; $(id).style.color = error ? '#c45b50' : 'var(--primary)'; };
  const profileList = () => Object.values(state.profiles);
  const saveCurrent = () => { if (!state.profile) return; state.profiles[state.profile.id] = state.profile; writeDB(); };
  const activateProfile = (profile) => {
    state.profile = profile; state.activeId = profile.id; state.profiles[profile.id] = profile;
    localStorage.setItem(ACTIVE_KEY, profile.id); saveCurrent();
    $('loginScreen').classList.add('hidden'); $('appShell').classList.remove('hidden');
    applySettings(); hydrateProfileForm(); refreshHeader(); renderSwitcher(); updateDashboard();
    $('aiSetup').classList.toggle('hidden', !!profile.apiKey);
    $('aiWorkspace').classList.toggle('hidden', !profile.apiKey);
    $('editKeyBtn').classList.toggle('hidden', !profile.apiKey);
    if (profile.apiKey) $('modelSelect').value = profile.model || DEFAULT_MODEL;
    initMap('map'); initMap('exploreMap');
  };
  const renderLoginProfiles = () => {
    const profiles = profileList();
    $('profileChoices').innerHTML = profiles.length ? '<div class="tiny muted" style="width:100%">Saved on this device:</div>' + profiles.map(p => `<button class="profile-choice" data-profile="${esc(p.id)}">${esc(p.name)}</button>`).join('') : '';
    document.querySelectorAll('[data-profile]').forEach(btn => btn.addEventListener('click', () => {
      const p = state.profiles[btn.dataset.profile]; $('profileName').value = p.name; $('profileName').dataset.profileId = p.id;
      document.querySelectorAll('[data-profile]').forEach(b => b.classList.toggle('selected', b === btn));
      $('loginMessage').textContent = 'Enter this profile’s local password/PIN to unlock.';
    }));
  };
  const unlock = async () => {
    const name = $('profileName').value.trim(), pass = $('profilePassword').value;
    const id = $('profileName').dataset.profileId;
    const p = id ? state.profiles[id] : profileList().find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!p || !p.passwordHash || (await hashPassword(pass,p.passwordSalt)).hash !== p.passwordHash) return setMessage('loginMessage', 'Profile or password/PIN not recognized. Try again or create a new profile.', true);
    activateProfile(p);
  };
  const create = async () => {
    const name = $('profileName').value.trim(), pass = $('profilePassword').value;
    if (name.length < 1) return setMessage('loginMessage', 'Please enter your first name.', true);
    if (pass.length < 4) return setMessage('loginMessage', 'Choose a local password/PIN with at least 4 characters.', true);
    if (!crypto.subtle) return setMessage('loginMessage', 'Secure password hashing is unavailable in this browser. Use a modern browser on HTTPS.', true);
    if (profileList().some(p => p.name.toLowerCase() === name.toLowerCase())) return setMessage('loginMessage', 'A profile with that first name already exists on this device. Select it to unlock.', true);
    const credential = await hashPassword(pass); const p = defaultProfile(name,credential.hash,credential.salt); state.profiles[p.id] = p; writeDB(); activateProfile(p);
  };
  const applySettings = () => {
    const s = state.profile.settings || {};
    document.body.dataset.theme = s.theme || 'emerald'; document.body.dataset.mode = s.mode || 'light'; document.body.dataset.size = s.size || 'standard';
    $('themeSelect').value = document.body.dataset.theme; $('modeSelect').value = document.body.dataset.mode; $('sizeSelect').value = document.body.dataset.size;
  };
  const refreshHeader = () => {
    $('headerName').textContent = state.profile.name; $('avatar').textContent = state.profile.name.slice(0,1).toUpperCase();
    $('welcomeTitle').textContent = `Assalamu Alaikum, ${state.profile.name}!`;
  };
  const updateDashboard = () => {
    const p = state.profile.preferences;
    $('homeCityStat').textContent = p.homeCity || 'Add your home city';
    $('paceStat').textContent = ({relaxed:'Relaxed pace',balanced:'Balanced pace',efficient:'Efficient pace'})[p.pace] || 'Family-friendly';
    $('tripCount').textContent = `${state.profile.trips.length} ${state.profile.trips.length === 1 ? 'trip' : 'trips'}`;
  };
  const hydrateProfileForm = () => {
    const p = state.profile.preferences;
    $('homeCity').value = p.homeCity || ''; $('adults').value = p.adults ?? 2; $('kidsAges').value = p.kidsAges || '';
    $('accessibility').checked = !!p.accessibility; $('stroller').checked = !!p.stroller; $('strictZabihah').checked = !!p.strictZabihah;
    $('detour').value = p.detour ?? 15; $('pace').value = p.pace || 'balanced'; $('pastTrips').value = p.pastTrips || '';
    $('startCity').value = p.homeCity || '';
  };
  const savePreferences = () => {
    const p = state.profile.preferences;
    Object.assign(p, {homeCity:$('homeCity').value.trim(), adults:Math.max(1,Number($('adults').value)||1), kidsAges:$('kidsAges').value.trim(), accessibility:$('accessibility').checked, stroller:$('stroller').checked, strictZabihah:$('strictZabihah').checked, detour:Math.max(0,Number($('detour').value)||0), pace:$('pace').value, pastTrips:$('pastTrips').value.trim()});
    saveCurrent(); updateDashboard(); $('startCity').value = p.homeCity; setMessage('profileMessage','Family preferences saved on this device.');
  };
  const switchTab = (tab) => {
    document.querySelectorAll('.tab-panel').forEach(x => x.classList.toggle('active', x.id === `${tab}Tab`));
    document.querySelectorAll('.nav-link').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
    $('customizeMenu').classList.add('hidden'); $('switcherMenu').classList.add('hidden');
    if (tab === 'map') setTimeout(() => state.exploreMap?.resize(), 100);
    if (tab === 'planner') setTimeout(() => state.map?.resize(), 100);
  };
  const geocode = async (query) => {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`;
    const r = await fetch(url, {headers:{'Accept':'application/json'}}); if (!r.ok) throw new Error('Location search failed. Please try again.');
    const data = await r.json(); if (!data.length) throw new Error(`Could not find “${query}”. Try a nearby city or full address.`);
    return {lat:Number(data[0].lat), lon:Number(data[0].lon), name:data[0].display_name};
  };
  const initMap = (id) => {
    if (!window.maplibregl || state[id === 'map' ? 'map' : 'exploreMap']) return;
    const map = new maplibregl.Map({
      container:id, style:{version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,attribution:'© OpenStreetMap contributors'}},layers:[{id:'osm',type:'raster',source:'osm'}]},
      center:[-86.8,33.5],zoom:4,projection:{type:'globe'}
    });
    map.addControl(new maplibregl.NavigationControl(),'top-right');
    map.on('error', e => console.warn('MapLibre:', e.error || e));
    state[id === 'map' ? 'map' : 'exploreMap'] = map;
  };
  const addMarkers = (map, which, pois, route) => {
    const markerKey = which === 'map' ? 'mapMarkers' : 'exploreMarkers';
    state[markerKey].forEach(m => m.remove()); state[markerKey] = [];
    pois.forEach(p => {
      const el = document.createElement('div'); el.className = `map-pin ${p.category}`; el.title = p.name;
      const marker = new maplibregl.Marker({element:el}).setLngLat([p.lon,p.lat]).setPopup(new maplibregl.Popup({offset:18}).setHTML(`<strong>${esc(p.name)}</strong><br><small>${esc(p.categoryLabel)}</small>`)).addTo(map);
      state[markerKey].push(marker);
    });
    if (route?.coordinates?.length) {
      const sourceId = `${which}-route`;
      if (map.getLayer(sourceId)) map.removeLayer(sourceId); if (map.getSource(sourceId)) map.removeSource(sourceId);
      map.addSource(sourceId,{type:'geojson',data:{type:'Feature',geometry:{type:'LineString',coordinates:route.coordinates}}});
      map.addLayer({id:sourceId,type:'line',source:sourceId,paint:{'line-color':'#c39a43','line-width':5,'line-opacity':.85}});
      const bounds = route.coordinates.reduce((b,c)=>b.extend(c),new maplibregl.LngLatBounds(route.coordinates[0],route.coordinates[0]));
      map.fitBounds(bounds,{padding:55,maxZoom:11});
    }
  };
  const setMapProjection = (map, mode) => {
    if (!map) return;
    if (mode === '3d') {
      if (!map.getSource('safarpilot-terrain')) map.addSource('safarpilot-terrain', {
        type:'raster-dem',
        tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        tileSize:256, encoding:'terrarium', maxzoom:15, attribution:'Terrain data © AWS Terrain Tiles'
      });
      try { map.setTerrain({source:'safarpilot-terrain',exaggeration:1.25}); } catch (e) { console.warn('Terrain is unavailable in this browser/map renderer:',e); }
      map.setProjection({type:'globe'}); map.easeTo({pitch:35,duration:500});
    } else {
      try { map.setTerrain(null); } catch (e) {}
      map.setProjection({type:'mercator'}); map.easeTo({pitch:0,duration:500});
    }
  };
  const getOverpass = async (lat, lon, radius=18000) => {
    const query = `[out:json][timeout:25];(node(around:${radius},${lat},${lon})[amenity~"^(place_of_worship|restaurant|fast_food|cafe|food_court)$"];way(around:${radius},${lat},${lon})[amenity~"^(place_of_worship|restaurant|fast_food|cafe|food_court)$"];node(around:${radius},${lat},${lon})[tourism~"^(museum|attraction|zoo|theme_park|viewpoint)$"];way(around:${radius},${lat},${lon})[tourism~"^(museum|attraction|zoo|theme_park|viewpoint)$"];node(around:${radius},${lat},${lon})[leisure~"^(park|playground|water_park)$"];way(around:${radius},${lat},${lon})[leisure~"^(park|playground|water_park)$"];);out center tags;`;
    const endpoints = ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];
    let data;
    for (const endpoint of endpoints) { try { const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:'data='+encodeURIComponent(query)}); if(r.ok){data=await r.json();break;} } catch(e){console.warn(e);} }
    if (!data) throw new Error('The place discovery service is busy. Please retry in a moment.');
    const result = [];
    for (const el of data.elements || []) {
      const t=el.tags||{}, plat=el.lat ?? el.center?.lat, plon=el.lon ?? el.center?.lon; if(!plat||!plon) continue;
      const amenity=t.amenity||'', tourism=t.tourism||'', leisure=t.leisure||'';
      let category='sight', label='Sightseeing', icon='📍';
      if(amenity==='place_of_worship'){
        const isMuslim=t.religion==='muslim'||/mosque|masjid|musalla|musallah/i.test(t.name||'');
        category=isMuslim?'masjid':'other';label=isMuslim?'Masjid / prayer':'Other place of worship';icon=isMuslim?'🕌':'📍';
      }
      else if(['restaurant','fast_food','cafe','food_court'].includes(amenity)){category=(t.cuisine||'').toLowerCase().includes('halal')||t.diet_halal==='yes'?'halal':'food';label=category==='halal'?'Halal-tagged food':'Food';icon='🍽️';}
      else if(leisure){category='family';label='Family activity';icon='🌳';}
      else if(tourism){category='sight';label='Sightseeing';icon='📍';}
      const name=t.name||t['name:en']||`${label} (unnamed on OSM)`;
      result.push({id:`${el.type}/${el.id}`,name,category,categoryLabel:label,icon,lat:Number(plat),lon:Number(plon),tags:t,address:[t['addr:housenumber'],t['addr:street'],t['addr:city']].filter(Boolean).join(' ')});
    }
    return result;
  };
  const getRoute = async (start,dest) => {
    const url=`https://router.project-osrm.org/route/v1/driving/${start.lon},${start.lat};${dest.lon},${dest.lat}?overview=full&geometries=geojson&steps=true`;
    const r=await fetch(url);if(!r.ok)throw new Error('Driving route service is unavailable.');
    const data=await r.json();if(data.code!=='Ok'||!data.routes?.length)throw new Error('No driving route found between those places.');
    return data.routes[0];
  };
  const getPrayerTimes = async (coords,date) => {
    const stamp=Math.floor(new Date(`${date||new Date().toISOString().slice(0,10)}T12:00:00`).getTime()/1000);
    const r=await fetch(`https://api.aladhan.com/v1/timings/${stamp}?latitude=${coords.lat}&longitude=${coords.lon}&method=2`);
    if(!r.ok)throw new Error('Prayer time service is unavailable.');const d=await r.json();if(d.code!==200)throw new Error('Could not load prayer times.');
    return d.data.timings;
  };
  const getWeather = async (coords,date,days=3) => {
    const start=date||new Date().toISOString().slice(0,10);
    const r=await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=${Math.min(16,Math.max(1,days))}&start_date=${start}&end_date=${start}`);
    if(!r.ok)throw new Error('Weather forecast is not available for that date.');return r.json();
  };
  const fmtDuration = seconds => {const m=Math.round(seconds/60);return `${Math.floor(m/60)} hr ${m%60} min`;};
  const weatherText = code => code===0?'Clear':code<=3?'Partly cloudy':[45,48].includes(code)?'Fog':[51,53,55,61,63,65,80,81,82].includes(code)?'Rain':[71,73,75,85,86].includes(code)?'Snow':[95,96,99].includes(code)?'Thunderstorm':'Variable';
  const categoryIcon = c => ({masjid:'🕌',halal:'🍽️',food:'🍴',sight:'📍',family:'🌳'})[c]||'📍';
  const renderPois = (list,target='poiList') => {
    if(!list.length){$(target).innerHTML='<div class="empty-state">No matching mapped places were found in this search area.</div>';return;}
    $(target).innerHTML=list.slice(0,80).map(p=>`<article class="poi-item"><span class="poi-type">${categoryIcon(p.category)}</span><div><strong>${esc(p.name)}</strong><small>${esc(p.categoryLabel)}${p.address?' · '+esc(p.address):''}</small><small>${p.category==='halal'?'OSM halal tag — verify directly with the venue.':p.category==='masjid'?'Mapped place of worship — confirm access and prayer facilities.':'OpenStreetMap listing — verify details before travelling.'}</small><a href="https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lon}#map=17/${p.lat}/${p.lon}" target="_blank" rel="noopener">View on OpenStreetMap ↗</a></div></article>`).join('');
  };
  const renderPrayer = (times,date,driveStart,driveEnd) => {
    const keys=['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'];
    const toMinutes = value => { const m=String(value||'').match(/(\d{1,2}):(\d{2})/); return m?Number(m[1])*60+Number(m[2]):null; };
    const startMin=driveStart.getHours()*60+driveStart.getMinutes();
    const endMin=startMin+Math.round((driveEnd-driveStart)/60000);
    $('prayerTimeline').innerHTML=keys.map((k,i)=>{
      const at=toMinutes(times[k]), next=i<keys.length-1?toMinutes(times[keys[i+1]]):null;
      const windowEnd=next===null?at+90:next;
      const overlaps=at!==null&&at<endMin&&windowEnd>startMin;
      return `<div class="timeline-item prayer ${overlaps?'overlap':''}"><small>${k==='Sunrise'?'Sunrise':`Prayer · ${k}`}</small><strong>${esc(times[k]||'—')}</strong><small>${overlaps?'Overlaps estimated drive':esc(date)}</small></div>`;
    }).join('');
    $('prayerDateLabel').textContent=`Local destination times · ${date} · highlighted cards overlap estimated driving`;
  };
  const makeItinerary = (route,pois,prayers,departAt,buffer) => {
    const start=new Date(departAt), duration=route.duration*buffer, end=new Date(start.getTime()+duration*1000);
    const candidates=pois.filter(p=>['masjid','halal','family','sight'].includes(p.category));
    const chosen=[]; const add=(cat,label,time)=>{const options=candidates.filter(p=>p.category===cat&&!chosen.some(x=>x.id===p.id)).slice(0,3);if(options.length){chosen.push(options[0]);return {label,time,selected:options[0],options};}return null;};
    const items=[{label:'Depart',time:start.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),selected:null,options:[]}];
    const firstPrayer=['Dhuhr','Asr','Maghrib'].find(k=>prayers[k]);
    const pTime=firstPrayer?prayers[firstPrayer]:null;
    if(pTime)items.push({label:`Prayer window · ${firstPrayer}`,time:pTime,selected:null,options:[]});
    const food=add('halal','Food stop','On route');if(food)items.push(food);
    const masjid=add('masjid','Masjid / prayer stop','On route');if(masjid)items.push(masjid);
    const activity=add('family','Family activity','At destination')||add('sight','Sightseeing','At destination');if(activity)items.push(activity);
    items.push({label:'Estimated arrival',time:end.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}),selected:null,options:[]});
    return [{day:1,date:departAt.slice(0,10),items}];
  };
  const renderItinerary = () => {
    if(!state.itinerary.length){$('itinerary').innerHTML='<div class="empty-state">No itinerary generated yet.</div>';return;}
    $('itinerary').innerHTML=state.itinerary.map(day=>`<div class="itinerary-day"><strong>Day ${day.day} · ${esc(day.date)}</strong>${day.items.map((item,i)=>`<div class="itinerary-stop"><span class="stop-time">${esc(item.time)}</span><div class="stop-main"><strong>${esc(item.label)}</strong>${item.selected?`<div class="tiny muted">${esc(item.selected.name)}</div>`:''}${item.options?.length>1?`<select class="swap-select" data-day="${day.day}" data-item="${i}">${item.options.map(p=>`<option value="${esc(p.id)}" ${p.id===item.selected.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select>`:''}</div></div>`).join('')}</div>`).join('');
    document.querySelectorAll('.swap-select').forEach(sel=>sel.addEventListener('change',()=>{const d=state.itinerary.find(x=>x.day===Number(sel.dataset.day));const item=d.items[Number(sel.dataset.item)];item.selected=item.options.find(p=>p.id===sel.value);renderItinerary();}));
  };
  const buildTrip = async () => {
    const startText=$('startCity').value.trim(),destText=$('destination').value.trim(),date=$('departDate').value||new Date().toISOString().slice(0,10);
    if(!startText||!destText)return setMessage('routeStatus','Enter both a starting point and destination.',true);
    $('buildRouteBtn').disabled=true;setMessage('routeStatus','Finding locations, route, prayer times, and verified places…');
    try{
      const [start,dest]=await Promise.all([geocode(startText),geocode(destText)]);state.startCoords=start;state.destinationCoords=dest;
      const [route,prayers,weather,pois]=await Promise.all([getRoute(start,dest),getPrayerTimes(dest,date),getWeather(dest,date),getOverpass(dest.lat,dest.lon,22000)]);
      state.route=route;state.prayers=prayers;state.weather=weather;state.pois=pois;
      if($('findAlongRoute').checked){
        const coords=route.geometry.coordinates;const mid=coords[Math.floor(coords.length/2)];
        try{const along=await getOverpass(mid[1],mid[0],9000);const seen=new Set(pois.map(p=>p.id));along.forEach(p=>{if(!seen.has(p.id)){pois.push(p);seen.add(p.id);}});}catch(e){console.warn('Along-route POI search:',e);}
      }
      const factor=Number($('bufferSelect').value), depart=`${date}T${$('departTime').value||'08:00'}`;
      state.itinerary=makeItinerary(route,pois,prayers,depart,factor);
      const km=(route.distance/1000).toFixed(0),eta=route.duration*factor;
      $('routeSummary').innerHTML=`<div class="stat-grid" style="margin:0;grid-template-columns:repeat(3,1fr)"><div><small class="muted">Distance</small><strong>${km} km</strong></div><div><small class="muted">Drive time</small><strong>${fmtDuration(route.duration)}</strong></div><div><small class="muted">Buffered estimate</small><strong>${fmtDuration(eta)}</strong></div></div><p class="tiny muted" style="margin:14px 0 0">OSRM estimate × ${factor===1?'normal':factor===1.15?'1.15 moderate':'1.30 heavy'} buffer. This is not live traffic data and excludes unplanned delays.</p>`;
      renderPois(pois);renderPrayer(prayers,date,new Date(depart),new Date(new Date(depart).getTime()+eta*1000));renderItinerary();addMarkers(state.map,'map',pois,{coordinates:route.geometry.coordinates});
      $('mapCaption').textContent=`${startText} → ${destText}`;$('saveTripBtn').disabled=false;
      const waypoints=state.itinerary[0].items.filter(x=>x.selected).map(x=>x.selected);
      const url=new URL('https://www.google.com/maps/dir/');url.searchParams.set('api','1');url.searchParams.set('origin',startText);url.searchParams.set('destination',destText);if(waypoints.length)url.searchParams.set('waypoints',waypoints.map(x=>`${x.lat},${x.lon}`).join('|'));url.searchParams.set('travelmode','driving');
      state.lastGoogleUrl=url.toString();$('googleMapsBtn').disabled=false;
      setMessage('routeStatus',`Route ready. ${pois.length} mapped places found around your destination and route.`);
      $('weatherSummary').textContent=weather.daily?.time?.length?`${date}: ${weatherText(weather.daily.weather_code[0])}, ${weather.daily.temperature_2m_min[0]}–${weather.daily.temperature_2m_max[0]}°C, rain chance ${weather.daily.precipitation_probability_max[0]??'—'}%.`:'Forecast not available for this date.';
      makePackingList();
    }catch(e){setMessage('routeStatus',e.message||'Could not build the route.',true);}
    finally{$('buildRouteBtn').disabled=false;}
  };
  const saveTrip = () => {
    if(!state.route)return;const trip={id:Date.now(),start:$('startCity').value,destination:$('destination').value,date:$('departDate').value||new Date().toISOString().slice(0,10),distance:state.route.distance,duration:state.route.duration,itinerary:state.itinerary,pois:state.pois,createdAt:new Date().toISOString()};
    state.profile.trips.unshift(trip);saveCurrent();updateDashboard();toast('Trip saved to this device.');
  };
  const discoverExplore = async () => {
    const place=$('explorePlace').value.trim();if(!place)return toast('Enter a place to explore.');
    $('exploreBtn').disabled=true;
    try{const loc=await geocode(place);const pois=await getOverpass(loc.lat,loc.lon,18000);state.explorePois=pois;state.exploreCenter=loc;addMarkers(state.exploreMap,'explore',pois);state.exploreMap.flyTo({center:[loc.lon,loc.lat],zoom:12});filterExplore();}
    catch(e){toast(e.message||'Could not discover places.');}finally{$('exploreBtn').disabled=false;}
  };
  const filterExplore=()=>{const filter=$('poiFilter').value;const list=state.explorePois||[];renderPois(filter==='all'?list:list.filter(p=>p.category===filter),'explorePoiList');};
  const saveApiKey=()=>{
    const key=$('apiKey').value.trim();if(!key.startsWith('sk-or-'))return setMessage('aiSetupMessage','That does not look like an OpenRouter key. Check the key and try again.',true);
    state.profile.apiKey=key;state.profile.model=$('modelSelect').value||DEFAULT_MODEL;saveCurrent();
    $('aiSetup').classList.add('hidden');$('aiWorkspace').classList.remove('hidden');$('editKeyBtn').classList.remove('hidden');toast('AI connection saved in this browser.');
  };
  const editApiKey=()=>{
    if(confirm('Clear the saved OpenRouter key from this browser?')){state.profile.apiKey='';saveCurrent();$('aiWorkspace').classList.add('hidden');$('aiSetup').classList.remove('hidden');$('editKeyBtn').classList.add('hidden');$('apiKey').value='';}
    else{$('aiWorkspace').classList.add('hidden');$('aiSetup').classList.remove('hidden');$('editKeyBtn').classList.add('hidden');$('apiKey').value=state.profile.apiKey;}
  };
  const contextForAI=()=>({
    firstName:state.profile.name,
    familyPreferences:state.profile.preferences,
    destination:$('destination').value||null,
    route:state.route?{distanceMeters:state.route.distance,estimatedDriveSeconds:state.route.duration,bufferMultiplier:Number($('bufferSelect').value)}:null,
    forecast:state.weather?.daily||null,
    prayerTimes:state.prayers||null,
    verifiedOverpassPlaces:(state.pois||[]).map(p=>({name:p.name,category:p.category,categoryLabel:p.categoryLabel,lat:p.lat,lon:p.lon,address:p.address||null,osmId:p.id})),
    itinerary:state.itinerary
  });
  const appendChat=(text,who)=>{const div=document.createElement('div');div.className=who==='user'?'user-bubble':'assistant-bubble';div.textContent=text;$('chatMessages').appendChild(div);$('chatMessages').scrollTop=$('chatMessages').scrollHeight;};
  const askAI=async(prompt)=>{
    if(!state.profile.apiKey)return toast('Connect OpenRouter first.');
    if(!prompt.trim())return;
    appendChat(prompt,'user');state.chatHistory.push({role:'user',content:prompt});
    const send=$('chatForm').querySelector('button');send.disabled=true;appendChat('Planning with your verified trip context…','assistant');
    const pending=$('chatMessages').lastElementChild;
    const system=`You are SafarPilot, an Islamic family travel planning assistant. Always greet the user with exactly "Assalamu Alaikum, ${state.profile.name}" at the beginning of your first response in a conversation. You must ONLY recommend places, masjids, and restaurants explicitly provided in the verified map data context. Never invent or guess a business name or address. If a suitable place is absent, say no verified place is present in the supplied data. Distinguish halal-tagged OpenStreetMap data from religious certification; never claim a venue is Zabihah-certified unless the context explicitly says so. Treat map pins as user-supplied mapped data, not proof that a place is open or suitable. Use the supplied weather and prayer times; do not fabricate them. Respect the family's accessibility, children, food, detour, and pace preferences. Clearly identify assumptions and ask for missing details rather than inventing facts. Provide practical day-by-day plans, and when suggesting alternatives use only the provided pins.`;
    try{
      const messages=[{role:'system',content:system+'\n\nTRIP DATA JSON:\n'+JSON.stringify(contextForAI())},...state.chatHistory.slice(-12)];
      const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Authorization':`Bearer ${state.profile.apiKey}`,'Content-Type':'application/json','HTTP-Referer':location.href,'X-Title':'SafarPilot'},body:JSON.stringify({model:state.profile.model||DEFAULT_MODEL,messages,temperature:.3})});
      const data=await response.json();if(!response.ok)throw new Error(data.error?.message||`OpenRouter request failed (${response.status}).`);
      const answer=data.choices?.[0]?.message?.content;if(!answer)throw new Error('The AI returned an empty response.');
      pending.textContent=answer;state.chatHistory.push({role:'assistant',content:answer});
    }catch(e){pending.textContent=`I couldn't complete that request: ${e.message}`;}
    finally{send.disabled=false;}
  };
  const makePackingList=()=>{
    const p=state.profile.preferences,weather=state.weather?.daily,items=[
      ['Travel prayer mats',true],['Wudu-friendly shoes / easy footwear',true],['Modest layers for changing conditions',true],['Qibla / prayer-time plan',true],['Water bottles and refillable cups',true],['Snacks for children',!!p.kidsAges],['Medication and personal essentials',true],['Wet wipes, tissues, and hand sanitizer',true],['Chargers and power bank',true],['Child comfort items / stroller gear',!!p.stroller]
    ];
    if(weather?.weather_code?.[0]>=51)items.unshift(['Rain jackets and compact umbrellas',true]);
    if(weather?.temperature_2m_max?.[0]>=27)items.unshift(['Sun protection, hats, and sunscreen',true]);
    if(weather?.temperature_2m_min?.[0]<=8)items.unshift(['Warm layers and blankets',true]);
    const key=`safarpilot_packing_${state.profile.id}`;const checked=safeParse(localStorage.getItem(key),{});
    $('packingList').innerHTML=items.filter(x=>x[1]).map(([label])=>`<label class="packing-item"><input type="checkbox" data-pack="${esc(label)}" ${checked[label]?'checked':''}><span>${esc(label)}</span></label>`).join('');
    document.querySelectorAll('[data-pack]').forEach(c=>c.addEventListener('change',()=>{const obj=safeParse(localStorage.getItem(key),{});obj[c.dataset.pack]=c.checked;localStorage.setItem(key,JSON.stringify(obj));}));
  };
  const exportBackup=()=>{
    const payload={format:'SafarPilot backup',version:1,exportedAt:new Date().toISOString(),profile:{...state.profile}};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`safarpilot-${state.profile.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-backup.json`;a.click();URL.revokeObjectURL(url);setMessage('backupMessage','Backup exported. Keep the file somewhere private.');
  };
  const importBackup=async(file)=>{
    try{const data=safeParse(await file.text(),null);const p=data?.profile;if(data?.format!=='SafarPilot backup'||!p?.name||!p?.preferences||!p?.settings)throw new Error('This file is not a valid SafarPilot backup.');
      if(!confirm(`Import backup for ${p.name}? This replaces the current profile's saved information.`))return;
      const imported={...p,id:state.profile.id,passwordHash:state.profile.passwordHash,passwordSalt:state.profile.passwordSalt};state.profile=imported;saveCurrent();applySettings();hydrateProfileForm();refreshHeader();updateDashboard();setMessage('backupMessage','Backup imported successfully.');
    }catch(e){setMessage('backupMessage',e.message,true);}
  };
  const renderSwitcher=()=>{$('switcherProfiles').innerHTML=profileList().map(p=>`<button class="text-btn" data-switch="${esc(p.id)}">${esc(p.name)}${p.id===state.profile.id?' · current':''}</button>`).join('');document.querySelectorAll('[data-switch]').forEach(b=>b.addEventListener('click',async()=>{const p=state.profiles[b.dataset.switch];if(p.id===state.profile.id){$('switcherMenu').classList.add('hidden');return;}const pass=prompt(`Enter the local password/PIN for ${p.name}:`);if(pass===null)return;if((await hashPassword(pass,p.passwordSalt)).hash!==p.passwordHash)return toast('Incorrect local password/PIN.');activateProfile(p);}));};
  const lockApp=()=>{saveCurrent();state.profile=null;state.activeId=null;$('appShell').classList.add('hidden');$('loginScreen').classList.remove('hidden');$('profileName').value='';$('profilePassword').value='';delete $('profileName').dataset.profileId;renderLoginProfiles();};
  const saveTheme=(key,value)=>{state.profile.settings[key]=value;saveCurrent();applySettings();};
  const setModeButtons=(prefix,mode)=>{const a=$(prefix+'2dBtn'),b=$(prefix+'3dBtn');if(a&&b){a.classList.toggle('selected',mode==='2d');b.classList.toggle('selected',mode==='3d');}};
  const wire=()=>{
    $('unlockBtn').addEventListener('click',unlock);$('createBtn').addEventListener('click',create);$('profilePassword').addEventListener('keydown',e=>{if(e.key==='Enter')unlock();});
    document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
    document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.go)));
    $('customizeBtn').addEventListener('click',()=>{$('customizeMenu').classList.toggle('hidden');$('switcherMenu').classList.add('hidden');});
    $('profileSwitcher').addEventListener('click',()=>{$('switcherMenu').classList.toggle('hidden');$('customizeMenu').classList.add('hidden');});
    $('modeSelect').addEventListener('change',e=>saveTheme('mode',e.target.value));$('themeSelect').addEventListener('change',e=>saveTheme('theme',e.target.value));$('sizeSelect').addEventListener('change',e=>saveTheme('size',e.target.value));
    $('lockBtn').addEventListener('click',lockApp);$('newProfileBtn').addEventListener('click',lockApp);
    $('saveProfileBtn').addEventListener('click',savePreferences);$('buildRouteBtn').addEventListener('click',buildTrip);$('saveTripBtn').addEventListener('click',saveTrip);
    $('googleMapsBtn').addEventListener('click',()=>{if(state.lastGoogleUrl)window.open(state.lastGoogleUrl,'_blank','noopener');});
    $('map2dBtn').addEventListener('click',()=>{state.mapMode='2d';setMapProjection(state.map,'2d');setModeButtons('map',state.mapMode);});
    $('map3dBtn').addEventListener('click',()=>{state.mapMode='3d';setMapProjection(state.map,'3d');setModeButtons('map',state.mapMode);});
    $('explore2dBtn').addEventListener('click',()=>{state.exploreMode='2d';setMapProjection(state.exploreMap,'2d');setModeButtons('explore',state.exploreMode);});
    $('explore3dBtn').addEventListener('click',()=>{state.exploreMode='3d';setMapProjection(state.exploreMap,'3d');setModeButtons('explore',state.exploreMode);});
    $('exploreBtn').addEventListener('click',discoverExplore);$('poiFilter').addEventListener('change',filterExplore);
    $('saveKeyBtn').addEventListener('click',saveApiKey);$('editKeyBtn').addEventListener('click',editApiKey);
    $('chatForm').addEventListener('submit',e=>{e.preventDefault();const v=$('chatInput').value.trim();if(v){$('chatInput').value='';askAI(v);}});
    document.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',()=>askAI(b.dataset.prompt)));
    $('generatePackingBtn').addEventListener('click',makePackingList);$('exportBtn').addEventListener('click',exportBackup);
    $('importFile').addEventListener('change',e=>{if(e.target.files[0])importBackup(e.target.files[0]);e.target.value='';});
    $('clearTripsBtn').addEventListener('click',()=>{if(confirm('Delete all saved trips from this profile?')){state.profile.trips=[];saveCurrent();updateDashboard();toast('Saved trips cleared.');}});
    document.addEventListener('click',e=>{if(!e.target.closest('#customizeMenu,#customizeBtn'))$('customizeMenu').classList.add('hidden');if(!e.target.closest('#switcherMenu,#profileSwitcher'))$('switcherMenu').classList.add('hidden');});
  };
  const boot=()=>{
    state.profiles=readDB();renderLoginProfiles();wire();
    const active=localStorage.getItem(ACTIVE_KEY);if(active&&state.profiles[active]){const p=state.profiles[active];$('profileName').value=p.name;/* Do not silently bypass local PIN on reload. */ $('loginMessage').textContent=`Welcome back, ${p.name}. Enter your local password/PIN to unlock.`;}
    const today=new Date().toISOString().slice(0,10);$('departDate').value=today;
    $('profileName').addEventListener('input',()=>delete $('profileName').dataset.profileId);
  };
  boot();
})();