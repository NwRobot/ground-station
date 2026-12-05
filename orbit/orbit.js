// LIGHT ORBIT — phone remote for Orbital Stations (design: Gemini Canvas, logic: Claude)
const $ = id => document.getElementById(id);
const esc = s => { const d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; };
const MODES = { color: 'color', white: 'white', playlist: 'playlist', screen: 'screen', audio: 'sound', studio: 'studio' };

// ---- paired stations live only on this phone
const KEY = 'lightorbit.stations.v1';
let stations = [];
try { stations = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { stations = []; }
const saveStations = () => { try { localStorage.setItem(KEY, JSON.stringify(stations)); } catch (e) {} };
const cache = {};            // last state per station id
let current = null;          // station id on the control screen
let S = null;                // state of the current station

function normUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = (location.protocol === 'https:' ? 'https://' : 'http://') + u;
  return u.replace(/\/+$/, '').replace(/\/orbit$/, '');
}

async function call(st, path, body) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(st.url + path, {
      method: body ? 'POST' : 'GET', signal: ctl.signal,
      headers: Object.assign({ 'Content-Type': 'application/json' }, st.token ? { Authorization: 'Bearer ' + st.token } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data.error || ('HTTP ' + r.status)); e.status = r.status; throw e; }
    return data;
  } finally { clearTimeout(t); }
}

// ---- screens
function show(id) { ['screenStations', 'screenControl', 'screenPair'].forEach(s => $(s).classList.toggle('hidden', s !== id)); window.scrollTo(0, 0); }

// ---- station list
function renderList() {
  const box = $('stationList'); box.innerHTML = '';
  $('emptyHint').classList.toggle('hidden', stations.length > 0);
  const sub = document.querySelector('#screenStations .screen-sub');
  if (sub) sub.textContent = stations.length + (stations.length === 1 ? ' station' : ' stations');
  stations.forEach(st => {
    const s = cache[st.id];
    const online = s && !s._error;
    const E = online ? s.effective : null;
    const row = document.createElement('div');
    row.className = 'st-row ' + (online ? 'online' : 'offline');
    const meta = !s ? 'connecting…' : s._error === 401 ? 'not paired anymore - pair again' : s._error ? 'offline' : (E.Power ? (MODES[E.Mode] || E.Mode) + ' ' + E.Brightness + '%' : 'lights off');
    row.innerHTML = `<span class="st-dot"></span><span class="st-swatch" style="background:${online && E.Power ? s.status.current : '#222521'}"></span>
      <div class="st-text"><span class="st-name">${esc(st.name)}</span><span class="st-meta">${esc(meta)}</span></div>
      <button class="st-power ${online && E.Power ? '' : 'off'}" type="button">${online && E.Power ? 'ON' : 'OFF'}</button>`;
    row.onclick = e => { if (e.target.closest('.st-power')) return; openStation(st.id); };
    row.querySelector('.st-power').onclick = async () => {
      if (!online) return;
      try { cache[st.id] = await call(st, '/api/cmd', { action: 'set', patch: { Power: !E.Power } }); } catch (e) {}
      renderList();
    };
    box.appendChild(row);
  });
}
async function refreshAll() {
  await Promise.all(stations.map(async st => {
    try { cache[st.id] = await call(st, '/api/state'); if (!st.custom && cache[st.id].status && cache[st.id].status.station) st.name = cache[st.id].status.station; }
    catch (e) { cache[st.id] = { _error: e.status || 1 }; }
  }));
  saveStations();
  if (!$('screenStations').classList.contains('hidden')) renderList();
}

