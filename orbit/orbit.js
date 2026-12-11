// L7 LIGHT ORBIT — phone remote for O1 Orbital Stations (design: Neon, logic: Claude)
const $ = id => document.getElementById(id);
const esc = s => { const d = document.createElement('div'); d.textContent = s == null ? '' : s; return d.innerHTML; };
const up = s => String(s == null ? '' : s).toUpperCase();
const MODE_NAME = { color: 'COLOUR', white: 'WHITE', playlist: 'PLAYLIST', screen: 'SCREEN', audio: 'SOUND', studio: 'STUDIO' };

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
function throttle(fn, ms) {
  let t = 0, pending = null, timer = null;
  return (...a) => {
    pending = a; const now = Date.now();
    if (now - t >= ms) { t = now; fn(...pending); pending = null; }
    else if (!timer) timer = setTimeout(() => { timer = null; t = Date.now(); if (pending) { fn(...pending); pending = null; } }, ms - (now - t));
  };
}
function fill(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); }
const syncOf = s => s && !s._error && s.effective.Power && s.status.sync ? s.status.sync : '';

// ---- top pill + ticker
function topPill(text, kind) { $('topPill').className = 'pill' + (kind ? ' ' + kind : ''); $('topPillText').textContent = text; }
const LINES = ['ONE BUTTON. ZERO CONFUSION. THIS IS THE ALIEN WAY.', 'NO MANUAL REQUIRED. WE MADE IT OBVIOUS ON PURPOSE.',
  'TIME HAS BEEN NEATLY REARRANGED FOR YOUR CONVENIENCE.', 'CONNECTION ESTABLISHED. THANK YOU FOR COOPERATING.'];
let lineNo = 0, tickOverride = null;
function tick() {
  const [tag, text, cls] = tickOverride || ['DIRECTIVE', LINES[lineNo % LINES.length], ''];
  $('tickTag').textContent = tag; $('tickTag').className = 'tag' + (cls ? ' ' + cls : '');
  const t = $('tickText'); if (t.textContent === text) return;
  t.style.opacity = 0; setTimeout(() => { t.textContent = text; t.style.opacity = 1; }, 300);
}
setInterval(() => { lineNo++; tick(); }, 12000);

// ---- screens
function show(id) { ['screenStations', 'screenControl', 'screenPair'].forEach(s => $(s).classList.toggle('hidden', s !== id)); window.scrollTo(0, 0); if (id !== 'screenControl') { document.body.classList.remove('syncing'); tickOverride = null; tick(); } }

