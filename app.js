// ═══════════════════════════════════════════════════════════
//  DATA
// ═══════════════════════════════════════════════════════════
const BUSES = [
  { id:'B-501', route:'5',   lat:40.4093, lng:49.8671, delay:0, speed:48, baseSpeed:48, pax:32 },
  { id:'B-182', route:'18',  lat:40.4150, lng:49.8520, delay:3, speed:42, baseSpeed:42, pax:45 },
  { id:'B-651', route:'65',  lat:40.3980, lng:49.8750, delay:7, speed:28, baseSpeed:28, pax:18 },
  { id:'B-101', route:'106', lat:40.4220, lng:49.8900, delay:0, speed:51, baseSpeed:51, pax:27 },
];

const ROUTE_COLORS = { '5':'#ef4444', '18':'#3b82f6', '65':'#10b981', '106':'#f59e0b' };

const DISTRICTS = {
  '5':  'Binəqədi–Nəsimi–Əhmədli',
  '18': 'Həzi Aslanov–Nərimanov–Xətai',
  '65': 'Suraxanı–Sabunçu–Neftçilər',
  '106':'Nizami–Binəqədi–Maştağa',
};

const ROUTE_INFO = `
Marşrut 5  (qırmızı): Binəqədi Bazarı → Neftçilər → 28 May → Nəsimi → Əhmədli → Hövsan
Marşrut 18 (mavi):   Həzi Aslanov → Koroğlu → Nəriman Nərimanov → Xətai → 28 May
Marşrut 65 (yaşıl):  Zabrat → Maştağa şose → Suraxanı → Sabunçu → Neftçilər → Sahil
Marşrut 106 (sarı):  Nizami → Badamdar → Binəqədi → Lökbatan → Maştağa`.trim();

const ROUTE_PATHS = {
  '5':  [{lat:40.3780,lng:49.8200},{lat:40.3900,lng:49.8350},{lat:40.4093,lng:49.8671},{lat:40.4200,lng:49.8900},{lat:40.4350,lng:49.9100}],
  '18': [{lat:40.4150,lng:49.8520},{lat:40.4100,lng:49.8600},{lat:40.4050,lng:49.8700},{lat:40.3950,lng:49.8800}],
  '65': [{lat:40.3980,lng:49.8750},{lat:40.4000,lng:49.8900},{lat:40.4100,lng:49.9000},{lat:40.4200,lng:49.9150}],
  '106':[{lat:40.4220,lng:49.8900},{lat:40.4150,lng:49.8750},{lat:40.4050,lng:49.8600},{lat:40.3900,lng:49.8500}],
};

// ═══════════════════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════════════════
const activeMarkers = {};
const busProgress   = {};   // { progress:0-1, dir:1|-1 }
const busHistory    = {};   // last 6 speed readings
const sentAlerts    = new Set();
let   activePolyline = null;
let   mapInstance    = null;
let   currentFilter  = 'all';

// ═══════════════════════════════════════════════════════════
//  CORE: XƏRİTƏ
// ═══════════════════════════════════════════════════════════
function initMap() {
  mapInstance = new google.maps.Map(document.getElementById('map'), {
    center: { lat:40.4093, lng:49.8671 }, zoom:13,
  });

  BUSES.forEach(bus => {
    busProgress[bus.id] = { progress: Math.random(), dir: 1 };
    syncBusLatLng(bus);
    activeMarkers[bus.id] = createBusMarker(bus);
  });

  loadRoadRoutes();
  updateSidebar(BUSES);
  updateStats();

  setInterval(mainLoop, 2000);
}

function mainLoop() {
  BUSES.forEach(bus => {
    moveBus(bus);
    updateBusSpeed(bus);         // sürət dəyişimi + anomaliya simulyasiyası
    detectAnomalies(bus);        // SİSTEM 3
    animateMarker(activeMarkers[bus.id], bus.lat, bus.lng);
    bus.pax = Math.max(5, Math.min(65, bus.pax + Math.floor((Math.random()-0.5)*4)));
  });
  const vis = currentFilter==='all' ? BUSES : BUSES.filter(b=>b.route===currentFilter);
  updateSidebar(vis);
  updateStats();
}