// ---- control screen
const station = () => stations.find(s => s.id === current);
function openStation(id) { current = id; S = cache[id] && !cache[id]._error ? cache[id] : null; show('screenControl'); renderControl(); pollControl(); }
function setVal(el, v) { if (document.activeElement !== el && el.value != v) el.value = v; }
function renderControl() {
  const st = station(); if (!st) return;
  $('ctlName').textContent = st.name;
  const online = S && !S._error;
  $('ctlStatus').textContent = online ? 'online' : 'offline';
  $('offlineBanner').classList.toggle('hidden', online);
  if (S && S._error === 401) $('offlineBanner').textContent = 'This phone is no longer paired. Remove the station and pair again.';
  else $('offlineBanner').textContent = 'Station offline — check that the PC is on and Tailscale is connected';
  if (!online) return;
  const c = S.config, E = S.effective, s = S.status, on = E.Power;
  $('power').classList.toggle('off', !on);
  $('lcdSwatch').style.background = on ? s.current : '#000';
  $('lcdMode').textContent = !on ? 'off' : MODES[E.Mode] || E.Mode;
  const pl = c.Playlists.find(p => p.Id === E.ActivePlaylist);
  $('lcdInfo').textContent = E.Block ? 'weekly schedule' : E.Mode === 'playlist' && pl ? pl.Name : E.Mode === 'screen' ? 'main display' : (c.StationName || '');
  $('lcdBrt').textContent = String(E.Brightness).padStart(3, '0');
  $('lcdHex').textContent = (on ? s.current : '#000000').toUpperCase();
  $('lcdMeter').style.width = (on ? (['audio', 'studio'].includes(E.Mode) ? Math.min(100, s.level * 100) : E.Brightness) : 0) + '%';
  document.querySelectorAll('.pad').forEach(p => p.classList.toggle('active', p.dataset.mode === E.Mode));
  document.querySelectorAll('.card[data-panel]').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== E.Mode));
  setVal($('brt'), E.Brightness); $('brtVal').textContent = E.Brightness + '%';
  setVal($('colorPick'), E.Color);
  const sw = $('swatches');
  if (sw.dataset.v !== c.Swatches.join()) {
    sw.dataset.v = c.Swatches.join(); sw.innerHTML = '';
    c.Swatches.forEach(hex => { const b = document.createElement('button'); b.type = 'button'; b.style.background = hex; b.onclick = () => send({ Color: hex, Mode: 'color', Power: true }); sw.appendChild(b); });
  }
  const list = $('plist'), key = JSON.stringify([c.Playlists.map(p => [p.Id, p.Name, p.Steps.map(x => x.Color)]), E.ActivePlaylist]);
  if (list.dataset.v !== key) {
    list.dataset.v = key; list.innerHTML = '';
    c.Playlists.forEach((p, i) => {
      const row = document.createElement('div'); row.className = 'pl' + (p.Id === E.ActivePlaylist ? ' active' : '');
      row.innerHTML = `<span class="idx">${String(i + 1).padStart(2, '0')}</span><span class="nm">${esc(p.Name)}</span><span class="dots">${p.Steps.slice(0, 6).map(x => `<i style="background:${x.Color}"></i>`).join('')}</span>`;
      row.onclick = () => send({ ActivePlaylist: p.Id, Mode: 'playlist', Power: true });
      list.appendChild(row);
    });
  }
  $('schedOn').classList.toggle('on', !!c.ScheduleEnabled);
  const blocks = (c.Schedule || []).length;
  $('schedInfo').textContent = !c.ScheduleEnabled ? 'off' : E.Block ? 'running a block now' : blocks ? blocks + ' blocks this week' : 'on, no blocks yet';
}
async function send(patch) {
  const st = station(); if (!st || !S || S._error) return;
  Object.assign(S.config, patch);
  if ('Power' in patch) S.effective.Power = patch.Power;
  if ('Mode' in patch) S.effective.Mode = patch.Mode;
  if ('Brightness' in patch) S.effective.Brightness = patch.Brightness;
  renderControl();
  try { S = cache[st.id] = await call(st, '/api/cmd', { action: 'set', patch }); renderControl(); } catch (e) { flash(e.message); }
}
function flash(msg) { $('lcdInfo').textContent = msg; }
let pollTimer = null;
async function pollControl() {
  clearTimeout(pollTimer);
  if ($('screenControl').classList.contains('hidden') || !station()) return;
  try { S = cache[current] = await call(station(), '/api/state'); } catch (e) { S = cache[current] = { _error: e.status || 1 }; }
  renderControl();
  const fast = S && !S._error && ['audio', 'studio', 'screen', 'playlist'].includes(S.effective.Mode);
  pollTimer = setTimeout(pollControl, fast ? 500 : 1500);
}
function throttle(fn, ms) {
  let t = 0, pending = null, timer = null;
  return (...a) => {
    pending = a; const now = Date.now();
    if (now - t >= ms) { t = now; fn(...pending); pending = null; }
    else if (!timer) timer = setTimeout(() => { timer = null; t = Date.now(); if (pending) { fn(...pending); pending = null; } }, ms - (now - t));
  };
}