// ---- MY ROOMS
function renderList() {
  const box = $('stationList'); box.innerHTML = '';
  $('emptyHint').classList.toggle('hidden', stations.length > 0);
  const online = stations.filter(st => cache[st.id] && !cache[st.id]._error).length;
  $('onlineBadge').textContent = online + ' ONLINE';
  if ($('screenStations').classList.contains('hidden')) return;
  topPill(stations.length + (stations.length === 1 ? ' ROOM' : ' ROOMS'), stations.length && !online && Object.keys(cache).length ? 'bad' : stations.length ? '' : 'idle');
  stations.forEach(st => {
    const s = cache[st.id], ok = s && !s._error, E = ok ? s.effective : null, on = ok && E.Power, sync = syncOf(s);
    const row = document.createElement('div');
    row.className = 'room' + (ok ? '' : ' offline') + (sync ? ' sync' : '');
    const meta = !s ? 'CONNECTING…' : s._error === 401 ? 'NOT PAIRED ANYMORE · PAIR AGAIN' : s._error ? 'OFFLINE · PC ASLEEP'
      : sync ? 'A3 STUDIO SYNC · ' + (sync === 'L/R' ? 'L/R LIVE' : 'LIVE') : on ? 'ONLINE · ' + (MODE_NAME[E.Mode] || up(E.Mode)) + ' · ' + E.Brightness + '%' : 'ONLINE · LIGHTS OFF';
    const swatch = sync === 'L/R' ? `<i style="background:${s.status.syncL || s.status.current}"></i><i style="background:${s.status.syncR || s.status.current}"></i>`
      : on ? `<i style="background:${s.status.current}"></i>` : '';
    row.innerHTML = `<span class="rsw">${swatch}</span>
      <div class="grow"><div class="rname">${esc(st.name)}</div><div class="rmeta"><span class="dot ${!s ? 'idle' : ok ? '' : 'idle'}"></span>${esc(meta)}</div></div>
      <button class="qpow ${sync ? 'sync' : on ? '' : 'off'}" type="button" aria-label="Power">${sync ? 'SYNC' : on ? 'ON' : 'OFF'}</button>`;
    row.onclick = e => { if (e.target.closest('.qpow')) return; openStation(st.id); };
    row.querySelector('.qpow').onclick = async () => {
      if (!ok) return;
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
  renderList();
}

// ---- ROOM CONTROL
const station = () => stations.find(s => s.id === current);
function openStation(id) { current = id; S = cache[id] && !cache[id]._error ? cache[id] : null; show('screenControl'); renderControl(); pollControl(); }
function setVal(el, v) { if (document.activeElement !== el && el.value != v) { el.value = v; fill(el); } }

(function () { $('lcdMeter').innerHTML = Array.from({ length: 20 }, (_, i) => `<i class="${i >= 16 ? 'r' : i >= 11 ? 'y' : ''}"></i>`).join(''); })();
function setMeter(v) { const n = Math.round(Math.max(0, Math.min(1, v)) * 20); [...$('lcdMeter').children].forEach((s, i) => s.classList.toggle('on', i < n)); }

const INFO = {
  white: ['icon-mode-white', 'WARM WHITE', 'Soft desk light on every lamp.'],
  screen: ['icon-mode-screen', 'SCREEN SYNC', 'Lamps follow the colours on your PC\'s main display.'],
  audio: ['icon-mode-sound', 'SOUND', 'Lamps react to whatever your PC is playing.'],
  studio: ['icon-mode-studio', 'STUDIO', 'Lamps breathe gently with the mix. Zero harsh flashes.']
};
function renderControl() {
  const st = station(); if (!st) return;
  $('ctlName').textContent = up(st.name);
  const ok = S && !S._error;
  $('offlineBanner').classList.toggle('hidden', ok || !S);
  $('controls').classList.toggle('dim', !ok);
  $('ctlStatus').classList.toggle('bad', !ok);
  $('ctlStatus').firstElementChild.className = 'dot' + (ok ? '' : ' off');
  if (!ok) {
    const unpaired = S && S._error === 401;
    $('ctlStatusText').textContent = S ? (unpaired ? 'NOT PAIRED' : 'STATION UNREACHABLE') : 'CONNECTING…';
    $('offlineTitle').textContent = unpaired ? 'PHONE NOT PAIRED' : 'STATION OFFLINE';
    $('offlineText').textContent = unpaired ? 'This phone was removed from the station. Remove it here and pair again.' : 'Check that your PC is awake and Tailscale is connected.';
    if (S) { topPill('OFFLINE', 'bad'); tickOverride = ['OFFLINE', 'CONNECTION INTERRUPTED. VERIFY PC POWER AND TAILSCALE.', '']; tick(); }
    setMeter(0);
    return;
  }
  const c = S.config, E = S.effective, s = S.status, on = E.Power, sync = syncOf(S);
  const lights = (s.lights || []).filter(l => l.Enabled), conn = lights.filter(l => l.Connected).length;
  const blk = E.Block ? (c.Schedule || []).find(b => b.Id === E.Block) : null;
  $('ctlStatusText').textContent = 'ONLINE · ' + (lights.length ? (conn < lights.length ? conn + '/' + lights.length : conn) + ' LIGHT' + (lights.length === 1 ? '' : 'S') : 'NO LIGHTS');
  document.body.classList.toggle('syncing', !!sync);
  document.body.classList.toggle('dark-room', !on);
  topPill(sync ? 'A3 SYNC' : 'ONLINE', '');
  tickOverride = sync ? ['A3 SYNC', 'YOUR VOICE IS NOW IN CHARGE OF THE ROOM.', 'sync'] : !on ? ['DIRECTIVE', 'DARKNESS CONFIRMED. PRESS THE SEAL TO RESUME.', ''] : null;
  tick();

  // telemetry
  $('teleNormal').classList.toggle('hidden', !!sync);
  $('teleSync').classList.toggle('hidden', !sync);
  if (sync) {
    const stereo = sync === 'L/R';
    $('tele').classList.toggle('mono', !stereo);
    $('syncTag').textContent = stereo ? 'L / R' : 'MONO';
    $('syncChanR').classList.toggle('hidden', !stereo);
    $('syncNameL').textContent = stereo ? 'LEFT' : 'A3 VOICE';
    $('syncSwL').style.background = s.syncL || s.current; $('syncHexL').textContent = up(s.syncL || s.current);
    $('syncSwR').style.background = s.syncR || s.current; $('syncHexR').textContent = up(s.syncR || s.current);
    $('syncReturn').innerHTML = `Room returns to <b>${MODE_NAME[E.Mode] || up(E.Mode)}</b> when A3 stops.`;
  } else {
    $('lcdSwatch').style.background = on ? s.current : '#151412';
    $('lcdMode').textContent = !on ? 'POWER OFF' : MODE_NAME[E.Mode] || up(E.Mode);
    $('lcdHex').textContent = up(on ? s.current : '#000000');
    $('lcdBrt').textContent = on ? E.Brightness : 0;
    const pl = c.Playlists.find(p => p.Id === E.ActivePlaylist);
    $('lcdInfo').textContent = !on ? 'The room is dark. Press the seal to resume.' : blk ? 'Weekly plan · ' + blk.Start + '–' + blk.End
      : E.Mode === 'playlist' ? 'Playlist · ' + (pl ? pl.Name : '—') : E.Mode === 'screen' ? 'Following the main display'
      : E.Mode === 'audio' ? 'Listening to your PC' : E.Mode === 'studio' ? 'Breathing with the mix'
      : E.Mode === 'white' ? 'Warm white · Lamps & Razer' : 'Solid colour · Lamps & Razer';
  }
  setMeter(!on ? 0 : (sync || E.Mode === 'audio' || E.Mode === 'studio') ? s.level : E.Brightness / 100);

  // power + brightness
  $('power').classList.toggle('is-off', !on);
  setVal($('brt'), E.Brightness); $('brtVal').textContent = E.Brightness + '%';

  // pads
  $('pads').classList.toggle('overridden', !!sync);
  document.querySelectorAll('.pad').forEach(p => {
    const active = p.dataset.mode === E.Mode, no = p.querySelector('.no');
    p.classList.toggle('active', active);
    no.textContent = sync && active ? 'RETURN' : no.dataset.n || (no.dataset.n = no.textContent);
    no.classList.toggle('ret', !!(sync && active));
  });

  // mode panel
  const panel = E.Mode === 'color' || E.Mode === 'playlist' ? E.Mode : 'info';
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== panel));
  if (panel === 'info') {
    const [icon, title, text] = INFO[E.Mode] || INFO.white;
    $('infoIcon').src = 'icons/' + icon + '.svg'; $('infoTitle').textContent = title;
    $('infoText').textContent = (E.Mode === 'audio' || E.Mode === 'studio') && s.audio === 'unavailable' ? 'No audio device found on the PC.' : text;
  }
  $('colorTitle').textContent = sync ? 'Queued return colour' : 'Colour & swatches';
  $('colorHex').textContent = up(E.Color);
  if (!wheel.dragging) placeWheelDot(E.Color);
  const sw = $('swatches'), swKey = c.Swatches.join() + '|' + (E.Color || '').toLowerCase();
  if (sw.dataset.v !== swKey) {
    sw.dataset.v = swKey; sw.innerHTML = '';
    c.Swatches.forEach(hex => {
      const b = document.createElement('button'); b.type = 'button'; b.style.background = hex; b.setAttribute('aria-label', hex);
      b.classList.toggle('cur', hex.toLowerCase() === (E.Color || '').toLowerCase());
      b.onclick = () => send({ Color: hex, Mode: 'color', Power: true }); sw.appendChild(b);
    });
  }
  const list = $('plist'), key = JSON.stringify([c.Playlists.map(p => [p.Id, p.Name, p.Steps.map(x => x.Color)]), E.ActivePlaylist]);
  if (list.dataset.v !== key) {
    list.dataset.v = key; list.innerHTML = '';
    c.Playlists.forEach((p, i) => {
      const row = document.createElement('div'); row.className = 'pl' + (p.Id === E.ActivePlaylist ? ' active' : '');
      row.innerHTML = `<span class="idx">${String(i + 1).padStart(2, '0')}</span><span class="nm">${esc(p.Name)}</span><span class="dots">${p.Steps.slice(0, 5).map(x => `<i style="background:${x.Color}"></i>`).join('')}</span>`;
      row.onclick = () => send({ ActivePlaylist: p.Id, Mode: 'playlist', Power: true });
      list.appendChild(row);
    });
    if (!c.Playlists.length) list.innerHTML = '<div class="help" style="margin-top:8px">No playlists yet. Make one in O1 on your PC.</div>';
  }

  // weekly plan
  const blocks = c.Schedule || [], paused = c.ScheduleEnabled && s.override;
  $('schedOn').classList.toggle('on', !!c.ScheduleEnabled);
  $('weekBadge').classList.toggle('off', !c.ScheduleEnabled);
  $('schedCard').className = 'card ' + (paused ? 'paused' : 'sand');
  $('schedTitle').textContent = paused ? 'WEEKLY PLAN · PAUSED' : 'WEEKLY PLAN';
  $('resumeSched').classList.toggle('hidden', !paused);
  $('schedInfo').textContent = !c.ScheduleEnabled ? 'Off · the room stays as you set it' : paused ? 'You took over. The plan waits until you resume.'
    : 'Active · ' + blocks.length + ' block' + (blocks.length === 1 ? '' : 's') + (blk ? ' · running now until ' + blk.End : nextBlock(blocks, s.now));
}
// "· Next 23:00 OFF" from the week's blocks
function nextBlock(blocks, nowIso) {
  if (!blocks.length) return '';
  const now = nowIso ? new Date(nowIso) : new Date(), nowMin = now.getDay() * 1440 + now.getHours() * 60 + now.getMinutes();
  let best = null, bestD = 1e9;
  blocks.forEach(b => { const [h, m] = b.Start.split(':').map(Number); let d = b.Day * 1440 + h * 60 + m - nowMin; if (d <= 0) d += 7 * 1440; if (d < bestD) { bestD = d; best = b; } });
  return best ? ' · Next ' + (bestD >= 1440 ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][best.Day] + ' ' : '') + best.Start + ' ' + (best.Action === 'off' ? 'off' : MODE_NAME[best.Action].toLowerCase()) : '';
}
async function send(patch) {
  const st = station(); if (!st || !S || S._error) return;
  Object.assign(S.config, patch);
  ['Power', 'Mode', 'Brightness', 'Color'].forEach(k => { if (k in patch) S.effective[k] = patch[k]; });
  renderControl();
  try { S = cache[st.id] = await call(st, '/api/cmd', { action: 'set', patch }); renderControl(); } catch (e) { $('lcdInfo').textContent = e.message; }
}
let pollTimer = null;
async function pollControl() {
  clearTimeout(pollTimer);
  if ($('screenControl').classList.contains('hidden') || !station()) return;
  try { S = cache[current] = await call(station(), '/api/state'); } catch (e) { S = cache[current] = { _error: e.status || 1 }; }
  renderControl();
  const fast = S && !S._error && (S.status.sync || ['audio', 'studio', 'screen', 'playlist'].includes(S.effective.Mode));
  pollTimer = setTimeout(pollControl, fast ? 400 : 1500);
}

