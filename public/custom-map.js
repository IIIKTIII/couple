/**
 * Custom Self-Built Interactive Vector Map (Taiwan + World)
 * Zero external API keys, zero network dependency, works 100% offline.
 * Supports pan, zoom, lat/lng projection, heart/star pins, trip polylines, and click-to-pick coords.
 */
(function (global) {
  'use strict';

  // Equirectangular-like local projection helper centered for crisp Taiwan & World rendering
  // We map longitude [-180, 180] -> [0, 1000] and latitude [85, -85] -> [0, 600]
  // Using Web Mercator Y so proportions in Taiwan and Europe/Japan look natural!
  const WORLD_W = 1000;
  const WORLD_H = 1000;

  function lngToX(lng) {
    return ((lng + 180) / 360) * WORLD_W;
  }

  function latToY(lat) {
    const clamped = Math.max(-82, Math.min(82, lat));
    const rad = (clamped * Math.PI) / 180;
    const mercN = Math.log(Math.tan(Math.PI / 4 + rad / 2));
    return WORLD_H / 2 - (WORLD_W * mercN) / (2 * Math.PI);
  }

  function xToLng(x) {
    return (x / WORLD_W) * 360 - 180;
  }

  function yToLat(y) {
    const mercN = ((WORLD_H / 2 - y) * 2 * Math.PI) / WORLD_W;
    return ((2 * Math.atan(Math.exp(mercN)) - Math.PI / 2) * 180) / Math.PI;
  }

  function coordsToPath(ring) {
    return (
      ring
        .map(([lat, lng], idx) => {
          const x = lngToX(lng).toFixed(3);
          const y = latToY(lat).toFixed(3);
          return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
        })
        .join(' ') + ' Z'
    );
  }

  // Detailed Taiwan main island + offshore islands (lat, lng)
  const TAIWAN_POLYGONS = [
    // Main Island of Taiwan (clockwise from Cape Fugui)
    [
      [25.299, 121.536], [25.268, 121.640], [25.205, 121.698], [25.155, 121.785],
      [25.130, 121.915], [25.012, 122.006], [24.920, 121.895], [24.845, 121.825],
      [24.695, 121.845], [24.590, 121.880], [24.445, 121.805], [24.290, 121.745],
      [24.135, 121.665], [23.975, 121.625], [23.760, 121.565], [23.540, 121.500],
      [23.310, 121.455], [23.105, 121.385], [22.920, 121.255], [22.755, 121.155],
      [22.565, 120.995], [22.360, 120.905], [22.145, 120.895], [21.902, 120.852],
      [21.925, 120.735], [22.035, 120.695], [22.255, 120.655], [22.425, 120.535],
      [22.495, 120.415], [22.615, 120.265], [22.775, 120.235], [22.945, 120.175],
      [23.125, 120.045], [23.325, 120.115], [23.515, 120.145], [23.735, 120.185],
      [23.955, 120.325], [24.155, 120.465], [24.365, 120.565], [24.575, 120.725],
      [24.785, 120.915], [24.975, 121.025], [25.105, 121.245], [25.195, 121.415],
    ],
    // Penghu (澎湖)
    [
      [23.66, 119.52], [23.64, 119.65], [23.52, 119.66], [23.50, 119.53],
    ],
    // Kinmen (金門)
    [
      [24.50, 118.28], [24.52, 118.46], [24.42, 118.45], [24.41, 118.30],
    ],
    // Matsu (馬祖)
    [
      [26.23, 119.90], [26.24, 120.02], [26.14, 120.00], [26.15, 119.90],
    ],
    // Green Island (綠島)
    [
      [22.68, 121.46], [22.68, 121.51], [22.63, 121.50], [22.64, 121.46],
    ],
    // Orchid Island (蘭嶼)
    [
      [22.08, 121.50], [22.06, 121.58], [22.00, 121.57], [22.02, 121.50],
    ],
    // Guishan Island (龜山島)
    [
      [24.85, 121.93], [24.85, 121.96], [24.83, 121.95], [24.83, 121.93],
    ],
  ];

  // Simplified world continents so overseas trips (Japan, Korea, Europe, US, etc.) also look lovely!
  const WORLD_CONTINENTS = [
    // East & SE Asia / Eurasia
    [
      [70, 30], [72, 90], [66, 170], [52, 142], [42, 130], [39, 122], [35, 120],
      [30, 122], [23, 117], [20, 110], [10, 106], [2, 103], [8, 98], [22, 91],
      [8, 77], [24, 68], [26, 56], [13, 44], [30, 34], [37, 27], [41, 29],
      [40, 18], [44, 8], [36, -6], [43, -9], [49, -4], [54, 8], [60, 5], [70, 20],
    ],
    // Japan
    [
      [45, 142], [43, 145], [38, 141], [35, 140], [33, 135], [31, 131], [34, 130],
      [36, 136], [41, 140],
    ],
    // Korea
    [
      [40, 124], [40, 129], [35, 129], [35, 126],
    ],
    // Philippines
    [
      [18, 120], [18, 122], [13, 124], [7, 126], [7, 122], [14, 120],
    ],
    // Australia
    [
      [-12, 131], [-12, 142], [-25, 153], [-38, 149], [-35, 136], [-34, 115], [-21, 114],
    ],
    // Africa
    [
      [36, -6], [37, 11], [31, 32], [12, 44], [11, 51], [-10, 40], [-34, 25],
      [-34, 18], [-17, 12], [5, 9], [5, -8], [15, -17], [28, -13],
    ],
    // North America
    [
      [70, -162], [70, -95], [60, -64], [45, -60], [25, -80], [29, -95], [19, -96],
      [14, -87], [8, -79], [16, -98], [23, -110], [33, -118], [49, -125], [60, -145],
    ],
    // South America
    [
      [11, -75], [10, -62], [-5, -35], [-23, -43], [-35, -54], [-54, -68],
      [-42, -74], [-18, -71], [-5, -81], [4, -77],
    ],
    // UK
    [
      [58, -5], [58, -2], [51, 1], [50, -5],
    ],
  ];

  // Key Taiwan city labels for orientation
  const TAIWAN_LABELS = [
    { name: 'Taipei', lat: 25.04, lng: 121.55 },
    { name: 'Keelung', lat: 25.13, lng: 121.74 },
    { name: 'Taoyuan', lat: 24.96, lng: 121.22 },
    { name: 'Hsinchu', lat: 24.80, lng: 120.97 },
    { name: 'Yilan', lat: 24.75, lng: 121.75 },
    { name: 'Taichung', lat: 24.15, lng: 120.67 },
    { name: 'Nantou', lat: 23.91, lng: 120.88 },
    { name: 'Hualien', lat: 23.97, lng: 121.60 },
    { name: 'Chiayi', lat: 23.48, lng: 120.45 },
    { name: 'Tainan', lat: 22.99, lng: 120.21 },
    { name: 'Kaohsiung', lat: 22.63, lng: 120.31 },
    { name: 'Taitung', lat: 22.76, lng: 121.14 },
    { name: 'Pingtung', lat: 22.40, lng: 120.65 },
    { name: 'Penghu', lat: 23.57, lng: 119.58 },
    { name: 'Kinmen', lat: 24.45, lng: 118.37 },
    { name: 'Matsu', lat: 26.18, lng: 119.95 },
  ];

  const WORLD_LABELS = [
    { name: 'Japan', lat: 36.2, lng: 138.2 },
    { name: 'Korea', lat: 36.5, lng: 127.8 },
    { name: 'SE Asia', lat: 14.0, lng: 103.5 },
    { name: 'Europe', lat: 48.8, lng: 10.0 },
    { name: 'N. America', lat: 40.0, lng: -100.0 },
    { name: 'Australia', lat: -25.0, lng: 133.0 },
  ];

  class CustomVectorMap {
    constructor(containerEl, options = {}) {
      this.container = containerEl;
      this.onPinClick = options.onPinClick || (() => {});
      this.onMapClick = options.onMapClick || (() => {});
      this.isPicking = false;

      // ViewBox state in world coords [0..1000]
      this.vb = { x: 0, y: 0, w: 100, h: 100 };
      this.places = [];
      this.routeLatLngs = [];
      this.selectedId = null;

      this.isDragging = false;
      this.dragMoved = false;
      this.dragStart = null;

      this.buildDOM();
      this.bindInteractions();
      this.focusTaiwan();
    }

    buildDOM() {
      this.container.innerHTML = '';
      this.container.classList.add('custom-map-host');

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('class', 'custom-map-svg');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      this.svg = svg;

      // Ocean background + subtle grid + defs (Dark Luxury Palette)
      const defs = document.createElementNS(svgNS, 'defs');
      defs.innerHTML = `
        <linearGradient id="oceanGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#131620"/>
          <stop offset="100%" stop-color="#0b0d13"/>
        </linearGradient>
        <filter id="landShadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="0.3" stdDeviation="0.35" flood-color="#000000" flood-opacity="0.6"/>
        </filter>
      `;
      svg.appendChild(defs);

      const ocean = document.createElementNS(svgNS, 'rect');
      ocean.setAttribute('x', -500);
      ocean.setAttribute('y', -500);
      ocean.setAttribute('width', 2000);
      ocean.setAttribute('height', 2000);
      ocean.setAttribute('fill', 'url(#oceanGrad)');
      svg.appendChild(ocean);

      // Continents layer
      this.worldLayer = document.createElementNS(svgNS, 'g');
      WORLD_CONTINENTS.forEach((poly) => {
        const p = document.createElementNS(svgNS, 'path');
        p.setAttribute('d', coordsToPath(poly));
        p.setAttribute('fill', '#1b1822');
        p.setAttribute('stroke', '#332c3a');
        p.setAttribute('stroke-width', '0.5');
        p.setAttribute('vector-effect', 'non-scaling-stroke');
        this.worldLayer.appendChild(p);
      });
      svg.appendChild(this.worldLayer);

      // Taiwan layer (velvet charcoal-plum land with delicate rose-taupe coastline)
      this.taiwanLayer = document.createElementNS(svgNS, 'g');
      this.taiwanLayer.setAttribute('filter', 'url(#landShadow)');
      TAIWAN_POLYGONS.forEach((poly) => {
        const p = document.createElementNS(svgNS, 'path');
        p.setAttribute('d', coordsToPath(poly));
        p.setAttribute('fill', '#231e2a');
        p.setAttribute('stroke', '#6a525f');
        p.setAttribute('stroke-width', '1.4');
        p.setAttribute('vector-effect', 'non-scaling-stroke');
        this.taiwanLayer.appendChild(p);
      });
      svg.appendChild(this.taiwanLayer);

      // Labels layer
      this.labelsLayer = document.createElementNS(svgNS, 'g');
      svg.appendChild(this.labelsLayer);

      // Route polyline layer
      this.routeLayer = document.createElementNS(svgNS, 'g');
      svg.appendChild(this.routeLayer);

      // Pins layer
      this.pinsLayer = document.createElementNS(svgNS, 'g');
      svg.appendChild(this.pinsLayer);

      this.container.appendChild(svg);

      // Overlay Controls (Zoom +/-, Taiwan/World quick buttons, Compass badge)
      const controls = document.createElement('div');
      controls.className = 'custom-map-controls';
      controls.innerHTML = `
        <button type="button" class="cm-btn" data-cm-act="zoomIn" title="Zoom In">＋</button>
        <button type="button" class="cm-btn" data-cm-act="zoomOut" title="Zoom Out">－</button>
        <button type="button" class="cm-btn cm-text-btn" data-cm-act="taiwan" title="Focus Taiwan">TW</button>
        <button type="button" class="cm-btn cm-text-btn" data-cm-act="world" title="World View">World</button>
      `;
      controls.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cm-act]');
        if (!btn) return;
        e.stopPropagation();
        const act = btn.dataset.cmAct;
        if (act === 'zoomIn') this.zoomBy(0.7);
        if (act === 'zoomOut') this.zoomBy(1.4);
        if (act === 'taiwan') this.focusTaiwan();
        if (act === 'world') this.focusWorld();
      });
      this.container.appendChild(controls);

      // Decorative compass / watermark
      const badge = document.createElement('div');
      badge.className = 'custom-map-watermark';
      badge.innerHTML = `${window.UIIcons ? window.UIIcons.icon('compass') : ''} Handcrafted Map · Offline Ready`;
      this.container.appendChild(badge);
    }

    bindInteractions() {
      const svg = this.svg;

      const getPointerWorld = (clientX, clientY) => {
        const rect = svg.getBoundingClientRect();
        const rx = (clientX - rect.left) / rect.width;
        const ry = (clientY - rect.top) / rect.height;
        return {
          x: this.vb.x + rx * this.vb.w,
          y: this.vb.y + ry * this.vb.h,
        };
      };

      svg.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.cm-pin-group')) return;
        this.isDragging = true;
        this.dragMoved = false;
        this.dragStart = { clientX: e.clientX, clientY: e.clientY, vbX: this.vb.x, vbY: this.vb.y };
        svg.setPointerCapture(e.pointerId);
      });

      svg.addEventListener('pointermove', (e) => {
        if (!this.isDragging || !this.dragStart) return;
        const dxPx = e.clientX - this.dragStart.clientX;
        const dyPx = e.clientY - this.dragStart.clientY;
        if (Math.abs(dxPx) > 4 || Math.abs(dyPx) > 4) this.dragMoved = true;

        const rect = svg.getBoundingClientRect();
        const scaleX = this.vb.w / rect.width;
        const scaleY = this.vb.h / rect.height;
        this.vb.x = this.dragStart.vbX - dxPx * scaleX;
        this.vb.y = this.dragStart.vbY - dyPx * scaleY;
        this.applyViewBox();
      });

      svg.addEventListener('pointerup', (e) => {
        if (!this.isDragging) return;
        this.isDragging = false;
        svg.releasePointerCapture(e.pointerId);

        if (!this.dragMoved && this.isPicking) {
          const pt = getPointerWorld(e.clientX, e.clientY);
          const lat = Number(yToLat(pt.y).toFixed(6));
          const lng = Number(xToLng(pt.x).toFixed(6));
          this.onMapClick({ lat, lng });
        }
      });

      svg.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 0.82 : 1.22;
          const pt = getPointerWorld(e.clientX, e.clientY);
          this.zoomBy(factor, pt.x, pt.y);
        },
        { passive: false }
      );
    }

    getAspect() {
      const rect = this.container.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1.4;
    }

    setCenterAndSpan(lat, lng, spanY) {
      const aspect = this.getAspect();
      const clampedH = Math.max(0.6, Math.min(700, spanY));
      const w = clampedH * aspect;
      const cx = lngToX(lng);
      const cy = latToY(lat);
      this.vb = { x: cx - w / 2, y: cy - clampedH / 2, w, h: clampedH };
      this.applyViewBox();
    }

    focusTaiwan() {
      this.setCenterAndSpan(23.75, 120.95, 14.5);
    }

    focusWorld() {
      this.setCenterAndSpan(25, 115, 220);
    }

    flyTo(lat, lng, zoomHint = 12) {
      // Convert leaflet-like zoomHint (8..15) to SVG span
      const span = zoomHint >= 13 ? 3.5 : zoomHint >= 11 ? 7.5 : 14.5;
      this.setCenterAndSpan(lat, lng, span);
    }

    fitBounds(latlngs) {
      if (!latlngs || !latlngs.length) {
        this.focusTaiwan();
        return;
      }
      if (latlngs.length === 1) {
        this.flyTo(latlngs[0][0], latlngs[0][1], 13);
        return;
      }
      const xs = latlngs.map(([, lng]) => lngToX(lng));
      const ys = latlngs.map(([lat]) => latToY(lat));
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);

      const padX = Math.max((maxX - minX) * 0.35, 1.5);
      const padY = Math.max((maxY - minY) * 0.35, 1.5);
      const aspect = this.getAspect();

      let w = maxX - minX + padX * 2;
      let h = maxY - minY + padY * 2;
      if (w / h > aspect) {
        h = w / aspect;
      } else {
        w = h * aspect;
      }
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      this.vb = { x: cx - w / 2, y: cy - h / 2, w, h };
      this.applyViewBox();
    }

    zoomBy(factor, anchorX = null, anchorY = null) {
      const cx = anchorX !== null ? anchorX : this.vb.x + this.vb.w / 2;
      const cy = anchorY !== null ? anchorY : this.vb.y + this.vb.h / 2;
      const newW = Math.max(0.5, Math.min(1100, this.vb.w * factor));
      const newH = (newW / this.vb.w) * this.vb.h;
      const rx = (cx - this.vb.x) / this.vb.w;
      const ry = (cy - this.vb.y) / this.vb.h;
      this.vb = {
        x: cx - rx * newW,
        y: cy - ry * newH,
        w: newW,
        h: newH,
      };
      this.applyViewBox();
    }

    applyViewBox() {
      this.svg.setAttribute(
        'viewBox',
        `${this.vb.x.toFixed(3)} ${this.vb.y.toFixed(3)} ${this.vb.w.toFixed(3)} ${this.vb.h.toFixed(3)}`
      );
      this.renderLabels();
      this.renderRoute();
      this.renderPins();
    }

    setPickingMode(enabled) {
      this.isPicking = enabled;
      this.svg.classList.toggle('picking-mode', enabled);
    }

    setPlaces(places, selectedId = null) {
      this.places = places || [];
      this.selectedId = selectedId;
      this.renderPins();
    }

    setSelectedId(id) {
      this.selectedId = id;
      this.renderPins();
    }

    setRoute(latlngs) {
      this.routeLatLngs = latlngs || [];
      this.renderRoute();
    }

    renderLabels() {
      const svgNS = 'http://www.w3.org/2000/svg';
      this.labelsLayer.innerHTML = '';
      const scale = this.vb.h / 100; // adaptive font sizing

      const list = this.vb.h < 45 ? TAIWAN_LABELS : WORLD_LABELS;
      list.forEach((lbl) => {
        const t = document.createElementNS(svgNS, 'text');
        t.setAttribute('x', lngToX(lbl.lng).toFixed(3));
        t.setAttribute('y', latToY(lbl.lat).toFixed(3));
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('font-size', (scale * 2.1).toFixed(3));
        t.setAttribute('fill', '#978991');
        t.setAttribute('font-family', 'cwTeXMing, Noto Serif TC, serif');
        t.setAttribute('font-weight', '500');
        t.setAttribute('pointer-events', 'none');
        t.textContent = lbl.name;
        this.labelsLayer.appendChild(t);
      });
    }

    renderRoute() {
      const svgNS = 'http://www.w3.org/2000/svg';
      this.routeLayer.innerHTML = '';
      if (!this.routeLatLngs || this.routeLatLngs.length < 2) return;

      const pts = this.routeLatLngs
        .map(([lat, lng]) => `${lngToX(lng).toFixed(3)},${latToY(lat).toFixed(3)}`)
        .join(' ');
      const line = document.createElementNS(svgNS, 'polyline');
      line.setAttribute('points', pts);
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', '#e06b7b');
      line.setAttribute('stroke-width', '3.5');
      line.setAttribute('stroke-dasharray', '8,6');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      line.setAttribute('stroke-linecap', 'round');
      this.routeLayer.appendChild(line);
    }

    renderPins() {
      const svgNS = 'http://www.w3.org/2000/svg';
      this.pinsLayer.innerHTML = '';
      const unit = this.vb.h / 100; // 1% of current viewport height

      this.places.forEach((p) => {
        if (typeof p.lat !== 'number' || typeof p.lng !== 'number' || Number.isNaN(p.lat) || Number.isNaN(p.lng)) {
          return;
        }
        const x = lngToX(p.lng);
        const y = latToY(p.lat);
        const isWish = p.status === 'wishlist';
        const isSel = p.id === this.selectedId;
        const r = unit * (isSel ? 3.2 : 2.5);

        const g = document.createElementNS(svgNS, 'g');
        g.setAttribute('class', 'cm-pin-group');
        g.setAttribute('transform', `translate(${x.toFixed(3)}, ${y.toFixed(3)})`);
        g.style.cursor = 'pointer';

        // Halo for selected pin
        if (isSel) {
          const halo = document.createElementNS(svgNS, 'circle');
          halo.setAttribute('cx', 0);
          halo.setAttribute('cy', (-r * 1.15).toFixed(3));
          halo.setAttribute('r', (r * 1.55).toFixed(3));
          halo.setAttribute('fill', isWish ? '#ebb24d' : '#e06b7b');
          halo.setAttribute('opacity', '0.26');
          g.appendChild(halo);
        }

        // Teardrop pin path pointing at (0,0)
        const pin = document.createElementNS(svgNS, 'path');
        pin.setAttribute(
          'd',
          `M 0,0 C ${(-r * 0.9).toFixed(3)},${(-r * 0.9).toFixed(3)} ${(-r).toFixed(3)},${(-r * 1.45).toFixed(3)} 0,${(-r * 2.2).toFixed(3)} C ${r.toFixed(3)},${(-r * 1.45).toFixed(3)} ${(r * 0.9).toFixed(3)},${(-r * 0.9).toFixed(3)} 0,0 Z`
        );
        pin.setAttribute('fill', isWish ? '#d6b274' : '#e38b9d');
        pin.setAttribute('stroke', '#151319');
        pin.setAttribute('stroke-width', (unit * 0.45).toFixed(3));
        g.appendChild(pin);

        // Center icon
        const icon = document.createElementNS(svgNS, 'text');
        icon.setAttribute('x', 0);
        icon.setAttribute('y', (-r * 1.02).toFixed(3));
        icon.setAttribute('text-anchor', 'middle');
        icon.setAttribute('font-size', (r * 0.95).toFixed(3));
        icon.setAttribute('fill', '#151319');
        icon.textContent = isWish ? '★' : '♥';
        g.appendChild(icon);

        // Pin name pill label
        const labelText = p.name.length > 10 ? p.name.slice(0, 10) + '…' : p.name;
        const lbl = document.createElementNS(svgNS, 'text');
        lbl.setAttribute('x', 0);
        lbl.setAttribute('y', (unit * 2.4).toFixed(3));
        lbl.setAttribute('text-anchor', 'middle');
        lbl.setAttribute('font-size', (unit * 2.05).toFixed(3));
        lbl.setAttribute('font-family', 'cwTeXMing, Noto Serif TC, serif');
        lbl.setAttribute('font-weight', isSel ? '700' : '600');
        lbl.setAttribute('fill', '#f2ebe7');
        lbl.setAttribute('stroke', '#0e0d10');
        lbl.setAttribute('stroke-width', (unit * 0.68).toFixed(3));
        lbl.setAttribute('paint-order', 'stroke');
        lbl.textContent = labelText;
        g.appendChild(lbl);

        g.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onPinClick(p.id);
        });

        this.pinsLayer.appendChild(g);
      });
    }

    invalidateSize() {
      // Re-fit aspect ratio keeping center
      const aspect = this.getAspect();
      const cx = this.vb.x + this.vb.w / 2;
      const newW = this.vb.h * aspect;
      this.vb.x = cx - newW / 2;
      this.vb.w = newW;
      this.applyViewBox();
    }
  }

  global.CustomVectorMap = CustomVectorMap;
})(window);