// ---- wiring: control
$('backBtn').onclick = () => { current = null; show('screenStations'); renderList(); refreshAll(); };
$('power').onclick = () => S && !S._error && send({ Power: !S.effective.Power });
document.querySelectorAll('.pad').forEach(p => p.onclick = () => send({ Mode: p.dataset.mode, Power: true }));
const sendBrt = throttle(v => send({ Brightness: v }), 120);
$('brt').oninput = e => { $('brtVal').textContent = e.target.value + '%'; sendBrt(parseInt(e.target.value, 10)); };
$('colorPick').oninput = throttle(e => send({ Color: e.target.value, Mode: 'color', Power: true }), 150);
$('schedOn').onclick = () => S && !S._error && send({ ScheduleEnabled: !S.config.ScheduleEnabled });
// forget a station (button added under the schedule card)
(function () {
  const b = document.createElement('button'); b.id = 'forgetBtn'; b.type = 'button'; b.className = 'key-btn key-dark'; b.textContent = 'remove this station';
  b.style.marginTop = '4px';
  b.onclick = () => {
    if (!confirm('Remove this station from Light Orbit?')) return;
    stations = stations.filter(s => s.id !== current); saveStations(); current = null; show('screenStations'); renderList();
  };
  $('screenControl').appendChild(b);
})();

// ---- wiring: pairing
$('addStation').onclick = () => {
  $('addStatus').textContent = '';
  $('addCode').value = '';
  // opened straight from a station (http://station:47615/orbit/) -> prefill its address
  if (!$('addUrl').value && location.pathname.startsWith('/orbit')) $('addUrl').value = location.origin;
  // the long link stays tucked away: scanning the QR fills it in
  $('urlBlock').classList.toggle('hidden', !$('addUrl').value); $('showUrl').classList.toggle('hidden', !!$('addUrl').value);
  show('screenPair');
};
$('addCancel').onclick = () => { show('screenStations'); renderList(); };
$('addCode').oninput = e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); };
$('addConfirm').onclick = async () => {
  const url = normUrl($('addUrl').value), code = $('addCode').value.trim();
  if (!url) { $('addStatus').textContent = 'tap Scan QR code and point it at Orbital Station > Phone remote'; return; }
  if (code.length !== 6) { $('addStatus').textContent = 'the code has 6 digits'; return; }
  if (location.protocol === 'https:' && url.startsWith('http:')) { $('addStatus').textContent = 'use the https:// address shown in Orbital Station > Remote'; return; }
  $('addStatus').textContent = 'connecting…';
  const deviceName = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Light Orbit';
  try {
    const r = await call({ url }, '/api/pair', { code, name: deviceName });
    const typed = $('addName').value.trim(), name = typed || r.station || 'station';
    const existing = stations.find(s => s.url === url);
    if (existing) { existing.token = r.token; existing.name = name; existing.custom = !!typed; }
    else stations.push({ id: Math.random().toString(36).slice(2, 10), name, url, token: r.token, custom: !!typed });
    saveStations();
    $('addName').value = ''; $('addUrl').value = ''; $('addCode').value = '';
    $('addStatus').textContent = 'paired!';
    show('screenStations'); await refreshAll(); renderList();
  } catch (e) {
    $('addStatus').textContent = e.name === 'AbortError' || e instanceof TypeError ? 'can\'t reach the station - check the address and that Tailscale is on' : e.message;
  }
};