// ---- colour wheel (hue around, white in the middle)
const wheel = $('wheel'), wcv = wheel.querySelector('canvas');
function hsv2rgb(h, s, v) {
  const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6].map(x => Math.round(x * 255));
}
function rgb2hs(hex) {
  const n = parseInt((hex || '#ffffff').slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h / 6) + 1) % 1, mx ? d / mx : 0];
}
const toHex = rgb => '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('');
(function paintWheel() {
  const c = wcv.getContext('2d'), n = wcv.width, r = n / 2, img = c.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x - r, dy = y - r, d = Math.hypot(dx, dy) / r, i = (y * n + x) * 4;
    if (d > 1) continue;
    const [R, G, B] = hsv2rgb((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1, d, 1);
    img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
})();
function placeWheelDot(hex) {
  const [h, s] = rgb2hs(hex), a = h * 2 * Math.PI, dot = $('wheelDot');
  dot.style.left = (50 + Math.cos(a) * s * 44) + '%'; dot.style.top = (50 + Math.sin(a) * s * 44) + '%'; dot.style.background = hex;
}
const sendColor = throttle(hex => send({ Color: hex, Mode: 'color', Power: true }), 150);
function pickWheel(e) {
  const b = wcv.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1;
  const hex = toHex(hsv2rgb((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1, Math.min(1, Math.hypot(x, y)), 1));
  placeWheelDot(hex); $('colorHex').textContent = hex.toUpperCase(); sendColor(hex);
}
wheel.addEventListener('pointerdown', e => { wheel.dragging = true; wheel.setPointerCapture(e.pointerId); pickWheel(e); });
wheel.addEventListener('pointermove', e => { if (wheel.dragging) pickWheel(e); });
['pointerup', 'pointercancel'].forEach(t => wheel.addEventListener(t, () => { wheel.dragging = false; }));

// ---- wiring: control
$('backBtn').onclick = () => { current = null; clearTimeout(pollTimer); show('screenStations'); renderList(); refreshAll(); };
$('retryBtn').onclick = () => { $('ctlStatusText').textContent = 'RETRYING…'; pollControl(); };
$('power').onclick = () => S && !S._error && send({ Power: !S.effective.Power });
document.querySelectorAll('.pad').forEach(p => p.onclick = () => send({ Mode: p.dataset.mode, Power: true }));
const sendBrt = throttle(v => send({ Brightness: v }), 120);
$('brt').oninput = e => { fill(e.target); $('brtVal').textContent = e.target.value + '%'; sendBrt(parseInt(e.target.value, 10)); };
$('schedOn').onclick = () => S && !S._error && send({ ScheduleEnabled: !S.config.ScheduleEnabled });
$('resumeSched').onclick = async () => {
  const st = station(); if (!st) return;
  try { S = cache[st.id] = await call(st, '/api/cmd', { action: 'resumeSchedule' }); renderControl(); } catch (e) { $('schedInfo').textContent = e.message; }
};
$('forgetBtn').onclick = () => {
  if (!confirm('Remove this station from Light Orbit?')) return;
  stations = stations.filter(s => s.id !== current); saveStations(); current = null; clearTimeout(pollTimer); show('screenStations'); renderList();
};

// ---- wiring: pairing
function pairStatus(text, kind) { const w = $('addStatus'); w.textContent = text; w.className = 'well' + (kind ? ' ' + kind : ''); }
$('addStation').onclick = () => {
  pairStatus('● READY WHEN YOU ARE');
  $('addCode').value = '';
  // opened straight from a station (http://station:47615/orbit/) -> prefill its address
  if (!$('addUrl').value && location.pathname.startsWith('/orbit')) $('addUrl').value = location.origin;
  show('screenPair');
};
const cancelPair = () => { stopScan(); show('screenStations'); renderList(); };
$('addCancel').onclick = cancelPair; $('pairBack').onclick = cancelPair;
$('addCode').oninput = e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); if (e.target.value.length === 6 && $('addUrl').value) pairStatus('● STATION READY — TAP CONNECT ROOM'); };
$('addConfirm').onclick = async () => {
  const url = normUrl($('addUrl').value), code = $('addCode').value.trim();
  if (!url) { pairStatus('Tap SCAN QR CODE and point it at O1 Orbital Station → Remote.', 'err'); return; }
  if (code.length !== 6) { pairStatus('The pair code has 6 digits.', 'err'); return; }
  if (location.protocol === 'https:' && url.startsWith('http:')) { pairStatus('Use the https:// address shown in O1 → Remote.', 'err'); return; }
  pairStatus('● CONNECTING…', 'warn');
  const deviceName = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android phone' : 'Light Orbit';
  try {
    const r = await call({ url }, '/api/pair', { code, name: deviceName });
    const typed = $('addName').value.trim(), name = typed || r.station || 'station';
    const existing = stations.find(s => s.url === url);
    if (existing) { existing.token = r.token; existing.name = name; existing.custom = !!typed; }
    else stations.push({ id: Math.random().toString(36).slice(2, 10), name, url, token: r.token, custom: !!typed });
    saveStations();
    $('addName').value = ''; $('addUrl').value = ''; $('addCode').value = ''; $('addName').placeholder = 'My Room';
    pairStatus('● PAIRED');
    show('screenStations'); await refreshAll();
  } catch (e) {
    pairStatus(e.name === 'AbortError' || e instanceof TypeError ? 'Can\'t reach the station. Check the address and that Tailscale is on.' : e.message, 'err');
  }
};