// Google Directions API ilə real yol xətləri
function loadRoadRoutes() {
  const ds = new google.maps.DirectionsService();
  ['5','18','65','106'].forEach(route => {
    const wpts = ROUTE_PATHS[route];
    ds.route({
      origin:      wpts[0],
      destination: wpts[wpts.length-1],
      waypoints:   wpts.slice(1,-1).map(p=>({ location:p, stopover:false })),
      travelMode:  google.maps.TravelMode.DRIVING,
    }, (res, status) => {
      if (status !== 'OK') return;
      ROUTE_PATHS[route] = res.routes[0].overview_path.map(p=>({ lat:p.lat(), lng:p.lng() }));
    });
  });
}

function createBusMarker(bus) {
  const marker = new google.maps.Marker({
    map: mapInstance,
    position: { lat:bus.lat, lng:bus.lng },
    title: bus.id,
    label: { text:bus.route, color:'white', fontWeight:'bold', fontSize:'12px' },
    icon: {
      path: google.maps.SymbolPath.CIRCLE, scale:20,
      fillColor: ROUTE_COLORS[bus.route], fillOpacity:1,
      strokeColor: delayColor(bus.delay), strokeWeight:3,
    },
  });

  const iw = new google.maps.InfoWindow();
  marker.addListener('click', () => {
    showRoutePath(bus);
    iw.setContent(buildPopup(bus));
    iw.open(mapInstance, marker);
  });
  return marker;
}

function buildPopup(bus) {
  const analyzeBtn = bus.delay > 0
    ? `<button onclick="analyzeDelay('${bus.id}')"
         style="margin-top:8px;width:100%;padding:6px;border:1px solid #c7d2fe;
                border-radius:6px;background:#eef2ff;cursor:pointer;font-size:12px;color:#4338ca;">
         ✨ AI ilə gecikməni analiz et
       </button>
       <div id="explain-${bus.id}"
            style="display:none;margin-top:6px;padding:8px;background:#f8f9ff;
                   border-left:3px solid #3b82f6;border-radius:4px;font-size:12px;
                   color:#1e293b;line-height:1.6;"></div>`
    : '<div style="font-size:11px;color:#22c55e;margin-top:6px;">✓ Heç bir problem yoxdur.</div>';

  return `
    <div style="font-family:sans-serif;padding:4px;min-width:180px;">
      <div style="font-size:15px;font-weight:600;margin-bottom:8px;">🚌 Avtobus ${bus.id}</div>
      <div style="font-size:13px;color:#555;margin-bottom:3px;">Marşrut: <strong style="color:${ROUTE_COLORS[bus.route]}">${bus.route}</strong> — ${DISTRICTS[bus.route]}</div>
      <div style="font-size:13px;color:#555;margin-bottom:3px;">Vəziyyət: <strong style="color:${bus.delay===0?'#22c55e':'#ef4444'}">${bus.delay===0?'✓ Vaxtında':'⚠ '+bus.delay+' dəq gecikmə'}</strong></div>
      <div style="font-size:13px;color:#555;margin-bottom:3px;">Sürət: <strong>${bus.speed} km/h</strong></div>
      <div style="font-size:13px;color:#555;margin-bottom:3px;">Sərnişin: <strong>${bus.pax} nəfər</strong></div>
      <div style="font-size:13px;color:#555;margin-bottom:3px;">Koordinat: <strong>${bus.lat.toFixed(4)}, ${bus.lng.toFixed(4)}</strong></div>
      ${analyzeBtn}
    </div>`;
}

function showRoutePath(bus) {
  if (activePolyline) { activePolyline.setMap(null); activePolyline = null; }
  activePolyline = new google.maps.Polyline({
    path: ROUTE_PATHS[bus.route], geodesic:true,
    strokeColor: ROUTE_COLORS[bus.route], strokeOpacity:0.85, strokeWeight:4, map:mapInstance,
  });
}

function animateMarker(marker, newLat, newLng) {
  const p = marker.getPosition();
  const sLat = p.lat(), sLng = p.lng();
  let i = 0;
  const iv = setInterval(() => {
    i++;
    marker.setPosition({ lat: sLat+(newLat-sLat)*(i/30), lng: sLng+(newLng-sLng)*(i/30) });
    if (i>=30) clearInterval(iv);
  }, 16);
}

