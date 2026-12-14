// ============================================================================
// Lago Interactive UI/UX Prototype (M0.5)
// Simulates: Dark OLED Telemetry Map, Dynamic Live Pins, Breadcrumb Trails,
// Adaptive Speed/High-Speed Alert (>60 km/h), Zero-Friction Geo-Photo Camera,
// Dual-Delivery Home Screen Widget, Ghost Mode (Server Privacy), Trip/Convoy Mode,
// Quick Waypoints, Walkie-Talkie 5s & 9:16 Trip Recap.
// ============================================================================

(function () {
  'use strict';

  // ---------------------- WORLD & ROUTE GEOMETRY ----------------------
  // Coordinate space: 0..1000 x 0..1000 (Stylized Saigon District 1 <-> Thu Thiem)
  const ROADS = [
    { name: 'Đại lộ Võ Văn Kiệt', pts: [[40, 740], [260, 720], [490, 650], [740, 620], [960, 600]], major: true },
    { name: 'Cầu Thủ Thiêm · Quận 1', pts: [[160, 180], [340, 320], [520, 460], [670, 560], [880, 680]], major: true },
    { name: 'Đường Nguyễn Huệ', pts: [[280, 210], [380, 450], [455, 660], [480, 890]], major: true },
    { name: 'Đường Tôn Đức Thắng', pts: [[560, 120], [510, 340], [485, 550], [490, 790]], major: true },
    { name: 'Mai Chí Thọ (Thủ Thiêm)', pts: [[640, 200], [730, 390], [810, 580], [920, 840]], major: true },
    { name: 'Lê Lợi', pts: [[140, 480], [380, 450], [610, 430], [840, 420]], major: false },
    { name: 'Hai Bà Trưng', pts: [[210, 100], [290, 340], [330, 580], [310, 860]], major: false },
    { name: 'Trần Bạch Đằng', pts: [[610, 310], [760, 330], [920, 360]], major: false },
    { name: 'Nguyễn Hữu Cảnh', pts: [[430, 140], [570, 260], [690, 360]], major: false }
  ];

  // Smooth loop paths for riders
  const PATH_SELF = [
    [220, 225], [340, 320], [520, 460], [670, 560],
    [810, 580], [730, 390], [610, 310], [510, 340],
    [380, 450], [280, 340], [220, 225]
  ];

  const PATH_MINH_ANH = [
    [490, 650], [740, 620], [810, 580], [730, 390],
    [570, 260], [510, 340], [485, 550], [490, 650]
  ];

  const PATH_HAI_DANG = [
    [160, 180], [280, 210], [380, 450], [455, 660],
    [260, 720], [330, 580], [290, 340], [160, 180]
  ];

  // ---------------------- APP STATE ----------------------
  const state = {
    camera: { x: 500, y: 470, zoom: 1.05, isDragging: false, dragStartX: 0, dragStartY: 0 },
    self: {
      id: 'self',
      name: 'Bạn',
      initials: 'B',
      color: '#22d3ee',
      path: PATH_SELF,
      t: 0.24,
      x: 475,
      y: 425,
      heading: 38,
      speed: 38,
      battery: 84,
      charging: false,
      privacy: 'live', // 'live' | 'blurred' | 'frozen' | 'sleeping'
      frozenPos: null,
      road: 'Cầu Thủ Thiêm · Quận 1',
      trail: []
    },
    friends: [
      {
        id: 'f1',
        name: 'Minh Anh',
        initials: 'MA',
        color: '#f472b6',
        path: PATH_MINH_ANH,
        t: 0.12,
        x: 620,
        y: 635,
        heading: 85,
        speed: 44,
        battery: 78,
        charging: false,
        statusLabel: 'Đang di chuyển',
        signalLost: false,
        lostMinutes: 0,
        trail: [],
        inConvoy: true
      },
      {
        id: 'f2',
        name: 'Hải Đăng',
        initials: 'HĐ',
        color: '#fb923c',
        path: PATH_HAI_DANG,
        t: 0.35,
        x: 385,
        y: 480,
        heading: 165,
        speed: 66,
        battery: 61,
        charging: true,
        statusLabel: 'Tốc độ cao',
        signalLost: false,
        lostMinutes: 0,
        trail: [],
        inConvoy: true
      },
      {
        id: 'f3',
        name: 'Tuấn Kiệt',
        initials: 'TK',
        color: '#a78bfa',
        path: null,
        x: 315,
        y: 350,
        heading: 0,
        speed: 0,
        battery: 42,
        charging: false,
        statusLabel: 'Quán cà phê',
        signalLost: false,
        lostMinutes: 6,
        trail: [],
        inConvoy: true
      },
      {
        id: 'f4',
        name: 'Vy Vy',
        initials: 'VV',
        color: '#34d399',
        path: null,
        x: 685,
        y: 345,
        heading: 0,
        speed: 0,
        battery: 95,
        charging: true,
        statusLabel: 'Đang ở nhà',
        signalLost: false,
        lostMinutes: 0,
        trail: [],
        inConvoy: false
      }
    ],
    geoPhotos: [],
    waypoints: [],
    convoyActive: false,
    selectedFriendId: null,
    activePhotoId: null,
    watermarkEnabled: true,
    cameraScene: 'sunset',
    walkieTimer: null,
    walkieSeconds: 0,
    lastTick: performance.now()
  };

  // ---------------------- DOM REFERENCES ----------------------
  const mapViewport = document.getElementById('mapViewport');
  const mapCanvas = document.getElementById('mapCanvas');
  const ctx = mapCanvas.getContext('2d');

  const speedSlider = document.getElementById('speedSlider');
  const simSpeedLabel = document.getElementById('simSpeedLabel');
  const selfSpeedBox = document.getElementById('selfSpeedBox');
  const selfSpeedNumber = document.getElementById('selfSpeedNumber');
  const selfRoadName = document.getElementById('selfRoadName');
  const selfPrivacyTag = document.getElementById('selfPrivacyTag');
  const topStatusDot = document.getElementById('topStatusDot');
  const topContextLabel = document.getElementById('topContextLabel');
  const privacyQuickIcon = document.getElementById('privacyQuickIcon');
  const convoyBanner = document.getElementById('convoyBanner');
  const waypointsStrip = document.getElementById('waypointsStrip');
  const convoyAlertToast = document.getElementById('convoyAlertToast');
  const eventLog = document.getElementById('eventLog');

  // Widget elements
  const lagoHomeWidget = document.getElementById('lagoHomeWidget');
  const widgetPhotoImg = document.getElementById('widgetPhotoImg');
  const widgetSenderAvatar = document.getElementById('widgetSenderAvatar');
  const widgetSenderName = document.getElementById('widgetSenderName');
  const widgetDistance = document.getElementById('widgetDistance');
  const widgetTelemetry = document.getElementById('widgetTelemetry');
  const widgetTime = document.getElementById('widgetTime');
  const widgetPushToast = document.getElementById('widgetPushToast');
  const widgetPushText = document.getElementById('widgetPushText');

  // ---------------------- HELPERS ----------------------
  function nowTimeStr() {
    const d = new Date();
    return d.toTimeString().slice(0, 5);
  }

  function addLog(msg, type = 'info') {
    const item = document.createElement('div');
    item.className = `log-item ${type}`;
    item.textContent = `[${nowTimeStr()}] ${msg}`;
    eventLog.prepend(item);
    while (eventLog.children.length > 20) {
      eventLog.removeChild(eventLog.lastChild);
    }
  }

  function distKm(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.max(0.1, (Math.hypot(dx, dy) / 110));
  }

  function samplePath(pts, t) {
    const totalSegs = pts.length - 1;
    const scaled = (((t % 1) + 1) % 1) * totalSegs;
    const idx = Math.floor(scaled);
    const frac = scaled - idx;
    const p0 = pts[idx];
    const p1 = pts[Math.min(idx + 1, totalSegs)];
    const x = p0[0] + (p1[0] - p0[0]) * frac;
    const y = p0[1] + (p1[1] - p0[1]) * frac;
    const angleRad = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const headingDeg = ((angleRad * 180) / Math.PI + 90 + 360) % 360;
    return { x, y, heading: headingDeg };
  }

  function inferRoadName(x, y) {
    if (x > 610 && y > 350) return 'Mai Chí Thọ · Thủ Thiêm';
    if (y > 600) return 'Đại lộ Võ Văn Kiệt · Q.1';
    if (x < 350 && y < 380) return 'Hai Bà Trưng · Quận 1';
    if (x > 460 && x < 620) return 'Cầu Thủ Thiêm · Quận 1';
    return 'Nguyễn Huệ · Quận 1';
  }

  function worldToScreen(wx, wy) {
    const w = mapCanvas.clientWidth;
    const h = mapCanvas.clientHeight;
    return {
      x: (wx - state.camera.x) * state.camera.zoom + w / 2,
      y: (wy - state.camera.y) * state.camera.zoom + h / 2
    };
  }

  function screenToWorld(sx, sy) {
    const w = mapCanvas.clientWidth;
    const h = mapCanvas.clientHeight;
    return {
      x: (sx - w / 2) / state.camera.zoom + state.camera.x,
      y: (sy - h / 2) / state.camera.zoom + state.camera.y
    };
  }

  // ---------------------- SYNTHETIC GEO-PHOTO SCENE RENDERER ----------------------
  function drawSceneToCanvas(canvas, sceneType, timeSeed) {
    const c = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    c.clearRect(0, 0, w, h);

    if (sceneType === 'sunset') {
      const sky = c.createLinearGradient(0, 0, 0, h * 0.65);
      sky.addColorStop(0, '#17153b');
      sky.addColorStop(0.45, '#7c2d6e');
      sky.addColorStop(0.82, '#f97316');
      sky.addColorStop(1, '#fde047');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);

      // Sun glow
      const sun = c.createRadialGradient(w * 0.56, h * 0.5, 6, w * 0.56, h * 0.5, 110);
      sun.addColorStop(0, 'rgba(255, 250, 210, 0.95)');
      sun.addColorStop(0.4, 'rgba(251, 146, 60, 0.45)');
      sun.addColorStop(1, 'rgba(251, 146, 60, 0)');
      c.fillStyle = sun;
      c.fillRect(0, 0, w, h);

      // River & skyline silhouette
      c.fillStyle = '#0c1020';
      const buildings = [25, 48, 70, 35, 95, 60, 42, 82, 55, 30];
      buildings.forEach((bh, i) => {
        c.fillRect(i * (w / 10), h * 0.56 - bh, w / 10 - 3, bh + 10);
      });

      // Bridge cables
      c.strokeStyle = 'rgba(255, 235, 200, 0.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(w * 0.68, h * 0.22);
      c.lineTo(w * 0.72, h * 0.62);
      for (let i = 0; i < 6; i++) {
        c.moveTo(w * 0.68, h * 0.26 + i * 16);
        c.lineTo(w * 0.32 + i * 38, h * 0.6);
      }
      c.stroke();

      // Road perspective
      c.fillStyle = '#111622';
      c.beginPath();
      c.moveTo(0, h * 0.62);
      c.lineTo(w, h * 0.62);
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.fill();

      // Road lane stripes moving subtly
      c.strokeStyle = 'rgba(253, 224, 71, 0.75)';
      c.lineWidth = 4;
      c.setLineDash([18, 22]);
      c.lineDashOffset = -(timeSeed * 0.08);
      c.beginPath();
      c.moveTo(w * 0.5, h * 0.64);
      c.lineTo(w * 0.5, h);
      c.stroke();
      c.setLineDash([]);
    } else if (sceneType === 'night') {
      const bg = c.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#050814');
      bg.addColorStop(0.6, '#0f172a');
      bg.addColorStop(1, '#090d16');
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);

      // Neon city bokeh
      const colors = ['#22d3ee', '#f472b6', '#fb923c', '#a855f7', '#38bdf8'];
      for (let i = 0; i < 24; i++) {
        const bx = ((i * 67 + Math.sin(timeSeed * 0.001 + i) * 6) % w);
        const by = 40 + ((i * 39) % (h * 0.55));
        const r = 6 + (i % 5) * 4;
        c.fillStyle = colors[i % colors.length] + '55';
        c.beginPath();
        c.arc(bx, by, r, 0, Math.PI * 2);
        c.fill();
      }

      // Wet street reflections
      c.fillStyle = '#090c14';
      c.fillRect(0, h * 0.62, w, h * 0.38);
      for (let i = 0; i < 14; i++) {
        c.fillStyle = i % 2 === 0 ? 'rgba(34,211,238,0.22)' : 'rgba(244,114,182,0.22)';
        c.fillRect(20 + i * 26, h * 0.66 + (i % 3) * 18, 12, 60);
      }
    } else {
      // Mountain pass
      const sky = c.createLinearGradient(0, 0, 0, h * 0.6);
      sky.addColorStop(0, '#0c233c');
      sky.addColorStop(0.6, '#1e4d6b');
      sky.addColorStop(1, '#67b7d1');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);

      // Mountains
      c.fillStyle = '#0f2936';
      c.beginPath();
      c.moveTo(0, h * 0.62);
      c.lineTo(w * 0.28, h * 0.3);
      c.lineTo(w * 0.58, h * 0.54);
      c.lineTo(w * 0.85, h * 0.25);
      c.lineTo(w, h * 0.48);
      c.lineTo(w, h);
      c.lineTo(0, h);
      c.fill();

      // Curving asphalt road
      c.fillStyle = '#18202c';
      c.beginPath();
      c.moveTo(w * 0.42, h * 0.58);
      c.quadraticCurveTo(w * 0.65, h * 0.72, w * 0.15, h);
      c.lineTo(w * 0.9, h);
      c.quadraticCurveTo(w * 0.75, h * 0.72, w * 0.56, h * 0.58);
      c.fill();
    }
  }

  function createPhotoDataUrl(sceneType) {
    const temp = document.createElement('canvas');
    temp.width = 480;
    temp.height = 480;
    drawSceneToCanvas(temp, sceneType, performance.now());
    return temp.toDataURL('image/jpeg', 0.88);
  }

  // ---------------------- RENDER DARK OLED MAP ----------------------
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = mapViewport.clientWidth;
    const h = mapViewport.clientHeight;
    mapCanvas.width = w * dpr;
    mapCanvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawMap() {
    const w = mapCanvas.clientWidth;
    const h = mapCanvas.clientHeight;

    // 1. Deep OLED dark base
    ctx.fillStyle = '#070a12';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(state.camera.zoom, state.camera.zoom);
    ctx.translate(-state.camera.x, -state.camera.y);

    // 2. Subtle urban grid blocks
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 1000; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 1000);
      ctx.stroke();
    }
    for (let y = 0; y <= 1000; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1000, y);
      ctx.stroke();
    }

    // 3. Saigon River curved silhouette
    ctx.beginPath();
    ctx.moveTo(590, 0);
    ctx.bezierCurveTo(640, 220, 520, 380, 575, 560);
    ctx.bezierCurveTo(620, 720, 540, 860, 620, 1000);
    ctx.lineWidth = 74;
    ctx.strokeStyle = '#0b182c';
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.lineWidth = 58;
    ctx.strokeStyle = '#0e203a';
    ctx.stroke();

    // 4. Parks (dark emerald)
    ctx.fillStyle = 'rgba(16, 185, 129, 0.07)';
    ctx.beginPath();
    ctx.roundRect(140, 280, 120, 95, 22);
    ctx.roundRect(700, 210, 130, 80, 24);
    ctx.fill();

    // 5. Roads
    ROADS.forEach((road) => {
      ctx.beginPath();
      road.pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      });
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.lineWidth = road.major ? 10 : 5;
      ctx.strokeStyle = road.major ? '#151e30' : '#101726';
      ctx.stroke();

      if (road.major) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.stroke();
      }
    });

    // District labels
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.font = '700 12px Inter, sans-serif';
    ctx.fillText('QUẬN 1', 330, 520);
    ctx.fillText('THỦ THIÊM', 720, 470);
    ctx.fillText('SÔNG SÀI GÒN', 530, 260);

    // 6. Live Breadcrumb Trails (hidden if self is blurred/frozen)
    const drawTrail = (pts, color, dashed = true) => {
      if (!pts || pts.length < 2) return;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      if (dashed) ctx.setLineDash([7, 7]);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
    };

    state.friends.forEach((f) => {
      if (!f.signalLost) drawTrail(f.trail, `${f.color}66`);
    });

    if (state.self.privacy === 'live') {
      drawTrail(state.self.trail, 'rgba(34, 211, 238, 0.65)');
    }

    // 7. Quick Waypoints (in Convoy Mode)
    const wpIcons = { fuel: '⛽', rest: '☕', hazard: '⚠️', traffic: '🚦' };
    state.waypoints.forEach((wp) => {
      ctx.save();
      ctx.translate(wp.x, wp.y);
      ctx.fillStyle = 'rgba(255, 107, 44, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#151c2c';
      ctx.strokeStyle = '#ff6b2c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(wpIcons[wp.type] || '📍', 0, 1);
      ctx.restore();
    });

    // 8. Geo-Photo Bubble Pins on Map
    state.geoPhotos.forEach((p) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      // Glow
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, Math.PI * 2);
      ctx.fill();

      // White framed circular thumbnail
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      if (p.imgObj && p.imgObj.complete) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(p.imgObj, -16, -16, 32, 32);
        ctx.restore();
      }

      // Tiny camera dot
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(12, 12, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 9. Friend Dynamic Live Pins
    state.friends.forEach((f) => drawDynamicPin(f, false));

    // 10. Self Pin (with Privacy Visualization!)
    drawSelfPin();

    ctx.restore();
  }

  function drawDynamicPin(entity, isSelf) {
    const isMoving = entity.speed >= 3 && !entity.signalLost;
    const isHighSpeed = entity.speed > 60 && !entity.signalLost;

    ctx.save();
    ctx.translate(entity.x, entity.y);

    if (entity.signalLost) {
      ctx.globalAlpha = 0.48;
    }

    // Convoy connection ring
    if (state.convoyActive && (isSelf || entity.inConvoy)) {
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 107, 44, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Heading arrow when moving
    if (isMoving) {
      ctx.save();
      ctx.rotate(((entity.heading - 90) * Math.PI) / 180);
      ctx.fillStyle = isHighSpeed ? '#ff2e54' : entity.color;
      ctx.beginPath();
      ctx.moveTo(31, 0);
      ctx.lineTo(20, -7);
      ctx.lineTo(20, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Outer telemetry ring (Orange/Red pulse if > 60 km/h)
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fillStyle = '#0a0f1c';
    ctx.fill();
    ctx.lineWidth = isHighSpeed ? 3.5 : 2.5;
    ctx.strokeStyle = isHighSpeed ? '#ff2e54' : (isMoving ? entity.color : 'rgba(255,255,255,0.45)');
    ctx.stroke();

    if (isHighSpeed) {
      ctx.beginPath();
      ctx.arc(0, 0, 27 + Math.sin(performance.now() * 0.01) * 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 46, 84, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Avatar inner circle
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = entity.color;
    ctx.fill();

    ctx.fillStyle = '#06080d';
    ctx.font = '800 12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(entity.initials, 0, 0.5);

    // Speed badge OR status badge next to avatar
    const badgeText = entity.signalLost
      ? `Mất sóng ${entity.lostMinutes}p`
      : isMoving
        ? `${Math.round(entity.speed)} km/h`
        : entity.statusLabel || 'Đang dừng';

    ctx.font = isMoving ? '700 10.5px JetBrains Mono, monospace' : '600 10px Inter, sans-serif';
    const textW = ctx.measureText(badgeText).width;
    const pillW = textW + 14;
    const pillH = 20;

    ctx.fillStyle = isHighSpeed
      ? 'rgba(255, 46, 84, 0.92)'
      : 'rgba(10, 14, 24, 0.9)';
    ctx.strokeStyle = isHighSpeed ? '#ff8aa0' : 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-pillW / 2, 23, pillW, pillH, 99);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(badgeText, 0, 33.5);

    // Mini battery pill top-right
    const batText = `${entity.charging ? '⚡' : ''}${entity.battery}%`;
    ctx.font = '700 9px JetBrains Mono, monospace';
    const bw = ctx.measureText(batText).width + 8;
    ctx.fillStyle = 'rgba(6, 9, 16, 0.92)';
    ctx.beginPath();
    ctx.roundRect(10, -24, bw, 15, 7);
    ctx.fill();
    ctx.fillStyle = entity.battery < 25 ? '#ff5c7a' : '#34d399';
    ctx.fillText(batText, 10 + bw / 2, -16.5);

    ctx.restore();
  }

  function drawSelfPin() {
    const s = state.self;
    if (s.privacy === 'blurred') {
      // Draw translucent ~750m purple privacy zone
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#e9d5ff';
      ctx.font = '700 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('~750m Blurred', 0, 44);
      ctx.restore();

      drawDynamicPin({ ...s, speed: 0, statusLabel: 'Ẩn tốc độ' }, true);
      return;
    }

    if (s.privacy === 'frozen' && s.frozenPos) {
      // Faint real location dot (only visible to self)
      ctx.save();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Frozen public pin stays locked
      drawDynamicPin({
        ...s,
        x: s.frozenPos.x,
        y: s.frozenPos.y,
        speed: 0,
        color: '#38bdf8',
        statusLabel: '🧊 Đã đóng băng'
      }, true);
      return;
    }

    if (s.privacy === 'sleeping') {
      drawDynamicPin({ ...s, speed: 0, color: '#64748b', statusLabel: '💤 zZz (Ngắt GPS)' }, true);
      return;
    }

    drawDynamicPin({ ...s, statusLabel: 'Đang dừng' }, true);
  }

  // ---------------------- SIMULATION LOOP ----------------------
  function tick(now) {
    const dt = Math.min((now - state.lastTick) / 1000, 0.1);
    state.lastTick = now;

    // Move self along path according to speed
    if (state.self.speed >= 3 && state.self.privacy !== 'sleeping') {
      state.self.t = (state.self.t + dt * (state.self.speed / 1900)) % 1;
      const pos = samplePath(state.self.path, state.self.t);
      state.self.x = pos.x;
      state.self.y = pos.y;
      state.self.heading = pos.heading;
      state.self.road = inferRoadName(pos.x, pos.y);
      selfRoadName.textContent = state.self.road;

      const last = state.self.trail[state.self.trail.length - 1];
      if (!last || Math.hypot(pos.x - last.x, pos.y - last.y) > 8) {
        state.self.trail.push({ x: pos.x, y: pos.y });
        if (state.self.trail.length > 34) state.self.trail.shift();
      }
    }

    // Move simulated friends
    state.friends.forEach((f) => {
      if (f.path && !f.signalLost && f.speed >= 3) {
        f.t = (f.t + dt * (f.speed / 2100)) % 1;
        const pos = samplePath(f.path, f.t);
        f.x = pos.x;
        f.y = pos.y;
        f.heading = pos.heading;

        const last = f.trail[f.trail.length - 1];
        if (!last || Math.hypot(pos.x - last.x, pos.y - last.y) > 8) {
          f.trail.push({ x: pos.x, y: pos.y });
          if (f.trail.length > 26) f.trail.shift();
        }
      }
    });

    drawMap();

    // Animate camera viewfinder if open
    const camOverlay = document.getElementById('cameraOverlay');
    if (!camOverlay.classList.contains('hidden')) {
      const camCanvas = document.getElementById('cameraPreviewCanvas');
      if (camCanvas.width !== camCanvas.clientWidth) {
        camCanvas.width = camCanvas.clientWidth || 340;
        camCanvas.height = camCanvas.clientHeight || 420;
      }
      drawSceneToCanvas(camCanvas, state.cameraScene, now);
    }

    requestAnimationFrame(tick);
  }

  // ---------------------- UI SYNC HELPERS ----------------------
  function updateSelfSpeedUI(val) {
    const speed = Number(val);
    state.self.speed = speed;
    simSpeedLabel.textContent = `${speed} km/h`;
    selfSpeedNumber.textContent = String(speed);
    selfSpeedBox.classList.toggle('high-speed', speed > 60);

    document.querySelectorAll('.speed-presets .chip-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === speed);
    });

    updatePrivacyUI();
    updateCameraWatermark();
  }

  function updatePrivacyUI() {
    const mode = state.self.privacy;
    topStatusDot.className = `pulse-dot ${mode}`;

    const metaMap = {
      live: {
        icon: '👁️',
        tag: state.self.speed > 60
          ? '🔥 Live · Cao tốc (>60 km/h)'
          : state.self.speed >= 3
            ? '🟢 Live · Đang di chuyển'
            : '🟢 Live · Đang đứng yên'
      },
      blurred: { icon: '🟣', tag: '🟣 Blurred · Làm mờ ~750m (Ẩn tốc độ)' },
      frozen: { icon: '🧊', tag: '🧊 Frozen · Đóng băng vị trí cũ' },
      sleeping: { icon: '💤', tag: '💤 Sleep Mode · Đã ngắt ping GPS' }
    };

    privacyQuickIcon.textContent = metaMap[mode].icon;
    selfPrivacyTag.textContent = metaMap[mode].tag;

    document.querySelectorAll('.privacy-card').forEach((card) => {
      card.classList.toggle('active', card.dataset.privacy === mode);
    });
  }

  function closeAllSheets() {
    ['friendSheet', 'friendsListSheet', 'privacySheet', 'tripSheet', 'photoModal', 'recapModal'].forEach((id) => {
      document.getElementById(id).classList.add('hidden');
    });
  }

  function spawnFloatingEmoji(emoji) {
    const container = document.getElementById('floatingReactions');
    for (let i = 0; i < 4; i++) {
      const el = document.createElement('div');
      el.className = 'float-emoji';
      el.textContent = emoji;
      el.style.left = `${22 + Math.random() * 56}%`;
      el.style.bottom = `${110 + Math.random() * 40}px`;
      el.style.animationDelay = `${i * 0.08}s`;
      container.appendChild(el);
      setTimeout(() => el.remove(), 1500);
    }
  }

  // ---------------------- GEO-PHOTO & WIDGET PIPELINE ----------------------
  function updateCameraWatermark() {
    const wm = document.getElementById('cameraWatermarkPreview');
    const sp = state.self.speed === 0 ? '0 km/h · Đang dừng' : `${state.self.speed} km/h`;
    wm.textContent = `${sp} · ${state.self.road} · ${nowTimeStr()}`;
    wm.classList.toggle('hidden', !state.watermarkEnabled);

    const safetyPill = document.getElementById('cameraSafetyPill');
    document.getElementById('camSafetySpeed').textContent = String(state.self.speed);
    safetyPill.classList.toggle('hidden', state.self.speed <= 15);
  }

  function pushPhotoToWidget(photo) {
    widgetPhotoImg.src = photo.dataUrl;
    widgetSenderAvatar.textContent = photo.senderInitials;
    widgetSenderAvatar.style.background = photo.senderColor;
    widgetSenderName.textContent = photo.senderName;
    widgetDistance.textContent = `${photo.distanceKm.toFixed(1)} km`;
    widgetTelemetry.textContent = photo.showWatermark ? photo.watermarkText : photo.road;
    widgetTime.textContent = 'Vừa xong';

    // Flash widget animation
    lagoHomeWidget.classList.remove('flash');
    void lagoHomeWidget.offsetWidth;
    lagoHomeWidget.classList.add('flash');

    // Show silent-push notification toast on friend's phone
    widgetPushText.textContent = `Lago Widget · ${photo.senderName} vừa gửi ảnh (${photo.distanceKm.toFixed(1)} km)`;
    widgetPushToast.classList.remove('hidden');
    clearTimeout(pushPhotoToWidget._timer);
    pushPhotoToWidget._timer = setTimeout(() => {
      widgetPushToast.classList.add('hidden');
    }, 3400);
  }

  function addGeoPhoto({ senderName, senderInitials, senderColor, x, y, speed, road, scene, showWatermark }) {
    const dataUrl = createPhotoDataUrl(scene);
    const imgObj = new Image();
    imgObj.src = dataUrl;

    const minhAnh = state.friends[0];
    const distanceKm = senderName === 'Bạn' ? distKm({ x, y }, minhAnh) : distKm({ x, y }, state.self);
    const spLabel = speed === 0 ? '0 km/h · Đang dừng' : `${Math.round(speed)} km/h`;
    const watermarkText = `${spLabel} · ${road} · ${nowTimeStr()}`;

    const photo = {
      id: `p_${Date.now()}`,
      senderName,
      senderInitials,
      senderColor,
      x,
      y,
      speed,
      road,
      dataUrl,
      imgObj,
      showWatermark,
      watermarkText,
      distanceKm,
      reactions: { '🔥': 1, '❤️': 1 }
    };

    state.geoPhotos.push(photo);
    pushPhotoToWidget(photo);
    addLog(`Geo-Photo từ ${senderName} → R2 WebP → Map Pin + Widget (${distanceKm.toFixed(1)}km)`);
    return photo;
  }

  function openPhotoModal(photo) {
    closeAllSheets();
    state.activePhotoId = photo.id;
    document.getElementById('pmAvatar').textContent = photo.senderInitials;
    document.getElementById('pmAvatar').style.background = photo.senderColor;
    document.getElementById('pmSenderName').textContent = photo.senderName;
    document.getElementById('pmMeta').textContent = `Vừa xong · Cách ${photo.distanceKm.toFixed(1)} km · Tồn tại 24h`;
    document.getElementById('pmImage').src = photo.dataUrl;

    const wm = document.getElementById('pmWatermark');
    wm.textContent = photo.watermarkText;
    wm.classList.toggle('hidden', !photo.showWatermark);

    updateReactionCounter(photo);
    document.getElementById('photoModal').classList.remove('hidden');
  }

  function updateReactionCounter(photo) {
    const parts = Object.entries(photo.reactions).map(([e, n]) => `${e} ${n}`);
    document.getElementById('pmReactionCount').textContent = parts.join(' · ');
  }

  // ---------------------- FRIEND INTERACTION ----------------------
  function openFriendSheet(friend) {
    closeAllSheets();
    state.selectedFriendId = friend.id;
    const d = distKm(state.self, friend);
    const eta = Math.max(1, Math.round((d / 28) * 60));

    const avatar = document.getElementById('fsAvatar');
    avatar.textContent = friend.initials;
    avatar.style.background = friend.color;

    document.getElementById('fsName').textContent = friend.name;
    document.getElementById('fsStatusTag').textContent = friend.signalLost
      ? `Mất sóng ${friend.lostMinutes}p`
      : friend.speed > 60
        ? '🔥 Tốc độ cao'
        : friend.speed >= 3
          ? 'Đang di chuyển'
          : friend.statusLabel;

    document.getElementById('fsSub').textContent =
      `Cách bạn ${d.toFixed(1)} km · ~${eta} phút chạy xe · 🔋 ${friend.battery}%${friend.charging ? ' ⚡' : ''}`;
    document.getElementById('fsSpeed').textContent = friend.signalLost ? '--' : `${Math.round(friend.speed)} km/h`;
    document.getElementById('fsDistance').textContent = `${d.toFixed(1)} km`;
    document.getElementById('fsUpdated').textContent = friend.signalLost ? `${friend.lostMinutes}p trước` : 'Vừa xong';

    document.getElementById('friendSheet').classList.remove('hidden');
  }

  function renderFriendsList() {
    const container = document.getElementById('friendsListContainer');
    container.innerHTML = '';
    state.friends.forEach((f) => {
      const d = distKm(state.self, f).toFixed(1);
      const row = document.createElement('div');
      row.className = 'friend-row-item';
      row.innerHTML = `
        <div class="fr-dot" style="background:${f.color}">${f.initials}</div>
        <div class="fr-info">
          <strong>${f.name}</strong>
          <span>${f.signalLost ? `Mất tín hiệu ${f.lostMinutes}p trước` : `${d} km · 🔋 ${f.battery}%${f.charging ? '⚡' : ''}`}</span>
        </div>
        <div class="fr-speed">${f.signalLost ? 'OFF' : `${Math.round(f.speed)} km/h`}</div>
      `;
      row.addEventListener('click', () => {
        state.camera.x = f.x;
        state.camera.y = f.y;
        openFriendSheet(f);
      });
      container.appendChild(row);
    });
  }

  // ---------------------- TRIP RECAP 9:16 RENDERER ----------------------
  function openRecapModal() {
    closeAllSheets();
    const rc = document.getElementById('recapRouteCanvas');
    const rctx = rc.getContext('2d');
    const w = rc.width;
    const h = rc.height;

    rctx.fillStyle = '#070b14';
    rctx.fillRect(0, 0, w, h);

    // Subtle dark grid
    rctx.strokeStyle = 'rgba(255,255,255,0.05)';
    rctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) {
      rctx.beginPath(); rctx.moveTo(x, 0); rctx.lineTo(x, h); rctx.stroke();
    }
    for (let y = 0; y < h; y += 28) {
      rctx.beginPath(); rctx.moveTo(0, y); rctx.lineTo(w, y); rctx.stroke();
    }

    // Glowing route polyline
    const pts = [
      [35, 145], [75, 120], [115, 128], [155, 86], [205, 92], [248, 52], [268, 38]
    ];
    rctx.shadowColor = '#22d3ee';
    rctx.shadowBlur = 14;
    rctx.strokeStyle = '#22d3ee';
    rctx.lineWidth = 4;
    rctx.lineCap = 'round';
    rctx.lineJoin = 'round';
    rctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? rctx.moveTo(p[0], p[1]) : rctx.lineTo(p[0], p[1])));
    rctx.stroke();
    rctx.shadowBlur = 0;

    // Start / Photo / End dots
    pts.forEach((p, i) => {
      if (i === 0 || i === pts.length - 1 || i === 3) {
        rctx.fillStyle = i === pts.length - 1 ? '#ff6b2c' : '#ffffff';
        rctx.beginPath();
        rctx.arc(p[0], p[1], i === 3 ? 5 : 6, 0, Math.PI * 2);
        rctx.fill();
      }
    });

    // Populate up to 3 Geo-Photos
    const strip = document.getElementById('recapPhotosStrip');
    strip.innerHTML = '';
    const photosToShow = state.geoPhotos.slice(-3);
    while (photosToShow.length < 3) {
      const fallbackScene = ['sunset', 'night', 'pass'][photosToShow.length];
      photosToShow.push({ dataUrl: createPhotoDataUrl(fallbackScene) });
    }
    photosToShow.forEach((p) => {
      const img = document.createElement('img');
      img.src = p.dataUrl;
      strip.appendChild(img);
    });

    document.getElementById('recapModal').classList.remove('hidden');
  }

  // ---------------------- QR CODE MOCK ----------------------
  function buildQrGrid() {
    const qr = document.getElementById('qrGrid');
    const pattern = [
      1,1,1,0,1,1,1,
      1,0,1,1,1,0,1,
      1,1,1,0,1,1,1,
      0,1,0,1,0,1,0,
      1,1,1,1,0,1,1,
      1,0,1,0,1,0,1,
      1,1,1,0,1,1,0
    ];
    qr.innerHTML = '';
    pattern.forEach((v) => {
      const cell = document.createElement('div');
      cell.className = v ? 'qr-cell' : 'qr-cell off';
      qr.appendChild(cell);
    });
  }

  // ---------------------- EVENT LISTENERS ----------------------
  // Speed slider & presets
  speedSlider.addEventListener('input', (e) => updateSelfSpeedUI(e.target.value));
  document.querySelectorAll('.speed-presets .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      speedSlider.value = btn.dataset.speed;
      updateSelfSpeedUI(btn.dataset.speed);
    });
  });

  // Map pan & tap detection
  let pointerMoved = false;
  mapCanvas.addEventListener('pointerdown', (e) => {
    state.camera.isDragging = true;
    pointerMoved = false;
    state.camera.dragStartX = e.clientX;
    state.camera.dragStartY = e.clientY;
    mapCanvas.setPointerCapture(e.pointerId);
  });

  mapCanvas.addEventListener('pointermove', (e) => {
    if (!state.camera.isDragging) return;
    const dx = e.clientX - state.camera.dragStartX;
    const dy = e.clientY - state.camera.dragStartY;
    if (Math.hypot(dx, dy) > 4) pointerMoved = true;
    state.camera.x -= dx / state.camera.zoom;
    state.camera.y -= dy / state.camera.zoom;
    state.camera.dragStartX = e.clientX;
    state.camera.dragStartY = e.clientY;
  });

  mapCanvas.addEventListener('pointerup', (e) => {
    state.camera.isDragging = false;
    if (pointerMoved) return;

    const rect = mapCanvas.getBoundingClientRect();
    const worldPt = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);

    // Check Geo-Photo bubble click first
    for (let i = state.geoPhotos.length - 1; i >= 0; i--) {
      const p = state.geoPhotos[i];
      if (Math.hypot(worldPt.x - p.x, worldPt.y - p.y) < 28) {
        openPhotoModal(p);
        return;
      }
    }

    // Check Friend pin click
    for (const f of state.friends) {
      if (Math.hypot(worldPt.x - f.x, worldPt.y - f.y) < 32) {
        openFriendSheet(f);
        return;
      }
    }
  });

  mapCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    state.camera.zoom = Math.max(0.65, Math.min(2.0, state.camera.zoom * factor));
  }, { passive: false });

  // Recenter & quick privacy
  document.getElementById('btnRecenter').addEventListener('click', () => {
    state.camera.x = state.self.x;
    state.camera.y = state.self.y;
    state.camera.zoom = 1.08;
  });

  document.getElementById('btnPrivacyQuick').addEventListener('click', () => {
    closeAllSheets();
    document.getElementById('privacySheet').classList.remove('hidden');
  });

  // Thumb-Zone Dock Buttons
  document.getElementById('btnFriendsList').addEventListener('click', () => {
    closeAllSheets();
    renderFriendsList();
    document.getElementById('friendsListSheet').classList.remove('hidden');
  });

  document.getElementById('btnGhostMode').addEventListener('click', () => {
    closeAllSheets();
    document.getElementById('privacySheet').classList.remove('hidden');
  });

  document.getElementById('btnTripRoom').addEventListener('click', () => {
    closeAllSheets();
    document.getElementById('tripSheet').classList.remove('hidden');
  });

  document.getElementById('btnRecapList').addEventListener('click', openRecapModal);

  // Privacy selection
  document.querySelectorAll('.privacy-card').forEach((card) => {
    card.addEventListener('click', () => {
      const mode = card.dataset.privacy;
      state.self.privacy = mode;
      if (mode === 'frozen') {
        state.self.frozenPos = { x: state.self.x, y: state.self.y };
        addLog('Server Trigger: Đã chốt frozen_location — ẩn mọi di chuyển mới', 'privacy');
      } else if (mode === 'blurred') {
        addLog('Server RPC: Chuyển sang Blurred (~750m), ép speed_kmh = NULL', 'privacy');
      } else if (mode === 'sleeping') {
        addLog('Client Engine: Bật Sleep Mode (zZz), dừng ping GPS tiết kiệm pin', 'privacy');
      } else {
        state.self.frozenPos = null;
        addLog('Privacy: Chuyển về chế độ Live chính xác', 'privacy');
      }
      updatePrivacyUI();
      closeAllSheets();
    });
  });

  // Camera flow
  document.getElementById('btnOpenCamera').addEventListener('click', () => {
    closeAllSheets();
    updateCameraWatermark();
    document.getElementById('cameraOverlay').classList.remove('hidden');
  });

  document.getElementById('btnCloseCamera').addEventListener('click', () => {
    document.getElementById('cameraOverlay').classList.add('hidden');
  });

  document.getElementById('btnToggleWatermark').addEventListener('click', (e) => {
    state.watermarkEnabled = !state.watermarkEnabled;
    e.currentTarget.classList.toggle('active', state.watermarkEnabled);
    e.currentTarget.textContent = `🏷️ Telemetry: ${state.watermarkEnabled ? 'BẬT' : 'TẮT'}`;
    updateCameraWatermark();
  });

  document.querySelectorAll('.scene-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.cameraScene = chip.dataset.scene;
      document.querySelectorAll('.scene-chip').forEach((c) => c.classList.toggle('active', c === chip));
    });
  });

  document.getElementById('btnCapturePhoto').addEventListener('click', () => {
    addGeoPhoto({
      senderName: 'Bạn',
      senderInitials: 'B',
      senderColor: '#22d3ee',
      x: state.self.x + (Math.random() * 14 - 7),
      y: state.self.y + (Math.random() * 14 - 7),
      speed: state.self.speed,
      road: state.self.road,
      scene: state.cameraScene,
      showWatermark: state.watermarkEnabled
    });
    document.getElementById('cameraOverlay').classList.add('hidden');
    spawnFloatingEmoji('📸');
  });

  // Convoy Mode flow
  function setConvoyState(active) {
    state.convoyActive = active;
    convoyBanner.classList.toggle('hidden', !active);
    waypointsStrip.classList.toggle('hidden', !active);
    document.getElementById('tripDockLabel').textContent = active ? 'Đang đoàn' : 'Lập đoàn';
    topContextLabel.textContent = active ? 'Trip Room LG842K · 4 xe' : 'Daily Circle · 4 online';
    if (!active) {
      convoyAlertToast.classList.add('hidden');
      state.waypoints = [];
    }
  }

  document.getElementById('btnStartConvoy').addEventListener('click', () => {
    closeAllSheets();
    setConvoyState(true);
    addLog('Trip Room LG842K đã mở — cấp quyền Live tạm thời cho 4 xe', 'warn');
  });

  document.getElementById('btnEndConvoyTop').addEventListener('click', () => {
    setConvoyState(false);
    addLog('Trip Room kết thúc — RLS tự động ngắt chia sẻ vị trí đoàn!', 'warn');
    openRecapModal();
  });

  // Quick Waypoints
  document.querySelectorAll('.wp-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.wp;
      state.waypoints.push({
        id: `wp_${Date.now()}`,
        type,
        x: state.self.x,
        y: state.self.y
      });
      const labels = { fuel: 'Trạm xăng', rest: 'Quán nghỉ', hazard: 'Đường xấu/ngập', traffic: 'Kẹt xe' };
      addLog(`Đã ghim điểm nóng "${labels[type]}" cho 3 xe đi sau`, 'warn');
      spawnFloatingEmoji(btn.textContent.slice(0, 2));
    });
  });

  // Emoji reactions
  document.querySelectorAll('.emoji-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const emoji = btn.dataset.emoji;
      spawnFloatingEmoji(emoji);
      if (state.activePhotoId && !document.getElementById('photoModal').classList.contains('hidden')) {
        const photo = state.geoPhotos.find((p) => p.id === state.activePhotoId);
        if (photo) {
          photo.reactions[emoji] = (photo.reactions[emoji] || 0) + 1;
          updateReactionCounter(photo);
        }
      }
      addLog(`Đã thả nhanh ${emoji} (Haptic Feedback)`);
    });
  });

  // Walkie-Talkie 5s hold-to-talk
  const walkieBtn = document.getElementById('btnWalkieTalkie');
  const walkieText = document.getElementById('walkieText');

  function startWalkie() {
    if (state.walkieTimer) return;
    state.walkieSeconds = 0;
    walkieBtn.classList.add('recording');
    walkieText.textContent = 'Đang thu 0.0s / 5s';
    state.walkieTimer = setInterval(() => {
      state.walkieSeconds += 0.2;
      if (state.walkieSeconds >= 5) {
        stopWalkie();
      } else {
        walkieText.textContent = `Đang thu ${state.walkieSeconds.toFixed(1)}s / 5s`;
      }
    }, 200);
  }

  function stopWalkie() {
    if (!state.walkieTimer) return;
    clearInterval(state.walkieTimer);
    state.walkieTimer = null;
    walkieBtn.classList.remove('recording');
    walkieText.textContent = 'Giữ nói 5s';
    addLog(`Walkie-Talkie: Đã gửi voice ${Math.max(0.5, state.walkieSeconds).toFixed(1)}s`);
    spawnFloatingEmoji('🎙️');
  }

  walkieBtn.addEventListener('pointerdown', startWalkie);
  walkieBtn.addEventListener('pointerup', stopWalkie);
  walkieBtn.addEventListener('pointerleave', stopWalkie);

  // Close sheet buttons
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
    });
  });

  document.getElementById('btnCloseAlert').addEventListener('click', () => {
    convoyAlertToast.classList.add('hidden');
  });

  // Widget click opens latest photo
  lagoHomeWidget.addEventListener('click', () => {
    if (state.geoPhotos.length > 0) {
      openPhotoModal(state.geoPhotos[state.geoPhotos.length - 1]);
    }
  });

  // Left-panel quick scenario triggers
  document.getElementById('btnToggleSignalLoss').addEventListener('click', (e) => {
    const tk = state.friends[2];
    tk.signalLost = !tk.signalLost;
    e.currentTarget.classList.toggle('active', tk.signalLost);
    addLog(
      tk.signalLost
        ? 'Tuấn Kiệt mất tín hiệu 4G — làm mờ pin & hiển thị vị trí cuối 6p trước'
        : 'Tuấn Kiệt đã kết nối lại 4G & đồng bộ offline buffer',
      'warn'
    );
  });

  document.getElementById('btnSimulateFriendPhoto').addEventListener('click', () => {
    const ma = state.friends[0];
    addGeoPhoto({
      senderName: ma.name,
      senderInitials: ma.initials,
      senderColor: ma.color,
      x: ma.x,
      y: ma.y,
      speed: ma.speed,
      road: inferRoadName(ma.x, ma.y),
      scene: 'night',
      showWatermark: true
    });
    spawnFloatingEmoji('❤️');
  });

  document.getElementById('btnSimulateSeparation').addEventListener('click', () => {
    if (!state.convoyActive) setConvoyState(true);
    convoyAlertToast.classList.remove('hidden');
    addLog('PostGIS Convoy Alert: Hải Đăng cách nhóm chính 2.3 km (> 2.0 km)', 'warn');
  });

  document.getElementById('btnOpenRecapDemo').addEventListener('click', openRecapModal);

  document.getElementById('btnExportRecap').addEventListener('click', () => {
    addLog('Skia Renderer: Đã xuất ảnh Infographic 9:16 sẵn sàng đăng TikTok / IG Story!');
    spawnFloatingEmoji('🎉');
  });

  // ---------------------- INIT ----------------------
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();
  buildQrGrid();

  // Seed 1 initial Geo-Photo so the map & widget look alive immediately
  addGeoPhoto({
    senderName: 'Minh Anh',
    senderInitials: 'MA',
    senderColor: '#f472b6',
    x: 560,
    y: 590,
    speed: 42,
    road: 'Đại lộ Võ Văn Kiệt · Q.1',
    scene: 'sunset',
    showWatermark: true
  });

  updateSelfSpeedUI(38);
  addLog('Khởi động Lago M0.5 Prototype · Map Dark-First sẵn sàng');
  requestAnimationFrame(tick);
})();