// ---- install hint (iPhone Safari has no install prompt; Android/Chrome does)
(function () {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let dismissed = false; try { dismissed = localStorage.getItem('lightorbit.hint') === '1'; } catch (e) {}
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const btn = $('installBtn');
  let androidPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); androidPrompt = e; if (!standalone) btn.classList.remove('hidden'); });
  window.addEventListener('appinstalled', () => btn.classList.add('hidden'));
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

// ---- QR pairing: O1 shows a QR with  .../orbit/#s=<station url>&c=<code>&n=<name>
// read it with the in-app scanner, or open it from the phone's camera -> fields fill in and it connects by itself
function pairFromText(text) {
  let p;
  try { const u = new URL(String(text).trim()); p = new URLSearchParams(u.hash.replace(/^#/, '')); } catch (e) { return false; }
  const s = p.get('s'), c = (p.get('c') || '').replace(/\D/g, '');
  if (!s || c.length !== 6) return false;
  show('screenPair');
  $('addUrl').value = s; $('addCode').value = c;
  if (!$('addName').value && p.get('n')) $('addName').placeholder = p.get('n');
  pairStatus('● FOUND ' + up(p.get('n') || 'your station') + ' — CONNECTING…', 'warn');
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
  try {
    await loadScript('jsQR.js');
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (e) {
    pairStatus('Camera not available. Allow camera access, or point the phone\'s Camera app at the QR code.', 'err');
    return;
  }
  const v = $('scanVideo'), cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  v.srcObject = scanStream; await v.play().catch(() => {});
  $('scanner').classList.remove('hidden');
  const loop = () => {
    if (!scanStream) return;
    if (v.readyState >= 2 && v.videoWidth) {
      const w = 480, h = Math.round(v.videoHeight * w / v.videoWidth); cv.width = w; cv.height = h;
      cx.drawImage(v, 0, 0, w, h);
      const hit = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (hit && hit.data) {
        stopScan();
        if (!pairFromText(hit.data)) pairStatus('That QR is not an O1 code. Use the one in O1 Orbital Station → Remote.', 'err');
        return;
      }
    }
    scanTimer = requestAnimationFrame(loop);
  };
  loop();
}
$('scanQr').onclick = startScan;
$('scanClose').onclick = stopScan; $('scanClose2').onclick = stopScan;

// ---- start
fill($('brt'));
show('screenStations'); renderList(); refreshAll();
if (location.hash.includes('s=')) { const h = location.href; history.replaceState(null, '', location.pathname); pairFromText(h); }
setInterval(() => { if (!$('screenStations').classList.contains('hidden')) refreshAll(); }, 8000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { current ? pollControl() : refreshAll(); } });