// ═══════════════════════════════════════════════════════════
//  HƏRƏKƏT
// ═══════════════════════════════════════════════════════════
function moveBus(bus) {
  const state = busProgress[bus.id];
  state.progress += 0.02 * state.dir;
  if (state.progress >= 1) { state.progress = 1; state.dir = -1; }
  else if (state.progress <= 0) { state.progress = 0; state.dir = 1; }
  syncBusLatLng(bus);
}

function syncBusLatLng(bus) {
  const path = ROUTE_PATHS[bus.route];
  const seg  = path.length - 1;
  if (seg <= 0) return;
  const tot  = busProgress[bus.id].progress * seg;
  const s    = Math.min(Math.floor(tot), seg-1);
  const t    = tot - s;
  bus.lat    = path[s].lat + (path[s+1].lat - path[s].lat) * t;
  bus.lng    = path[s].lng + (path[s+1].lng - path[s].lng) * t;
}

// Sürəti realist şəkildə dəyişdir, bəzən anomaliya simulyasiyası
function updateBusSpeed(bus) {
  const roll = Math.random();
  if (roll < 0.018) {           // 1.8% — qəfil dayanma
    bus.speed = Math.floor(Math.random() * 4);
    bus.delay = Math.min(15, bus.delay + 1);
  } else if (roll < 0.035) {   // 1.7% — kəskin yavaşlama
    bus.speed = Math.max(7, Math.floor(bus.baseSpeed * 0.22));
  } else {                     // normal variasiya
    const h = new Date().getHours();
    const f = (h>=7&&h<=9)||(h>=17&&h<=19) ? 0.70 : 0.90;
    bus.speed = Math.max(12, Math.floor(bus.baseSpeed * f * (0.85 + Math.random()*0.3)));
  }
}

function delayColor(d) { return d===0?'#22c55e':d<=5?'#f59e0b':'#ef4444'; }

// ═══════════════════════════════════════════════════════════
//  UI
// ═══════════════════════════════════════════════════════════
function updateStats() {
  document.getElementById('stat-active').textContent = BUSES.length;
  document.getElementById('stat-delay').textContent  = BUSES.filter(b=>b.delay>0).length;
  document.getElementById('stat-ontime').textContent = BUSES.filter(b=>b.delay===0).length;
  document.getElementById('stat-speed').textContent  = Math.round(BUSES.reduce((s,b)=>s+b.speed,0)/BUSES.length);
}

