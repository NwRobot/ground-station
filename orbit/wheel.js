// GROUND STATION colour wheel: replaces the system colour dialog for every <input type="color">.
// Tap a colour swatch -> a wheel (hue around, white in the middle) + brightness slider + hex field.
// It writes back into the same input and fires 'input' (live) and 'change' (on Done), so existing handlers keep working.
(function () {
  const css = `
  .gw-bg{position:fixed;inset:0;z-index:9999;background:rgba(30,29,26,.45);display:flex;align-items:center;justify-content:center;padding:16px}
  .gw-bg.gw-hidden{display:none}
  .gw{width:min(340px,100%);background:#F1E6D2;border:3px solid #1E1D1A;border-radius:20px;box-shadow:5px 5px 0 #1E1D1A;padding:16px;font-family:Rubik,system-ui,sans-serif;color:#1E1D1A}
  .gw-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
  .gw-head b{font-family:Fredoka,Rubik,sans-serif;font-size:19px}
  .gw-x{width:36px;height:36px;border:2.5px solid #1E1D1A;border-radius:10px;background:#DCC9A9;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 #1E1D1A}
  .gw-wheel{position:relative;width:100%;aspect-ratio:1;touch-action:none;cursor:crosshair}
  .gw-wheel canvas{width:100%;height:100%;display:block;border-radius:50%;border:3px solid #1E1D1A;box-sizing:border-box;box-shadow:3px 3px 0 #1E1D1A}
  .gw-dot{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2.5px #1E1D1A;pointer-events:none}
  .gw-row{display:flex;align-items:center;gap:10px;margin-top:14px}
  .gw-row label{font-size:13px;font-weight:600;min-width:74px}
  .gw-row input[type=range]{flex:1;accent-color:#4E6851;height:28px}
  .gw-sw{width:46px;height:46px;border-radius:12px;border:3px solid #1E1D1A;box-shadow:2px 2px 0 #1E1D1A;flex:none}
  .gw-hex{flex:1;min-width:0;height:42px;border:2.5px solid #1E1D1A;border-radius:12px;background:#fff8ea;font:600 16px 'IBM Plex Mono',ui-monospace,monospace;padding:0 10px;text-transform:uppercase;color:#1E1D1A}
  .gw-ok{height:46px;padding:0 20px;border:3px solid #1E1D1A;border-radius:14px;background:#4E6851;color:#F1E6D2;font:700 16px Fredoka,Rubik,sans-serif;cursor:pointer;box-shadow:3px 3px 0 #1E1D1A}
  .gw-ok:active,.gw-x:active{transform:translate(2px,2px);box-shadow:1px 1px 0 #1E1D1A}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const bg = document.createElement('div'); bg.className = 'gw-bg gw-hidden';
  bg.innerHTML = `<div class="gw" role="dialog" aria-label="Pick a colour">
    <div class="gw-head"><b>Pick a colour</b><button class="gw-x" type="button" aria-label="Close">✕</button></div>
    <div class="gw-wheel"><canvas width="560" height="560"></canvas><span class="gw-dot"></span></div>
    <div class="gw-row"><label>Brightness</label><input class="gw-v" type="range" min="0" max="100" value="100"></div>
    <div class="gw-row"><span class="gw-sw"></span><input class="gw-hex" maxlength="7" spellcheck="false" aria-label="Hex colour"><button class="gw-ok" type="button">Done</button></div>
  </div>`;
  document.body.appendChild(bg);
  const cv = bg.querySelector('canvas'), dot = bg.querySelector('.gw-dot'), vIn = bg.querySelector('.gw-v'),
        sw = bg.querySelector('.gw-sw'), hexIn = bg.querySelector('.gw-hex'), wheel = bg.querySelector('.gw-wheel');

  // paint the wheel once: hue by angle, saturation by distance from centre (full value)
  (function paint() {
    const c = cv.getContext('2d'), n = cv.width, r = n / 2, img = c.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = x - r, dy = y - r, d = Math.sqrt(dx * dx + dy * dy) / r, i = (y * n + x) * 4;
      if (d > 1) { img.data[i + 3] = 0; continue; }
      const [R, G, B] = hsv2rgb((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1, d, 1);
      img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  })();

  function hsv2rgb(h, s, v) {
    const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
    const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }
  function rgb2hsv(r, g, b) {
    r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [((h / 6) + 1) % 1, mx ? d / mx : 0, mx];
  }
  const toHex = rgb => '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('');
  const parse = hex => /^#?[0-9a-f]{6}$/i.test(hex) ? hex.replace('#', '').match(/../g).map(x => parseInt(x, 16)) : null;

  let target = null, H = 0, S = 0, V = 1;
  function show(fire) {
    const hex = toHex(hsv2rgb(H, S, V));
    const a = H * 2 * Math.PI; dot.style.left = (50 + Math.cos(a) * S * 50) + '%'; dot.style.top = (50 + Math.sin(a) * S * 50) + '%';
    dot.style.background = toHex(hsv2rgb(H, S, 1)); sw.style.background = hex; cv.style.filter = `brightness(${0.25 + V * 0.75})`;
    if (document.activeElement !== hexIn) hexIn.value = hex.toUpperCase();
    if (fire && target) { target.value = hex; target.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  function open(inp) {
    target = inp; const rgb = parse(inp.value) || [255, 255, 255]; [H, S, V] = rgb2hsv(...rgb);
    vIn.value = Math.round(V * 100); bg.classList.remove('gw-hidden'); show(false);
  }
  function close() {
    if (target) target.dispatchEvent(new Event('change', { bubbles: true }));
    target = null; bg.classList.add('gw-hidden');
  }
  function pick(e) {
    const b = wheel.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1;
    H = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1; S = Math.min(1, Math.sqrt(x * x + y * y));
    if (V < 0.05) { V = 1; vIn.value = 100; }
    show(true);
  }
  wheel.addEventListener('pointerdown', e => { wheel.setPointerCapture(e.pointerId); pick(e); });
  wheel.addEventListener('pointermove', e => { if (wheel.hasPointerCapture(e.pointerId)) pick(e); });
  vIn.addEventListener('input', () => { V = vIn.value / 100; show(true); });
  hexIn.addEventListener('input', () => { const rgb = parse(hexIn.value.trim()); if (rgb) { [H, S, V] = rgb2hsv(...rgb); vIn.value = Math.round(V * 100); show(true); } });
  bg.querySelector('.gw-ok').onclick = close; bg.querySelector('.gw-x').onclick = close;
  bg.addEventListener('pointerdown', e => { if (e.target === bg) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && target) close(); });

  // take over every colour input on the page (also ones added later, e.g. playlist steps)
  document.addEventListener('click', e => {
    const inp = e.target.closest && e.target.closest('input[type=color]');
    if (!inp) return;
    e.preventDefault(); open(inp);
  }, true);
  window.GroundWheel = { open };
})();