// ---- install hint (iPhone Safari, not yet on the home screen)
(function () {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let dismissed = false; try { dismissed = localStorage.getItem('lightorbit.hint') === '1'; } catch (e) {}
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const btn = $('installBtn');
  let androidPrompt = null;
  // Android / Chrome: real install prompt
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); androidPrompt = e; if (!standalone) btn.classList.remove('hidden'); });
  window.addEventListener('appinstalled', () => btn.classList.add('hidden'));
  // iPhone: Safari has no prompt, so show the steps (once on its own, any time from the button)
  if (ios && !standalone) {
    btn.classList.remove('hidden');
    if (!dismissed && !location.hash.includes('s=')) $('installHint').classList.remove('hidden');
  }
  btn.onclick = async () => {
    if (androidPrompt) { androidPrompt.prompt(); try { await androidPrompt.userChoice; } catch (e) {} androidPrompt = null; return; }
    $('installHint').classList.remove('hidden');
  };
  document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { $('installHint').classList.add('hidden'); try { localStorage.setItem('lightorbit.hint', '1'); } catch (e) {} });
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---- QR pairing (2.2): Orbital Station shows a QR with  .../orbit/#s=<station url>&c=<code>&n=<name>
// read it with the in-app scanner, or open it from the iPhone camera -> fields fill in and it connects by itself
function pairFromText(text) {
  let p;
  try { const u = new URL(String(text).trim()); p = new URLSearchParams(u.hash.replace(/^#/, '')); } catch (e) { return false; }
  const s = p.get('s'), c = (p.get('c') || '').replace(/\D/g, '');
  if (!s || c.length !== 6) return false;
  show('screenPair');
  $('addUrl').value = s; $('addCode').value = c;
  if (!$('addName').value && p.get('n')) $('addName').placeholder = p.get('n');
  $('urlBlock').classList.add('hidden');
  $('addStatus').textContent = 'found ' + (p.get('n') || 'your station') + ' - connecting…';
  $('addConfirm').click();
  return true;
}
function loadScript(src) {
  return new Promise((ok, bad) => { if (window.jsQR) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
}
let scanStream = null, scanTimer = 0;
function stopScan() {
  cancelAnimationFrame(scanTimer);
  if (scanStream) scanStream.getTracks().forEach(t => t.stop());
  scanStream = null; $('scanner').classList.add('hidden');
}
async function startScan() {
  $('addStatus').textContent = '';
  try {
    await loadScript('jsQR.js');
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (e) {
    $('addStatus').textContent = 'camera not available - allow camera access, or point the iPhone Camera app at the QR code';
    return;
  }
  const v = $('scanVideo'), cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  v.srcObject = scanStream; v.setAttribute('playsinline', ''); await v.play().catch(() => {});
  $('scanner').classList.remove('hidden');
  const tick = () => {
    if (!scanStream) return;
    if (v.readyState >= 2 && v.videoWidth) {
      const w = 480, h = Math.round(v.videoHeight * w / v.videoWidth); cv.width = w; cv.height = h;
      cx.drawImage(v, 0, 0, w, h);
      const hit = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (hit && hit.data) {
        stopScan();
        if (!pairFromText(hit.data)) $('addStatus').textContent = 'that QR is not a Ground Station code - use the one in Orbital Station > Phone remote';
        return;
      }
    }
    scanTimer = requestAnimationFrame(tick);
  };
  tick();
}
$('scanQr').onclick = startScan;
$('scanClose').onclick = stopScan;
$('showUrl').onclick = () => { $('urlBlock').classList.remove('hidden'); $('showUrl').classList.add('hidden'); $('addUrl').focus(); };

// ---- start
show('screenStations'); renderList(); refreshAll();
if (location.hash.includes('s=')) { const h = location.href; history.replaceState(null, '', location.pathname); pairFromText(h); }
setInterval(() => { if (!$('screenStations').classList.contains('hidden')) refreshAll(); }, 8000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { current ? pollControl() : refreshAll(); } });