function updateSidebar(buses) {
  const list = document.getElementById('bus-list');
  const timeEl = document.getElementById('bus-update-time');
  const now = new Date();
  const t   = `${now.getHours()}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
  if (timeEl) timeEl.textContent = t;

  list.innerHTML = '';

  buses.forEach(bus => {
    const speedPct = Math.min(100, Math.round(bus.speed / bus.baseSpeed * 100));
    const el = document.createElement('div');
    el.className = 'bus-card';
    el.innerHTML = `
      <div class="bus-card-top">
        <span class="route-badge" style="background:${ROUTE_COLORS[bus.route]}">${bus.route}</span>
        <span class="bus-id">${bus.id}</span>
        <span class="status-dot" style="background:${delayColor(bus.delay)}"></span>
      </div>
      <div class="speed-bar-wrap">
        <div class="speed-bar" style="width:${speedPct}%;background:${delayColor(bus.delay)}"></div>
      </div>
      <div class="bus-card-bottom">
        <span class="status-text ${bus.delay===0?'ok':'late'}">${bus.delay===0?'✓ Vaxtında':'⚠ '+bus.delay+' dəq'}</span>
        <span class="bus-meta">
          <span>👤 ${bus.pax}</span>
          <span>⚡ ${bus.speed} km/h</span>
        </span>
      </div>`;
    el.onclick = () => {
      mapInstance.panTo({ lat:bus.lat, lng:bus.lng });
      google.maps.event.trigger(activeMarkers[bus.id], 'click');
    };
    list.appendChild(el);
  });
}

function filterRoute(route, btn) {
  currentFilter = route;
  document.querySelectorAll('.filter-btn').forEach(b=>b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  BUSES.forEach(bus => activeMarkers[bus.id].setVisible(route==='all'||bus.route===route));
  if (activePolyline) { activePolyline.setMap(null); activePolyline=null; }
  updateSidebar(route==='all'?BUSES:BUSES.filter(b=>b.route===route));
}

// ═══════════════════════════════════════════════════════════
//  SİSTEM 1: AĞILLI GECİKMƏ ANALİZİ
// ═══════════════════════════════════════════════════════════
async function analyzeDelay(busId) {
  const bus = BUSES.find(b=>b.id===busId);
  const el  = document.getElementById('explain-'+busId);
  if (!bus||!el) return;

  el.style.display = 'block';
  el.innerHTML = '<em style="color:#999;font-size:11px;">⏳ AI analiz edir...</em>';

  const h = new Date().getHours();
  const saatKontekst = h>=7&&h<=9   ? 'səhər saat-pik (07:00–09:00)' :
                       h>=17&&h<=19  ? 'axşam saat-pik (17:00–19:00)' :
                       h>=12&&h<=14  ? 'günorta tıxacı' : 'normal trafikə uyğun saat';

  const prompt = `Sən Bakı şəhəri İctimai Nəqliyyat İdarəsinin dispetçer AI köməkçisisən.

Avtobus ${busId} (Marşrut ${bus.route}, ${DISTRICTS[bus.route]} istiqaməti):
• Gecikmə: ${bus.delay} dəqiqə
• Cari sürət: ${bus.speed} km/h (normal: ${bus.baseSpeed} km/h)
• Vaxt: ${saatKontekst}

Bu gecikmənin 2–3 ehtimal olunan səbəbini Azərbaycanca, konkret Bakı yeri/rayon adları ilə
sanki real dispetçersən kimi 3–4 cümlə izah et. Hər səbəbi ayrı cümlədə ver.
"Güman ki...", "Ehtimal ki..." kimi ifadələr işlət.`;

  try {
    const cavab = await callAI(prompt);
    el.innerHTML = `<div style="line-height:1.65;color:#1e293b;">${cavab.replace(/\n/g,'<br>')}</div>`;
  } catch (err) {
    el.textContent = 'Xəta: '+err.message;
  }
}

// ═══════════════════════════════════════════════════════════
//  SİSTEM 2: SƏRNİŞİN ÜÇÜN AI SƏYAHƏT ASSİSTENTİ
// ═══════════════════════════════════════════════════════════
function buildTravelContext() {
  const statusLines = BUSES.map(b => {
    const eta = Math.round((1 - busProgress[b.id].progress) * 18 + 2);
    return `Marşrut ${b.route}: avtobus ${b.id}, ` +
           (b.delay===0 ? 'vaxtında' : b.delay+' dəq gecikir') +
           `, sürət ${b.speed} km/h, növbəti dayanacağa ~${eta} dəq`;
  }).join('\n');

  return `MARŞRUT MƏLUMATLARI:\n${ROUTE_INFO}\n\nCARI VƏZİYYƏT (${new Date().toLocaleTimeString('az-AZ')}):\n${statusLines}`;
}

async function sendChat() {
  const input = document.getElementById('chat-in');
  const msgs  = document.getElementById('chat-msgs');
  const sual  = input.value.trim();
  if (!sual) return;

  const uDiv = document.createElement('div');
  uDiv.className = 'msg user'; uDiv.textContent = sual;
  msgs.appendChild(uDiv);
  input.value = '';

  const typing = document.createElement('div');
  typing.className = 'msg ai loading'; typing.id = 'typing';
  typing.textContent = '⏳ Düşünürəm...';
  msgs.appendChild(typing);
  msgs.scrollTop = msgs.scrollHeight;

  try {
    const cavab = await callAI([
      {
        role: 'system',
        content: `Sən Bakı İctimai Nəqliyyat Mobil Assistentisən.
Yalnız Azərbaycan dilində, qısa (2–4 cümlə), konkret, faydalı cavab ver.
Soruşulmayan məlumat vermə. Bilmirsənsə, dürüst de.

${buildTravelContext()}`,
      },
      { role: 'user', content: sual },
    ], { maxTokens: 280, temp: 0.4 });

    typing.remove();
    const aDiv = document.createElement('div');
    aDiv.className = 'msg ai'; aDiv.textContent = cavab;
    msgs.appendChild(aDiv);
  } catch (err) {
    typing.remove();
    const eDiv = document.createElement('div');
    eDiv.className = 'msg ai'; eDiv.textContent = 'Xəta: '+err.message;
    msgs.appendChild(eDiv);
  }
  msgs.scrollTop = msgs.scrollHeight;
}

// ═══════════════════════════════════════════════════════════
//  SİSTEM 3: ANOMALİYA AŞKARLAMA VƏ XƏBƏRDARLİQ
// ═══════════════════════════════════════════════════════════
function detectAnomalies(bus) {
  if (!busHistory[bus.id]) busHistory[bus.id] = [];
  const hist = busHistory[bus.id];
  hist.push(bus.speed);
  if (hist.length > 6) hist.shift();
  if (hist.length < 4) return;

  const alertKey = `${bus.id}-${Math.floor(Date.now()/120000)}`; // 2 dəqiqədə bir
  if (sentAlerts.has(alertKey)) return;

  const prevAvg = hist.slice(0, -1).reduce((s,v)=>s+v,0) / (hist.length-1);
  let   type    = null;

  if (bus.speed < 5 && prevAvg > 20) {
    type = 'stop';
  } else if (bus.speed < prevAvg * 0.35 && prevAvg > 20) {
    type = 'slow';
  } else if (routeDeviation(bus) > 0.003) {
    type = 'deviation';
  }

  if (type) {
    sentAlerts.add(alertKey);
    fireAnomalyAlert(bus, type);
  }
}

function routeDeviation(bus) {
  const path = ROUTE_PATHS[bus.route];
  let min = Infinity;
  for (let i = 0; i < path.length-1; i++) {
    min = Math.min(min, ptSegDist(
      bus.lat, bus.lng,
      path[i].lat, path[i].lng,
      path[i+1].lat, path[i+1].lng
    ));
  }
  return min;
}

function ptSegDist(px,py,ax,ay,bx,by) {
  const dx=bx-ax, dy=by-ay;
  if (!dx&&!dy) return Math.hypot(px-ax, py-ay);
  const t = Math.max(0, Math.min(1, ((px-ax)*dx+(py-ay)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(px-ax-t*dx, py-ay-t*dy);
}

async function fireAnomalyAlert(bus, type) {
  const labels = {
    stop:      '🛑 Qəfil dayanma',
    slow:      '🐌 Kəskin yavaşlama',
    deviation: '📍 Marşrut kənarlaşması',
  };

  const alertId = 'alert-'+Date.now();
  const container = document.getElementById('anomaly-container');

  const div = document.createElement('div');
  div.id = alertId;
  div.className = `anomaly-alert type-${type}`;
  div.innerHTML = `
    <div style="flex:1;min-width:0;">
      <strong>${labels[type]}</strong> — Avtobus ${bus.id} (Marşrut ${bus.route}, ${DISTRICTS[bus.route]})
      <div id="${alertId}-ai" class="anomaly-ai-text">⏳ AI analiz edir...</div>
    </div>
    <button onclick="document.getElementById('${alertId}').remove()">✕</button>`;
  container.appendChild(div);

  const typeText = {
    stop:      `Avtobus ${bus.id} (Marşrut ${bus.route}, ${DISTRICTS[bus.route]}) qəfil dayandı. Sürət ${bus.speed} km/h.`,
    slow:      `Avtobus ${bus.id} (Marşrut ${bus.route}) sürəti kəskin azaldı: ${bus.speed} km/h (normal: ${bus.baseSpeed} km/h).`,
    deviation: `Avtobus ${bus.id} (Marşrut ${bus.route}) marşrut xəttindən kənara çıxdı.`,
  };

  try {
    const text = await callAI(
      `Bakı nəqliyyat operatoru üçün 1 cümlə izahat yaz, Azərbaycanca, konkret: ${typeText[type]}`
    );
    const aiEl = document.getElementById(alertId+'-ai');
    if (aiEl) aiEl.textContent = '→ '+text;
  } catch (_) {}
}

// ═══════════════════════════════════════════════════════════
//  AI CORE
// ═══════════════════════════════════════════════════════════
async function callAI(promptOrMessages, opts={}) {
  const messages = typeof promptOrMessages === 'string'
    ? [{ role:'user', content:promptOrMessages }]
    : promptOrMessages;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type':'application/json', 'Authorization':`Bearer ${CONFIG.OPENAI_KEY}` },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages,
      max_tokens: opts.maxTokens || 200,
      temperature: opts.temp || 0.35,
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message);
  return data.choices?.[0]?.message?.content || 'Cavab alınmadı.';
}
