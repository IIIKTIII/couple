(function () {
  'use strict';

  // ==================== APP STATE ====================
  let state = null;
  let activeTab = 'map';

  // Map engines
  let mapMode = 'custom'; // 'custom' | 'taiwan' | 'osm'
  let customMap = null;
  let leafletMap = null;
  let leafletTileLayer = null;
  let markersLayer = null;
  let routeLayer = null;
  let currentRouteLatLngs = [];
  let selectedPlaceId = null;
  let isPickingOnMap = false;

  // Cloud sync (direct, no passcode)
  let cloudEnabled = false;
  let lastCloudUpdatedAt = 0;
  let syncPollTimer = null;

  // Filters
  let mapFilter = 'all';
  let mapSearch = '';
  let tripSearch = '';
  let tripSort = 'newest';
  let albumCat = 'all';
  let albumPlace = 'all';
  let todoStatusFilter = 'all';
  let todoCatFilter = 'all';

  // Lightbox state
  let lightboxPhotos = [];
  let lightboxIndex = 0;

  // ==================== HELPERS ====================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function showToast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function setSyncBadge(status, text) {
    const dot = $('#syncDot');
    dot.className = `sync-dot ${status}`;
    $('#syncLabel').textContent = text;
  }

  async function persist() {
    await window.CoupleDB.saveState(state);
    updateHeaderAndCounts();
    if (cloudEnabled) {
      pushToCloud();
    }
  }

  function getPlaceById(id) {
    return state.places.find((p) => p.id === id) || null;
  }

  function getPhotosByPlaceId(placeId) {
    return state.photos.filter((ph) => ph.placeId === placeId);
  }

  function getTripsByPlaceId(placeId) {
    return state.trips.filter(
      (tr) => Array.isArray(tr.stops) && tr.stops.some((s) => s.placeId === placeId)
    );
  }

  function starsHtml(rating = 5) {
    const r = Math.max(1, Math.min(5, Number(rating) || 5));
    return '★'.repeat(r) + '☆'.repeat(5 - r);
  }

  // ==================== CLOUD SYNC ====================
  async function checkCloudAvailability() {
    if (location.protocol === 'file:') return { cloudAvailable: false };
    try {
      const res = await fetch('/api/sync?action=status', { cache: 'no-store' });
      if (!res.ok) return { cloudAvailable: false };
      return await res.json();
    } catch {
      return { cloudAvailable: false };
    }
  }

  async function pushToCloud() {
    if (!cloudEnabled) return;
    setSyncBadge('syncing', '同步中...');
    try {
      const res = await fetch('/api/sync?action=push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ state }),
      });
      if (!res.ok) throw new Error('push failed');
      const data = await res.json();
      lastCloudUpdatedAt = data.updatedAt || Date.now();
      setSyncBadge('synced', '雲端已同步');
    } catch (err) {
      console.warn('Cloud push error:', err);
      setSyncBadge('local', '同步重試中');
    }
  }

  async function pullFromCloud(showNotice = false) {
    if (!cloudEnabled) return;
    try {
      const res = await fetch('/api/sync?action=pull', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.state && data.updatedAt && data.updatedAt > lastCloudUpdatedAt) {
        state = data.state;
        lastCloudUpdatedAt = data.updatedAt;
        await window.CoupleDB.saveState(state);
        renderAll();
        if (showNotice) showToast('已從雲端更新最新回憶 ☁️');
      } else if (!data.state && lastCloudUpdatedAt === 0) {
        // First time cloud is empty: seed with current state
        await pushToCloud();
      } else if (showNotice) {
        showToast('目前已經是最新狀態 ☁️');
      }
      setSyncBadge('synced', '雲端已同步');
    } catch (err) {
      console.warn('Cloud pull error:', err);
    }
  }

  function startCloudPolling() {
    clearInterval(syncPollTimer);
    syncPollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        pullFromCloud(false);
      }
    }, 15000);
  }

  // ==================== INITIALIZATION ====================
  async function init() {
    const saved = await window.CoupleDB.loadState();
    if (saved && saved.settings && Array.isArray(saved.places)) {
      state = saved;
    } else {
      state = window.CoupleSampleData.createSampleData();
      await window.CoupleDB.saveState(state);
    }

    initCustomVectorMap();
    bindEvents();
    renderAll();

    // Auto-connect Netlify Cloud Sync without passcode
    const cloudInfo = await checkCloudAvailability();
    if (cloudInfo.cloudAvailable) {
      cloudEnabled = true;
      await pullFromCloud(false);
      startCloudPolling();
    } else {
      setSyncBadge('local', '本機模式');
    }
  }

  function renderAll() {
    updateHeaderAndCounts();
    populatePlaceSelects();
    renderMapAndSidebar();
    renderTrips();
    renderAlbum();
    renderTodos();
  }

  function updateHeaderAndCounts() {
    const s = state.settings;
    const names = s.partnerA && s.partnerB ? ` · ${s.partnerA} & ${s.partnerB}` : '';
    $('#siteTitle').textContent = s.siteTitle || '我們的小宇宙';
    document.title = `${s.siteTitle || '我們的小宇宙'}${names}`;

    $('#countMap').textContent = state.places.length;
    $('#countTrips').textContent = state.trips.length;
    $('#countAlbum').textContent = state.photos.length;
    $('#countTodos').textContent = state.todos.filter((t) => !t.done).length;
  }

  function populatePlaceSelects() {
    const options = state.places
      .map((p) => `<option value="${escapeHtml(p.id)}">${p.status === 'wishlist' ? '✨ ' : '♥ '}${escapeHtml(p.name)}</option>`)
      .join('');

    $('#photoPlaceId').innerHTML = `<option value="">不連結地點</option>${options}`;
    $('#todoPlaceId').innerHTML = `<option value="">不關聯地點</option>${options}`;

    const prevAlbumPlace = $('#albumPlaceFilter').value || 'all';
    $('#albumPlaceFilter').innerHTML = `<option value="all">所有地點</option>${options}`;
    if (prevAlbumPlace === 'all' || state.places.some((p) => p.id === prevAlbumPlace)) {
      $('#albumPlaceFilter').value = prevAlbumPlace;
    }
  }

  // ==================== TABS ====================
  function switchTab(tabName) {
    activeTab = tabName;
    $$('.nav-btn').forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    $$('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });

    if (tabName === 'map') {
      setTimeout(() => {
        if (mapMode === 'custom' && customMap) customMap.invalidateSize();
        if (mapMode !== 'custom' && leafletMap) leafletMap.invalidateSize();
      }, 60);
    }
  }

  // ==================== MAP MODULE (SELF-BUILT + FREE ONLINE TILES) ====================
  function initCustomVectorMap() {
    customMap = new window.CustomVectorMap($('#customVectorMap'), {
      onPinClick: (placeId) => selectPlace(placeId, true),
      onMapClick: ({ lat, lng }) => {
        stopMapPickMode();
        openPlaceModal(null, { lat, lng });
      },
    });
  }

  function ensureLeafletMap() {
    if (leafletMap) return true;
    if (typeof L === 'undefined') {
      showToast('目前無法載入線上地圖套件，已為你保持內建手帳地圖');
      return false;
    }

    leafletMap = L.map('leafletMap', { zoomControl: true }).setView([23.8, 121.0], 8);
    markersLayer = L.layerGroup().addTo(leafletMap);
    routeLayer = L.layerGroup().addTo(leafletMap);

    leafletMap.on('click', (e) => {
      if (!isPickingOnMap) return;
      const { lat, lng } = e.latlng;
      stopMapPickMode();
      openPlaceModal(null, { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
    });
    return true;
  }

  function setMapMode(mode) {
    if (mode !== 'custom') {
      const ok = ensureLeafletMap();
      if (!ok) return;
    }

    mapMode = mode;
    $$('#mapModeSwitcher .mode-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.mapMode === mode)
    );

    if (mode === 'custom') {
      $('#customVectorMap').classList.remove('hidden');
      $('#leafletMap').classList.add('hidden');
      setTimeout(() => customMap?.invalidateSize(), 40);
    } else {
      $('#customVectorMap').classList.add('hidden');
      $('#leafletMap').classList.remove('hidden');

      if (leafletTileLayer) {
        leafletMap.removeLayer(leafletTileLayer);
      }

      if (mode === 'taiwan') {
        // Official Taiwan NLSC EMAP (100% free, Traditional Chinese, NO API key!)
        leafletTileLayer = L.tileLayer(
          'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}',
          {
            attribution: '&copy; 內政部國土測繪中心 NLSC',
            maxZoom: 19,
          }
        ).addTo(leafletMap);
      } else {
        // Standard OpenStreetMap (100% free, NO API key!)
        leafletTileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(leafletMap);
      }

      setTimeout(() => {
        leafletMap.invalidateSize();
        renderLeafletMarkersAndRoute(getFilteredPlaces());
      }, 60);
    }
  }

  function createPinIcon(status) {
    const cls = status === 'wishlist' ? 'wishlist' : 'visited';
    const symbol = status === 'wishlist' ? '★' : '♥';
    return L.divIcon({
      className: 'couple-pin-wrapper',
      html: `<div class="couple-pin ${cls}"><span class="couple-pin-inner">${symbol}</span></div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 36],
      popupAnchor: [0, -34],
    });
  }

  function getFilteredPlaces() {
    return state.places.filter((p) => {
      if (mapFilter !== 'all' && p.status !== mapFilter) return false;
      if (mapSearch) {
        const q = mapSearch.toLowerCase();
        const hay = `${p.name} ${p.city || ''} ${p.note || ''} ${p.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderLeafletMarkersAndRoute(filtered) {
    if (!leafletMap || !markersLayer) return;
    markersLayer.clearLayers();

    filtered.forEach((p) => {
      if (typeof p.lat !== 'number' || typeof p.lng !== 'number' || Number.isNaN(p.lat) || Number.isNaN(p.lng)) {
        return;
      }
      const marker = L.marker([p.lat, p.lng], { icon: createPinIcon(p.status) });
      marker.bindTooltip(`${p.status === 'wishlist' ? '✨ ' : '♥ '}${escapeHtml(p.name)}`, {
        direction: 'top',
        offset: [0, -32],
      });
      marker.on('click', () => selectPlace(p.id));
      marker.addTo(markersLayer);
    });

    routeLayer.clearLayers();
    if (currentRouteLatLngs.length >= 2) {
      L.polyline(currentRouteLatLngs, {
        color: '#e06b7b',
        weight: 4,
        opacity: 0.85,
        dashArray: '8, 8',
      }).addTo(routeLayer);
    }
  }

  function renderMapAndSidebar() {
    const filtered = getFilteredPlaces();

    const visitedCount = state.places.filter((p) => p.status === 'visited').length;
    const wishCount = state.places.filter((p) => p.status === 'wishlist').length;
    $('#mapSubtitle').textContent = `已收集 ${visitedCount} 個回憶足跡 · ${wishCount} 個想去地點`;

    const listEl = $('#placeList');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><div class="empty-emoji">📍</div><p>目前沒有符合條件的地點</p></div>`;
    } else {
      listEl.innerHTML = filtered
        .map((p) => {
          const photos = getPhotosByPlaceId(p.id);
          const thumbHtml = photos.length
            ? `<img class="place-thumb" src="${photos[0].dataUrl}" alt="${escapeHtml(p.name)}" />`
            : `<div class="place-thumb">${p.status === 'wishlist' ? '✨' : '📍'}</div>`;

          return `
            <article class="place-card ${selectedPlaceId === p.id ? 'selected' : ''}" data-place-id="${escapeHtml(p.id)}">
              ${thumbHtml}
              <div class="place-card-info">
                <div class="place-card-top">
                  <span class="place-card-title">${escapeHtml(p.name)}</span>
                  <span class="status-badge ${p.status}">${p.status === 'wishlist' ? '想去' : '已去過'}</span>
                </div>
                <div class="place-card-meta">${escapeHtml(p.city || p.category || '')}${p.date ? ` · ${escapeHtml(p.date)}` : ''}${
            photos.length ? ` · 📷 ${photos.length}` : ''
          }</div>
                ${p.note ? `<p class="place-card-note">${escapeHtml(p.note)}</p>` : ''}
              </div>
            </article>
          `;
        })
        .join('');
    }

    // Update both map engines
    if (customMap) {
      customMap.setPlaces(filtered, selectedPlaceId);
      customMap.setRoute(currentRouteLatLngs);
    }
    if (leafletMap) {
      renderLeafletMarkersAndRoute(filtered);
    }

    if (selectedPlaceId) {
      const stillExists = getPlaceById(selectedPlaceId);
      if (stillExists) {
        renderPlaceDetailDrawer(stillExists);
      } else {
        closePlaceDrawer();
      }
    }
  }

  function selectPlace(placeId, shouldFly = true) {
    const place = getPlaceById(placeId);
    if (!place) return;
    selectedPlaceId = placeId;

    if (activeTab !== 'map') {
      switchTab('map');
    }

    $$('.place-card').forEach((c) => c.classList.toggle('selected', c.dataset.placeId === placeId));
    if (customMap) customMap.setSelectedId(placeId);

    if (shouldFly && typeof place.lat === 'number' && typeof place.lng === 'number') {
      if (mapMode === 'custom' && customMap) {
        customMap.flyTo(place.lat, place.lng, 12);
      } else if (leafletMap) {
        leafletMap.flyTo([place.lat, place.lng], Math.max(leafletMap.getZoom(), 13), { duration: 0.8 });
      }
    }

    renderPlaceDetailDrawer(place);
  }

  function renderPlaceDetailDrawer(place) {
    const drawer = $('#placeDetailDrawer');
    const photos = getPhotosByPlaceId(place.id);
    const linkedTrips = getTripsByPlaceId(place.id);

    const photosHtml = photos.length
      ? `<div class="drawer-photo-grid">
          ${photos
            .map(
              (ph, idx) =>
                `<img src="${ph.dataUrl}" alt="${escapeHtml(ph.caption || place.name)}" data-drawer-photo-idx="${idx}" />`
            )
            .join('')}
         </div>`
      : `<p class="muted-text" style="margin-bottom:12px;">這個地點還沒有照片，點下方按鈕就能馬上上傳！</p>`;

    const tripsHtml = linkedTrips.length
      ? linkedTrips
          .map(
            (tr) => `
          <div style="padding:10px 12px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:var(--surface-warm);display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div>
              <div style="font-weight:600;font-size:0.9rem;">${escapeHtml(tr.title)}</div>
              <div class="muted-text" style="font-size:0.78rem;">${escapeHtml(tr.startDate)}</div>
            </div>
            <button class="btn btn-secondary btn-sm" data-view-trip-route="${escapeHtml(tr.id)}">看路線</button>
          </div>`
          )
          .join('')
      : '';

    $('#placeDetailContent').innerHTML = `
      <span class="status-badge ${place.status}" style="margin-bottom:8px;display:inline-block;">
        ${place.status === 'wishlist' ? '✨ 未來想去清單' : '♥ 已去過的回憶'}
      </span>
      <h3 class="drawer-title">${escapeHtml(place.name)}</h3>
      <div class="drawer-meta-row">
        ${place.city ? `<span>📍 ${escapeHtml(place.city)}</span>` : ''}
        ${place.category ? `<span>🏷️ ${escapeHtml(place.category)}</span>` : ''}
        ${place.date ? `<span>📅 ${escapeHtml(place.date)}</span>` : ''}
        <span style="color:var(--gold);">${starsHtml(place.rating)}</span>
      </div>

      ${place.note ? `<div class="drawer-note-box">${escapeHtml(place.note)}</div>` : ''}

      <div class="drawer-section-title">
        <span>📷 地點照片 (${photos.length})</span>
        <button class="btn-link" id="drawerAddPhotoBtn">+ 新增照片到這裡</button>
      </div>
      ${photosHtml}

      ${
        linkedTrips.length
          ? `<div class="drawer-section-title"><span>📖 相關行程記錄 (${linkedTrips.length})</span></div>${tripsHtml}`
          : ''
      }

      <div class="drawer-actions">
        ${
          place.status === 'wishlist'
            ? `<button class="btn btn-primary btn-sm" id="drawerMarkVisitedBtn">♥ 標記為已去過</button>`
            : ''
        }
        <button class="btn btn-secondary btn-sm" id="drawerEditPlaceBtn">✏️ 編輯地點</button>
        <button class="btn btn-danger-outline btn-sm" id="drawerDeletePlaceBtn">🗑️ 刪除</button>
      </div>
    `;

    drawer.classList.remove('hidden');
    drawer.setAttribute('aria-hidden', 'false');

    $$('[data-drawer-photo-idx]').forEach((img) => {
      img.addEventListener('click', () => {
        openLightbox(photos, Number(img.dataset.drawerPhotoIdx));
      });
    });

    $('#drawerAddPhotoBtn')?.addEventListener('click', () => openPhotoModal(place.id));
    $('#drawerEditPlaceBtn')?.addEventListener('click', () => openPlaceModal(place));

    $('#drawerMarkVisitedBtn')?.addEventListener('click', async () => {
      place.status = 'visited';
      if (!place.date) place.date = todayStr();
      await persist();
      renderAll();
      selectPlace(place.id, false);
      showToast(`已將「${place.name}」標記為去過的回憶 ♥`);
    });

    $('#drawerDeletePlaceBtn')?.addEventListener('click', async () => {
      if (!confirm(`確定要刪除「${place.name}」嗎？（該地點的照片仍會保留在相簿中）`)) return;
      state.places = state.places.filter((p) => p.id !== place.id);
      state.photos.forEach((ph) => {
        if (ph.placeId === place.id) ph.placeId = '';
      });
      state.todos.forEach((td) => {
        if (td.placeId === place.id) td.placeId = '';
      });
      state.trips.forEach((tr) => {
        if (Array.isArray(tr.stops)) {
          tr.stops.forEach((s) => {
            if (s.placeId === place.id) s.placeId = '';
          });
        }
      });
      closePlaceDrawer();
      await persist();
      renderAll();
      showToast('已刪除地點');
    });

    $$('[data-view-trip-route]').forEach((btn) => {
      btn.addEventListener('click', () => showTripRouteOnMap(btn.dataset.viewTripRoute));
    });
  }

  function closePlaceDrawer() {
    selectedPlaceId = null;
    $('#placeDetailDrawer').classList.add('hidden');
    $('#placeDetailDrawer').setAttribute('aria-hidden', 'true');
    $$('.place-card').forEach((c) => c.classList.remove('selected'));
    if (customMap) customMap.setSelectedId(null);
  }

  function fitAllPins() {
    const pts = state.places
      .filter((p) => typeof p.lat === 'number' && typeof p.lng === 'number')
      .map((p) => [p.lat, p.lng]);

    if (mapMode === 'custom' && customMap) {
      customMap.fitBounds(pts);
    } else if (leafletMap) {
      if (pts.length === 0) {
        leafletMap.setView([23.8, 121.0], 8);
      } else if (pts.length === 1) {
        leafletMap.flyTo(pts[0], 13);
      } else {
        leafletMap.fitBounds(pts, { padding: [50, 50], maxZoom: 14 });
      }
    }
  }

  function startMapPickMode() {
    isPickingOnMap = true;
    $('#mapPickBanner').classList.remove('hidden');
    $('#leafletMap').classList.add('picking-mode');
    if (customMap) customMap.setPickingMode(true);
    closePlaceDrawer();
  }

  function stopMapPickMode() {
    isPickingOnMap = false;
    $('#mapPickBanner').classList.add('hidden');
    $('#leafletMap').classList.remove('picking-mode');
    if (customMap) customMap.setPickingMode(false);
  }

  function showTripRouteOnMap(tripId) {
    const trip = state.trips.find((t) => t.id === tripId);
    if (!trip) return;

    const stopPlaces = (trip.stops || [])
      .map((s) => getPlaceById(s.placeId))
      .filter((p) => p && typeof p.lat === 'number' && typeof p.lng === 'number');

    if (stopPlaces.length === 0) {
      showToast('這個行程還沒有連結地圖上的景點喔！');
      return;
    }

    switchTab('map');
    currentRouteLatLngs = stopPlaces.map((p) => [p.lat, p.lng]);

    if (customMap) customMap.setRoute(currentRouteLatLngs);
    if (leafletMap) renderLeafletMarkersAndRoute(getFilteredPlaces());

    $('#activeRouteText').textContent = `正在檢視行程路線：${trip.title}`;
    $('#activeRouteBanner').classList.remove('hidden');

    setTimeout(() => {
      if (mapMode === 'custom' && customMap) {
        customMap.fitBounds(currentRouteLatLngs);
      } else if (leafletMap) {
        leafletMap.invalidateSize();
        if (currentRouteLatLngs.length === 1) {
          leafletMap.flyTo(currentRouteLatLngs[0], 13);
        } else {
          leafletMap.fitBounds(currentRouteLatLngs, { padding: [60, 60], maxZoom: 14 });
        }
      }
      selectPlace(stopPlaces[0].id, false);
    }, 100);
  }

  function clearTripRoute() {
    currentRouteLatLngs = [];
    if (customMap) customMap.setRoute([]);
    if (routeLayer) routeLayer.clearLayers();
    $('#activeRouteBanner').classList.add('hidden');
  }

  // ==================== PLACE MODAL & GEOCODING ====================
  function openPlaceModal(place = null, coords = null) {
    $('#placeForm').reset();
    $('#geoSearchResults').classList.add('hidden');
    $('#geoSearchResults').innerHTML = '';

    if (place) {
      $('#placeModalTitle').textContent = '編輯足跡地點';
      $('#placeId').value = place.id;
      $('#placeName').value = place.name || '';
      $('#placeStatus').value = place.status || 'visited';
      $('#placeCity').value = place.city || '';
      $('#placeDate').value = place.date || '';
      $('#placeLat').value = place.lat;
      $('#placeLng').value = place.lng;
      $('#placeCategory').value = place.category || '旅行';
      $('#placeRating').value = place.rating || 5;
      $('#placeNote').value = place.note || '';
    } else {
      $('#placeModalTitle').textContent = '新增足跡地點';
      $('#placeId').value = '';
      $('#placeDate').value = todayStr();
      if (coords) {
        $('#placeLat').value = coords.lat;
        $('#placeLng').value = coords.lng;
      }
    }
    openModal('placeModal');
  }

  async function searchGeocode() {
    const q = $('#placeGeoSearch').value.trim();
    if (!q) {
      showToast('請先輸入想搜尋的地標或地址');
      return;
    }
    const resultsEl = $('#geoSearchResults');
    resultsEl.classList.remove('hidden');
    resultsEl.innerHTML = '<div style="padding:10px;font-size:0.84rem;color:var(--muted);">搜尋座標中...</div>';

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=zh-TW&q=${encodeURIComponent(
        q
      )}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Network error');
      const items = await res.json();
      if (!items.length) {
        resultsEl.innerHTML =
          '<div style="padding:10px;font-size:0.84rem;color:var(--muted);">找不到相符地點，可改用關鍵字或直接在地圖上點選。</div>';
        return;
      }
      resultsEl.innerHTML = items
        .map(
          (item, i) => `
          <button type="button" class="geo-item" data-geo-idx="${i}">
            📍 ${escapeHtml(item.display_name)}
          </button>`
        )
        .join('');

      $$('.geo-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = items[Number(btn.dataset.geoIdx)];
          $('#placeLat').value = Number(item.lat).toFixed(6);
          $('#placeLng').value = Number(item.lon).toFixed(6);
          if (!$('#placeName').value.trim()) {
            $('#placeName').value = q;
          }
          if (!$('#placeCity').value.trim()) {
            const parts = item.display_name.split(',').map((s) => s.trim());
            $('#placeCity').value = parts.slice(0, 2).join(' ');
          }
          resultsEl.classList.add('hidden');
          showToast('已自動填入經緯度座標！');
        });
      });
    } catch {
      resultsEl.innerHTML =
        '<div style="padding:10px;font-size:0.84rem;color:var(--danger);">無法連線至搜尋服務，請改用「在地圖上點選新增」或手動輸入座標。</div>';
    }
  }

  async function handlePlaceSubmit(e) {
    e.preventDefault();
    const id = $('#placeId').value || uid('p');
    const isEdit = Boolean($('#placeId').value);

    const lat = parseFloat($('#placeLat').value);
    const lng = parseFloat($('#placeLng').value);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      showToast('請輸入有效的經緯度座標');
      return;
    }

    const placeObj = {
      id,
      name: $('#placeName').value.trim(),
      status: $('#placeStatus').value,
      city: $('#placeCity').value.trim(),
      date: $('#placeDate').value,
      lat,
      lng,
      category: $('#placeCategory').value,
      rating: Number($('#placeRating').value) || 5,
      note: $('#placeNote').value.trim(),
    };

    if (isEdit) {
      const idx = state.places.findIndex((p) => p.id === id);
      if (idx !== -1) state.places[idx] = placeObj;
    } else {
      state.places.unshift(placeObj);
    }

    const files = Array.from($('#placePhotosInput').files || []);
    for (const file of files) {
      try {
        const dataUrl = await window.CoupleDB.compressImageFile(file);
        state.photos.unshift({
          id: uid('ph'),
          dataUrl,
          caption: placeObj.name,
          date: placeObj.date || todayStr(),
          category: placeObj.category === '咖啡廳' || placeObj.category === '夜景' ? '約會' : placeObj.category || '旅行',
          placeId: id,
        });
      } catch (err) {
        console.warn('Photo compression failed:', err);
      }
    }

    await persist();
    closeModal('placeModal');
    renderAll();
    selectPlace(id, true);
    showToast(isEdit ? '已更新地點資訊' : `已新增「${placeObj.name}」到足跡地圖 ♥`);
  }

  // ==================== TRIPS MODULE ====================
  function renderTrips() {
    let list = [...state.trips];
    if (tripSearch) {
      const q = tripSearch.toLowerCase();
      list = list.filter((t) => {
        const stopsText = (t.stops || []).map((s) => s.title).join(' ');
        return `${t.title} ${t.summary || ''} ${t.mood || ''} ${stopsText}`.toLowerCase().includes(q);
      });
    }

    list.sort((a, b) => {
      const da = a.startDate || '';
      const db = b.startDate || '';
      return tripSort === 'oldest' ? da.localeCompare(db) : db.localeCompare(da);
    });

    const container = $('#tripList');
    if (list.length === 0) {
      container.innerHTML = `<div class="empty-state"><div class="empty-emoji">📖</div><p>還沒有行程記錄，點右上角寫下第一趟約會故事吧！</p></div>`;
      return;
    }

    container.innerHTML = list
      .map((trip) => {
        const dateRange =
          trip.endDate && trip.endDate !== trip.startDate
            ? `${trip.startDate} ~ ${trip.endDate}`
            : trip.startDate || '未設定日期';

        const coverHtml = trip.coverUrl
          ? `<img class="trip-cover" src="${trip.coverUrl}" alt="${escapeHtml(trip.title)}" />`
          : `<div class="trip-cover" style="display:grid;place-items:center;font-size:2.6rem;">🧳</div>`;

        const stopsHtml =
          trip.stops && trip.stops.length
            ? `<div class="trip-timeline">
                ${trip.stops
                  .map((s) => {
                    const place = s.placeId ? getPlaceById(s.placeId) : null;
                    return `
                      <div class="timeline-stop">
                        <div class="timeline-stop-head">
                          ${s.time ? `<span class="stop-time">${escapeHtml(s.time)}</span>` : ''}
                          <strong>${escapeHtml(s.title)}</strong>
                          ${
                            place
                              ? `<button type="button" class="stop-place-chip" data-jump-place="${escapeHtml(
                                  place.id
                                )}">📍 ${escapeHtml(place.name)}</button>`
                              : ''
                          }
                        </div>
                      </div>`;
                  })
                  .join('')}
              </div>`
            : '';

        const hasMapStops = (trip.stops || []).some((s) => s.placeId && getPlaceById(s.placeId));

        return `
          <article class="trip-card">
            ${coverHtml}
            <div class="trip-body">
              <div class="trip-date-row">
                <span>📅 ${escapeHtml(dateRange)}</span>
                <span>${escapeHtml(trip.mood || '')}</span>
              </div>
              <h3 class="trip-title">${escapeHtml(trip.title)}</h3>
              ${trip.summary ? `<p class="trip-summary">${escapeHtml(trip.summary)}</p>` : ''}
              ${stopsHtml}
              <div class="trip-footer">
                <div>
                  ${
                    hasMapStops
                      ? `<button class="btn btn-secondary btn-sm" data-route-trip="${escapeHtml(trip.id)}">🗺️ 在地圖上看路線</button>`
                      : `<span class="muted-text" style="font-size:0.78rem;">未連結地圖站點</span>`
                  }
                </div>
                <div style="display:flex;gap:6px;">
                  <button class="btn btn-ghost btn-sm" data-edit-trip="${escapeHtml(trip.id)}">編輯</button>
                  <button class="btn btn-danger-outline btn-sm" data-delete-trip="${escapeHtml(trip.id)}">刪除</button>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function addStopEditorRow(stop = { time: '', title: '', placeId: '' }) {
    const placeOptions = state.places
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" ${p.id === stop.placeId ? 'selected' : ''}>${escapeHtml(
            p.name
          )}</option>`
      )
      .join('');

    const row = document.createElement('div');
    row.className = 'stop-row';
    row.innerHTML = `
      <input type="text" class="stop-time-input" placeholder="時間/Day" value="${escapeHtml(stop.time || '')}" />
      <input type="text" class="stop-title-input" placeholder="活動內容（例：吃午餐）" value="${escapeHtml(
        stop.title || ''
      )}" />
      <select class="stop-place-input">
        <option value="">不連結地點</option>
        ${placeOptions}
      </select>
      <button type="button" class="btn-ghost remove-stop-btn" title="移除這站">✕</button>
    `;
    row.querySelector('.remove-stop-btn').addEventListener('click', () => row.remove());
    $('#tripStopsContainer').appendChild(row);
  }

  function openTripModal(trip = null, prefill = null) {
    $('#tripForm').reset();
    $('#tripStopsContainer').innerHTML = '';

    if (trip) {
      $('#tripModalTitle').textContent = '編輯行程記錄';
      $('#tripId').value = trip.id;
      $('#tripTitle').value = trip.title || '';
      $('#tripStartDate').value = trip.startDate || todayStr();
      $('#tripEndDate').value = trip.endDate || '';
      $('#tripMood').value = trip.mood || '';
      $('#tripSummary').value = trip.summary || '';
      (trip.stops || []).forEach((s) => addStopEditorRow(s));
    } else {
      $('#tripModalTitle').textContent = '新增行程記錄';
      $('#tripId').value = '';
      $('#tripStartDate').value = prefill?.startDate || todayStr();
      $('#tripTitle').value = prefill?.title || '';
      $('#tripSummary').value = prefill?.summary || '';
      if (prefill?.placeId) {
        const place = getPlaceById(prefill.placeId);
        addStopEditorRow({ time: '行程主站', title: place ? place.name : prefill.title, placeId: prefill.placeId });
      } else {
        addStopEditorRow();
      }
    }

    openModal('tripModal');
  }

  async function handleTripSubmit(e) {
    e.preventDefault();
    const id = $('#tripId').value || uid('tr');
    const existing = state.trips.find((t) => t.id === id);

    const stops = $$('#tripStopsContainer .stop-row')
      .map((row) => ({
        time: row.querySelector('.stop-time-input').value.trim(),
        title: row.querySelector('.stop-title-input').value.trim(),
        placeId: row.querySelector('.stop-place-input').value,
      }))
      .filter((s) => s.title || s.placeId);

    let coverUrl = existing?.coverUrl || '';
    const coverFile = $('#tripCoverInput').files?.[0];
    if (coverFile) {
      try {
        coverUrl = await window.CoupleDB.compressImageFile(coverFile);
      } catch (err) {
        console.warn(err);
      }
    } else if (!coverUrl && stops.length) {
      for (const s of stops) {
        if (s.placeId) {
          const ph = getPhotosByPlaceId(s.placeId)[0];
          if (ph) {
            coverUrl = ph.dataUrl;
            break;
          }
        }
      }
    }

    const tripObj = {
      id,
      title: $('#tripTitle').value.trim(),
      startDate: $('#tripStartDate').value,
      endDate: $('#tripEndDate').value || $('#tripStartDate').value,
      mood: $('#tripMood').value.trim(),
      summary: $('#tripSummary').value.trim(),
      coverUrl,
      stops,
    };

    if (existing) {
      const idx = state.trips.findIndex((t) => t.id === id);
      state.trips[idx] = tripObj;
    } else {
      state.trips.unshift(tripObj);
    }

    await persist();
    closeModal('tripModal');
    renderAll();
    showToast(existing ? '已更新行程記錄' : '已新增行程記錄 📖');
  }

  // ==================== PHOTO ALBUM MODULE ====================
  function getFilteredPhotos() {
    return state.photos.filter((ph) => {
      if (albumCat !== 'all' && ph.category !== albumCat) return false;
      if (albumPlace !== 'all' && ph.placeId !== albumPlace) return false;
      return true;
    });
  }

  function renderAlbum() {
    const filtered = getFilteredPhotos();
    const grid = $('#albumGrid');

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="empty-state"><div class="empty-emoji">📷</div><p>這個分類還沒有照片，快上傳兩人的甜蜜合照吧！</p></div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((ph, idx) => {
        const place = ph.placeId ? getPlaceById(ph.placeId) : null;
        return `
          <article class="polaroid-card">
            <div class="polaroid-img-wrap" data-album-idx="${idx}">
              <img src="${ph.dataUrl}" alt="${escapeHtml(ph.caption || '回憶照片')}" loading="lazy" />
              <span class="polaroid-cat">${escapeHtml(ph.category || '日常')}</span>
            </div>
            <p class="polaroid-caption">${escapeHtml(ph.caption || '未命名回憶')}</p>
            <div class="polaroid-meta">
              <span>${escapeHtml(ph.date || '')}</span>
              ${
                place
                  ? `<button type="button" class="stop-place-chip" data-jump-place="${escapeHtml(place.id)}">📍 ${escapeHtml(
                      place.name
                    )}</button>`
                  : `<span>無地點標記</span>`
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openPhotoModal(defaultPlaceId = '') {
    $('#photoForm').reset();
    $('#photoPreviewStrip').innerHTML = '';
    $('#photoDate').value = todayStr();
    populatePlaceSelects();
    if (defaultPlaceId) {
      $('#photoPlaceId').value = defaultPlaceId;
    }
    openModal('photoModal');
  }

  async function handlePhotoSubmit(e) {
    e.preventDefault();
    const files = Array.from($('#photoFilesInput').files || []);
    if (!files.length) {
      showToast('請至少選擇一張照片');
      return;
    }

    const category = $('#photoCategory').value;
    const date = $('#photoDate').value || todayStr();
    const placeId = $('#photoPlaceId').value;
    const caption = $('#photoCaption').value.trim();

    let added = 0;
    for (const file of files) {
      try {
        const dataUrl = await window.CoupleDB.compressImageFile(file);
        state.photos.unshift({
          id: uid('ph'),
          dataUrl,
          caption: caption || file.name.replace(/\.[^.]+$/, ''),
          date,
          category,
          placeId,
        });
        added++;
      } catch (err) {
        console.warn('Image compress failed:', err);
      }
    }

    await persist();
    closeModal('photoModal');
    renderAll();
    if (selectedPlaceId && selectedPlaceId === placeId) {
      renderPlaceDetailDrawer(getPlaceById(placeId));
    }
    showToast(`成功上傳 ${added} 張回憶照片 📷`);
  }

  // ==================== LIGHTBOX ====================
  function openLightbox(photos, index) {
    if (!photos.length) return;
    lightboxPhotos = photos;
    lightboxIndex = Math.max(0, Math.min(index, photos.length - 1));
    updateLightboxView();
    $('#lightbox').classList.remove('hidden');
  }

  function updateLightboxView() {
    const ph = lightboxPhotos[lightboxIndex];
    if (!ph) return;
    $('#lightboxImg').src = ph.dataUrl;
    $('#lightboxCaption').textContent = ph.caption || '';
    $('#lightboxDate').textContent = `${ph.date || ''} · ${ph.category || '回憶'}`;

    const place = ph.placeId ? getPlaceById(ph.placeId) : null;
    const placeLink = $('#lightboxPlaceLink');
    if (place) {
      placeLink.textContent = `📍 在地圖上查看：${place.name}`;
      placeLink.classList.remove('hidden');
      placeLink.onclick = () => {
        closeLightbox();
        selectPlace(place.id, true);
      };
    } else {
      placeLink.classList.add('hidden');
    }

    $('#lightboxPrev').style.visibility = lightboxPhotos.length > 1 ? 'visible' : 'hidden';
    $('#lightboxNext').style.visibility = lightboxPhotos.length > 1 ? 'visible' : 'hidden';
  }

  function closeLightbox() {
    $('#lightbox').classList.add('hidden');
  }

  // ==================== TODOS MODULE ====================
  function renderTodos() {
    const total = state.todos.length;
    const doneCount = state.todos.filter((t) => t.done).length;
    const pct = total ? Math.round((doneCount / total) * 100) : 0;

    $('#todoSummaryBar').innerHTML = `
      <div>
        <strong>願望達成率 ${pct}%</strong>
        <span class="muted-text" style="margin-left:10px;">已完成 ${doneCount} / 共 ${total} 項約會計畫</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>
    `;

    const filtered = state.todos.filter((t) => {
      if (todoStatusFilter === 'pending' && t.done) return false;
      if (todoStatusFilter === 'done' && !t.done) return false;
      if (todoCatFilter !== 'all' && t.category !== todoCatFilter) return false;
      return true;
    });

    const listEl = $('#todoList');
    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><div class="empty-emoji">✨</div><p>目前沒有符合條件的待辦行程，快寫下想一起去的下一站！</p></div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((td) => {
        const place = td.placeId ? getPlaceById(td.placeId) : null;
        const notesHtml =
          td.notes && td.notes.length
            ? `<ul class="todo-checklist">${td.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>`
            : '';

        return `
          <article class="todo-card ${td.done ? 'done' : ''}">
            <div class="todo-card-top">
              <button type="button" class="todo-checkbox" data-toggle-todo="${escapeHtml(td.id)}" title="切換完成狀態">
                ${td.done ? '✓' : ''}
              </button>
              <div style="flex:1;">
                <div class="todo-title">${escapeHtml(td.title)}</div>
                <div class="place-card-meta" style="margin-top:4px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <span>🏷️ ${escapeHtml(td.category || '約會')}</span>
                  ${td.targetDate ? `<span>📅 預計 ${escapeHtml(td.targetDate)}</span>` : ''}
                  ${
                    place
                      ? `<button type="button" class="stop-place-chip" data-jump-place="${escapeHtml(
                          place.id
                        )}">📍 ${escapeHtml(place.name)}</button>`
                      : ''
                  }
                </div>
              </div>
            </div>
            ${notesHtml}
            <div class="todo-footer">
              <button type="button" class="btn btn-secondary btn-sm" data-convert-todo="${escapeHtml(td.id)}">
                📖 完成並寫成行程記錄
              </button>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-ghost btn-sm" data-edit-todo="${escapeHtml(td.id)}">編輯</button>
                <button type="button" class="btn btn-danger-outline btn-sm" data-delete-todo="${escapeHtml(td.id)}">刪除</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function openTodoModal(todo = null) {
    $('#todoForm').reset();
    populatePlaceSelects();
    if (todo) {
      $('#todoModalTitle').textContent = '編輯待辦行程';
      $('#todoId').value = todo.id;
      $('#todoTitle').value = todo.title || '';
      $('#todoCategory').value = todo.category || '約會';
      $('#todoTargetDate').value = todo.targetDate || '';
      $('#todoPlaceId').value = todo.placeId || '';
      $('#todoNotes').value = (todo.notes || []).join('\n');
    } else {
      $('#todoModalTitle').textContent = '新增待辦行程';
      $('#todoId').value = '';
    }
    openModal('todoModal');
  }

  async function handleTodoSubmit(e) {
    e.preventDefault();
    const id = $('#todoId').value || uid('td');
    const existing = state.todos.find((t) => t.id === id);

    const notes = $('#todoNotes')
      .value.split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const todoObj = {
      id,
      title: $('#todoTitle').value.trim(),
      category: $('#todoCategory').value,
      targetDate: $('#todoTargetDate').value,
      placeId: $('#todoPlaceId').value,
      notes,
      done: existing ? existing.done : false,
    };

    if (existing) {
      const idx = state.todos.findIndex((t) => t.id === id);
      state.todos[idx] = todoObj;
    } else {
      state.todos.unshift(todoObj);
    }

    await persist();
    closeModal('todoModal');
    renderAll();
    showToast(existing ? '已更新待辦行程' : '已加入待辦行程 ✨');
  }

  async function convertTodoToTrip(todoId) {
    const todo = state.todos.find((t) => t.id === todoId);
    if (!todo) return;
    todo.done = true;

    if (todo.placeId) {
      const place = getPlaceById(todo.placeId);
      if (place && place.status === 'wishlist') {
        place.status = 'visited';
        place.date = todayStr();
      }
    }

    await persist();
    renderAll();
    switchTab('trips');
    openTripModal(null, {
      title: todo.title,
      startDate: todayStr(),
      summary: todo.notes?.length ? `行前計畫：\n- ${todo.notes.join('\n- ')}\n\n實際心得：` : '',
      placeId: todo.placeId || '',
    });
    showToast('已勾選完成！現在把這趟回憶寫進行程記錄吧 ♥');
  }

  // ==================== ANNIVERSARY MODAL ====================
  function openAnniversaryModal() {
    const s = state.settings;
    const partnerA = s.partnerA || '你';
    const partnerB = s.partnerB || '我';
    const visitedCount = state.places.filter((p) => p.status === 'visited').length;
    const photoCount = state.photos.length;
    const tripCount = state.trips.length;
    const doneTodoCount = state.todos.filter((t) => t.done).length;

    let daysHtml = `<div class="anniv-days-num">—</div><div class="anniv-sub-meta">尚未設定交往紀念日</div>`;
    if (s.anniversary) {
      const start = new Date(s.anniversary + 'T00:00:00');
      const now = new Date();
      const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const days = Math.max(1, Math.floor((todayMidnight - start) / (1000 * 60 * 60 * 24)) + 1);

      // Next anniversary countdown
      let nextAnniv = new Date(todayMidnight.getFullYear(), start.getMonth(), start.getDate());
      if (nextAnniv < todayMidnight) {
        nextAnniv = new Date(todayMidnight.getFullYear() + 1, start.getMonth(), start.getDate());
      }
      const nextYearNum = nextAnniv.getFullYear() - start.getFullYear();
      const daysUntilNext = Math.round((nextAnniv - todayMidnight) / (1000 * 60 * 60 * 24));
      const countdownText =
        daysUntilNext === 0
          ? `🎉 今天就是我們第 ${nextYearNum} 週年紀念日！`
          : `距離第 ${nextYearNum} 週年還有 ${daysUntilNext} 天`;

      daysHtml = `
        <div class="anniv-days-label">已經在一起</div>
        <div><span class="anniv-days-num">${days}</span><span class="anniv-days-unit">天</span></div>
        <div class="anniv-sub-meta">起點：${escapeHtml(s.anniversary)} · ${countdownText}</div>
      `;
    }

    $('#anniversaryModalBody').innerHTML = `
      <div class="anniv-couple-names">${escapeHtml(partnerA)}<span>♥</span>${escapeHtml(partnerB)}</div>
      <div class="anniv-days-box">${daysHtml}</div>
      <div class="anniv-stats-grid">
        <div class="anniv-stat"><strong>${visitedCount}</strong><span>去過地點</span></div>
        <div class="anniv-stat"><strong>${tripCount}</strong><span>行程記錄</span></div>
        <div class="anniv-stat"><strong>${photoCount}</strong><span>回憶照片</span></div>
        <div class="anniv-stat"><strong>${doneTodoCount}</strong><span>達成願望</span></div>
      </div>
      <div class="modal-footer" style="justify-content:center;border-top:none;padding-top:4px;">
        <button type="button" class="btn btn-secondary btn-sm" id="annivEditSettingsBtn">✏️ 編輯暱稱與紀念日</button>
      </div>
    `;

    $('#annivEditSettingsBtn').addEventListener('click', () => {
      closeModal('anniversaryModal');
      openSettingsModal();
    });

    openModal('anniversaryModal');
  }

  // ==================== SETTINGS & BACKUP ====================
  function openSettingsModal() {
    const s = state.settings;
    $('#settingSiteTitle').value = s.siteTitle || '';
    $('#settingPartnerA').value = s.partnerA || '';
    $('#settingPartnerB').value = s.partnerB || '';
    $('#settingAnniversary').value = s.anniversary || '';
    openModal('settingsModal');
  }

  async function handleSettingsSubmit(e) {
    e.preventDefault();
    state.settings = {
      siteTitle: $('#settingSiteTitle').value.trim() || '我們的小宇宙',
      partnerA: $('#settingPartnerA').value.trim(),
      partnerB: $('#settingPartnerB').value.trim(),
      anniversary: $('#settingAnniversary').value,
    };
    await persist();
    closeModal('settingsModal');
    showToast('已儲存情侶設定 ♥');
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `couple-memory-backup-${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出完整備份檔案！');
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!data || !Array.isArray(data.places) || !Array.isArray(data.photos)) {
          throw new Error('格式不符');
        }
        state = data;
        await persist();
        closePlaceDrawer();
        clearTripRoute();
        renderAll();
        closeModal('settingsModal');
        showToast('備份資料匯入成功 ♥');
      } catch {
        showToast('匯入失敗：請確認是正確的備份 JSON 檔案');
      }
    };
    reader.readAsText(file);
  }

  // ==================== MODAL HELPERS ====================
  function openModal(id) {
    $(`#${id}`).classList.remove('hidden');
  }

  function closeModal(id) {
    $(`#${id}`).classList.add('hidden');
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    // Sync pill manual trigger
    $('#syncStatusBtn').addEventListener('click', () => {
      if (cloudEnabled) {
        pullFromCloud(true);
      } else {
        showToast('目前為本機離線模式，上線至 Netlify 後會自動啟用雲端同步');
      }
    });

    // Navigation tabs
    $$('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // Map mode switcher
    $$('#mapModeSwitcher .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMapMode(btn.dataset.mapMode));
    });

    // Settings & Anniversary
    $('#openAnniversaryBtn').addEventListener('click', openAnniversaryModal);
    $('#brandBtn').addEventListener('click', openAnniversaryModal);
    $('#openSettingsBtn').addEventListener('click', openSettingsModal);
    $('#settingsForm').addEventListener('submit', handleSettingsSubmit);
    $('#exportDataBtn').addEventListener('click', exportBackup);
    $('#importDataInput').addEventListener('change', (e) => {
      importBackup(e.target.files?.[0]);
      e.target.value = '';
    });

    $('#resetDemoBtn').addEventListener('click', async () => {
      if (!confirm('確定要重設為範例資料嗎？這會覆蓋目前的資料。')) return;
      state = window.CoupleSampleData.createSampleData();
      await persist();
      closePlaceDrawer();
      clearTripRoute();
      renderAll();
      closeModal('settingsModal');
      showToast('已恢復範例資料');
    });

    $('#clearAllDataBtn').addEventListener('click', async () => {
      if (!confirm('確定要清空全部地點、照片、行程與待辦嗎？建議先匯出備份！')) return;
      state = {
        settings: state.settings,
        places: [],
        photos: [],
        trips: [],
        todos: [],
      };
      await persist();
      closePlaceDrawer();
      clearTripRoute();
      renderAll();
      closeModal('settingsModal');
      showToast('已清空全部資料，開始寫下你們的故事吧 ♥');
    });

    // Modal close buttons & backdrop click
    $$('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    $$('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // Map controls
    $('#addPlaceBtn').addEventListener('click', () => openPlaceModal());
    $('#pickOnMapBtn').addEventListener('click', startMapPickMode);
    $('#cancelPickBtn').addEventListener('click', stopMapPickMode);
    $('#fitAllPinsBtn').addEventListener('click', fitAllPins);
    $('#closeDrawerBtn').addEventListener('click', closePlaceDrawer);
    $('#clearRouteBtn').addEventListener('click', clearTripRoute);

    $('#mapSearchInput').addEventListener('input', (e) => {
      mapSearch = e.target.value.trim();
      renderMapAndSidebar();
    });

    $$('#mapFilterPills .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        $$('#mapFilterPills .pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        mapFilter = pill.dataset.filter;
        renderMapAndSidebar();
      });
    });

    $('#placeList').addEventListener('click', (e) => {
      const card = e.target.closest('.place-card');
      if (card) selectPlace(card.dataset.placeId, true);
    });

    // Place form & geocode
    $('#geoSearchBtn').addEventListener('click', searchGeocode);
    $('#placeForm').addEventListener('submit', handlePlaceSubmit);

    // Trips controls
    $('#addTripBtn').addEventListener('click', () => openTripModal());
    $('#addStopRowBtn').addEventListener('click', () => addStopEditorRow());
    $('#tripForm').addEventListener('submit', handleTripSubmit);
    $('#tripSearchInput').addEventListener('input', (e) => {
      tripSearch = e.target.value.trim();
      renderTrips();
    });
    $('#tripSortSelect').addEventListener('change', (e) => {
      tripSort = e.target.value;
      renderTrips();
    });

    $('#tripList').addEventListener('click', async (e) => {
      const routeBtn = e.target.closest('[data-route-trip]');
      if (routeBtn) return showTripRouteOnMap(routeBtn.dataset.routeTrip);

      const editBtn = e.target.closest('[data-edit-trip]');
      if (editBtn) {
        const trip = state.trips.find((t) => t.id === editBtn.dataset.editTrip);
        if (trip) openTripModal(trip);
        return;
      }

      const delBtn = e.target.closest('[data-delete-trip]');
      if (delBtn) {
        if (!confirm('確定要刪除這筆行程記錄嗎？')) return;
        state.trips = state.trips.filter((t) => t.id !== delBtn.dataset.deleteTrip);
        await persist();
        renderAll();
        showToast('已刪除行程記錄');
        return;
      }

      const jumpChip = e.target.closest('[data-jump-place]');
      if (jumpChip) selectPlace(jumpChip.dataset.jumpPlace, true);
    });

    // Album controls
    $('#uploadPhotoBtn').addEventListener('click', () => openPhotoModal());
    $('#photoForm').addEventListener('submit', handlePhotoSubmit);
    $('#photoFilesInput').addEventListener('change', (e) => {
      const strip = $('#photoPreviewStrip');
      strip.innerHTML = '';
      Array.from(e.target.files || [])
        .slice(0, 8)
        .forEach((file) => {
          const url = URL.createObjectURL(file);
          const img = document.createElement('img');
          img.src = url;
          strip.appendChild(img);
        });
    });

    $$('#albumCategoryPills .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        $$('#albumCategoryPills .pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        albumCat = pill.dataset.cat;
        renderAlbum();
      });
    });

    $('#albumPlaceFilter').addEventListener('change', (e) => {
      albumPlace = e.target.value;
      renderAlbum();
    });

    $('#albumGrid').addEventListener('click', (e) => {
      const jumpChip = e.target.closest('[data-jump-place]');
      if (jumpChip) return selectPlace(jumpChip.dataset.jumpPlace, true);

      const imgWrap = e.target.closest('[data-album-idx]');
      if (imgWrap) {
        openLightbox(getFilteredPhotos(), Number(imgWrap.dataset.albumIdx));
      }
    });

    // Lightbox controls
    $('#lightboxClose').addEventListener('click', closeLightbox);
    $('#lightbox').addEventListener('click', (e) => {
      if (e.target === $('#lightbox')) closeLightbox();
    });
    $('#lightboxPrev').addEventListener('click', () => {
      lightboxIndex = (lightboxIndex - 1 + lightboxPhotos.length) % lightboxPhotos.length;
      updateLightboxView();
    });
    $('#lightboxNext').addEventListener('click', () => {
      lightboxIndex = (lightboxIndex + 1) % lightboxPhotos.length;
      updateLightboxView();
    });
    $('#lightboxDeleteBtn').addEventListener('click', async () => {
      const ph = lightboxPhotos[lightboxIndex];
      if (!ph || !confirm('確定要刪除這張照片嗎？')) return;
      state.photos = state.photos.filter((p) => p.id !== ph.id);
      await persist();
      closeLightbox();
      renderAll();
      showToast('已刪除照片');
    });

    // Todos controls
    $('#addTodoBtn').addEventListener('click', () => openTodoModal());
    $('#todoForm').addEventListener('submit', handleTodoSubmit);

    $$('#todoFilterPills .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        $$('#todoFilterPills .pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        todoStatusFilter = pill.dataset.filter;
        renderTodos();
      });
    });

    $$('#todoCategoryPills .pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        $$('#todoCategoryPills .pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        todoCatFilter = pill.dataset.cat;
        renderTodos();
      });
    });

    $('#todoList').addEventListener('click', async (e) => {
      const toggleBtn = e.target.closest('[data-toggle-todo]');
      if (toggleBtn) {
        const td = state.todos.find((t) => t.id === toggleBtn.dataset.toggleTodo);
        if (td) {
          td.done = !td.done;
          await persist();
          renderTodos();
        }
        return;
      }

      const convertBtn = e.target.closest('[data-convert-todo]');
      if (convertBtn) return convertTodoToTrip(convertBtn.dataset.convertTodo);

      const editBtn = e.target.closest('[data-edit-todo]');
      if (editBtn) {
        const td = state.todos.find((t) => t.id === editBtn.dataset.editTodo);
        if (td) openTodoModal(td);
        return;
      }

      const delBtn = e.target.closest('[data-delete-todo]');
      if (delBtn) {
        if (!confirm('確定要刪除這筆待辦行程嗎？')) return;
        state.todos = state.todos.filter((t) => t.id !== delBtn.dataset.deleteTodo);
        await persist();
        renderTodos();
        showToast('已刪除待辦行程');
        return;
      }

      const jumpChip = e.target.closest('[data-jump-place]');
      if (jumpChip) selectPlace(jumpChip.dataset.jumpPlace, true);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (!$('#lightbox').classList.contains('hidden')) {
        if (e.key === 'Escape') closeLightbox();
        if (e.key === 'ArrowLeft') $('#lightboxPrev').click();
        if (e.key === 'ArrowRight') $('#lightboxNext').click();
      } else if (e.key === 'Escape') {
        if (isPickingOnMap) stopMapPickMode();
        $$('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
