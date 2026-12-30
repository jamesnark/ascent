/* The Train map: real streets drawn in perspective at the foot of the ridge, with runs as glowing lines. */
const RunMap = (() => {
  'use strict';
  let cv, x, W, H, cam = null, from = null, to = null, t0 = 0, raf = 0, M = null, runs = [], every = [], sel = null;
  const STYLE = { 1: [.5, 2.4], 2: [.45, 2], 3: [.38, 1.6], 4: [.2, 1], 5: [.13, .8] };
  const toXY = (p) => [(p[1] - M.c[1]) * 111320 * Math.cos(M.c[0] * Math.PI / 180), (p[0] - M.c[0]) * 111000];
  // routes from the Health import are packed as short text (encoded polyline)
  const unpack = (s) => { if (typeof s !== 'string') return s; const o = []; let i = 0, a = 0, b = 0; const n = () => { let c, v = 0, k = 0; do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << k; k += 5; } while (c >= 32); return v & 1 ? ~(v >> 1) : v >> 1; }; while (i < s.length) { a += n(); b += n(); o.push([a / 1e5, b / 1e5]); } return o; };
  function prep(m) {
    if (m._p) return m; m._p = m.ways.map(w => { const o = []; let a = 0, b = 0; for (let i = 0; i < w.p.length; i += 2) { a += w.p[i]; b += w.p[i + 1]; o.push([a, b]); } return { k: w.k, p: o }; }); return m;
  }
  const area = () => { // far view: first place near, second place up the hill
    const p = (M.places || []).map(q => toXY([q.lat, q.lon])), a = p[0] || [0, 0], b = p[1] || [0, 6000];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { x: a[0], y: a[1], th: Math.atan2(b[0] - a[0], b[1] - a[1]), back: len * .58, h: len * .2, tilt: 0 };
  };
  const close = (r) => {
    const p = r.xy, xs = p.map(q => q[0]), ys = p.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const e = Math.max(500, Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * 1.3);
    return { x: cx, y: cy, th: 0, back: e * 2, h: e * .8, tilt: 1 };
  };
  function proj(c) {
    const cs = Math.cos(c.th), sn = Math.sin(c.th), f = Math.min(W * .85, H * 1.7), fy = H * 1.7, hz = H * (.13 - .3 * c.tilt), cx = W * .5;
    return (p) => { const a = p[0] - c.x, b = p[1] - c.y, X = a * cs - b * sn, d = a * sn + b * cs + c.back; if (d < c.back * .12) return null; return [cx + f * X / d, hz + fy * c.h / d]; };
  }
  function line(pr, pts) { x.beginPath(); let on = false; for (const p of pts) { const q = pr(p); if (!q || q[1] > H * 2 || q[0] < -W || q[0] > 2 * W) { on = false; continue; } on && !p.j ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); on = true; } }
  /* ---- overhead view: north up, drag to move, pinch or + to zoom, tap a road you run ---- */
  let flat = false, fc = null, fkey = null, onTap = null, hot = { route: null, ids: null };
  const F2 = (p) => [W / 2 + (p[0] - fc.x) * fc.z, H / 2 - (p[1] - fc.y) * fc.z], INV = (q) => [fc.x + (q[0] - W / 2) / fc.z, fc.y - (q[1] - H / 2) / fc.z];
  const whole = (rt) => rt._l || (rt._l = rt.l.map(s => unpack(s).map(toXY)));
  // a long trail only shows the stretch the runs have covered
  const steps = (l, n, f) => { for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(d / n)); if (!b.j) for (let j = i > 1 ? 1 : 0; j <= k; j++) f([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k], d / k); } };
  function lines(rt) {
    const L = whole(rt); if (rt._r === every) return rt._t; rt._r = every; rt._t = L; let len = 0; L.forEach(l => steps(l, 1e9, (p, d) => { len += d / 2; })); if (len < 5000 || !every.length) return L;
    const cell = (p, a, b) => (Math.round(p[0] / 15) + a) + ',' + (Math.round(p[1] / 15) + b), trail = new Set(), done = new Set(), mark = (S, p) => { for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (a * a + b * b <= 9) S.add(cell(p, a, b)); };
    L.forEach(l => steps(l, 12, p => mark(trail, p)));
    for (const r of every) { const on = []; let n = 0; steps(r.xy, 12, (p, d) => { if (trail.has(cell(p, 0, 0))) { on.push(p); n += d; } }); if (n >= (rt.min || 300)) on.forEach(p => mark(done, p)); }
    const out = []; L.forEach(l => { let cur = null; steps(l, 12, p => { if (done.has(cell(p, 0, 0))) { if (!cur) out.push(cur = []); cur.push(p); } else cur = null; }); });
    const T = out.filter(l => l.length > 1); if (T.length) rt._t = T; return rt._t;
  }
  const clampZ = (z) => Math.max(.012, Math.min(1.6, z));
  function boxed(pts, pad) { const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); return { x: (a + b) / 2, y: (c + d) / 2, z: clampZ(Math.min((W - pad) / Math.max(200, b - a), (H - pad) / Math.max(200, d - c))) }; }
  function focus(key) {
    const [k, v] = (key || '').split(':');
    if (k === 'place') { const p = M.places.find(q => q.n === v); if (p) { const c = toXY([p.lat, p.lon]); return { x: c[0], y: c[1], z: clampZ(Math.min(W, H * 1.4) / 3400) }; } }
    if (k === 'route') { const rt = (M.routes || []).find(q => q.id === v); if (rt) return boxed(lines(rt).flat(), 90); }
    if (k === 'run') { const r = runs.find(q => q.id === v); if (r) return boxed(r.xy, 80); }
    return boxed(M.places.filter(p => !p.far).map(p => toXY([p.lat, p.lon])).concat([[-3500, -900], [2600, 5200]]), 60);
  }
  function drawFlat() {
    x.fillStyle = '#0c1024'; x.fillRect(0, 0, W, H); x.lineCap = x.lineJoin = 'round';
    const a = INV([-40, -40]), b = INV([W + 40, H + 40]), path = (pts) => { x.beginPath(); pts.forEach((p, i) => { const q = F2(p); i && !p.j ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); };
    const seen = (w) => { if (!w.b) { const xs = w.p.map(p => p[0]), ys = w.p.map(p => p[1]); w.b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; } return w.b[2] > a[0] && w.b[0] < b[0] && w.b[3] > b[1] && w.b[1] < a[1]; };
    const zf = Math.max(.75, Math.min(3.2, fc.z / .16));
    for (const w of M._p) {
      if (!seen(w)) continue; if (w.k === 5 && fc.z < .05) continue; path(w.p);
      if (w.k === 'w') { x.fillStyle = 'rgba(60,110,190,.42)'; x.fill(); } else if (w.k === 'r') { x.strokeStyle = 'rgba(90,150,230,.45)'; x.lineWidth = 1.5; x.stroke(); }
      else if (w.k === 'c') { x.fillStyle = 'rgba(255,178,122,.13)'; x.fill(); x.strokeStyle = 'rgba(255,190,130,.6)'; x.lineWidth = 1.2; x.stroke(); }
      else { const s = STYLE[w.k] || STYLE[4]; x.strokeStyle = 'rgba(168,182,228,' + (s[0] * .85) + ')'; x.lineWidth = s[1] * zf; x.stroke(); }
    }
    const ids = hot.ids && new Set(hot.ids), dim = sel || ids;
    for (const r of runs) { if (r.id === sel || !seen(r.w || (r.w = { p: r.xy }))) continue; const on = ids && ids.has(r.id); path(r.xy); x.strokeStyle = 'rgba(255,160,90,' + (on ? .5 : dim ? .09 : .26) + ')'; x.lineWidth = on ? 2.4 : 1.8; x.stroke(); }
    const rt = hot.route && (M.routes || []).find(q => q.id === hot.route);
    if (rt) for (const l of lines(rt)) { path(l); x.strokeStyle = 'rgba(255,240,220,.95)'; x.lineWidth = 3.4; x.shadowColor = '#ff9a4d'; x.shadowBlur = 12; x.stroke(); x.shadowBlur = 0; }
    const r = sel && runs.find(q => q.id === sel);
    if (r) { path(r.xy); x.shadowColor = '#ff9a4d'; x.shadowBlur = 12; x.strokeStyle = '#ffb27a'; x.lineWidth = 5; x.stroke(); x.shadowBlur = 0; path(r.xy); x.strokeStyle = '#fff0dc'; x.lineWidth = 2; x.stroke(); const s = F2(r.xy[0]); x.beginPath(); x.arc(s[0], s[1], 6, 0, 7); x.fillStyle = '#8fd9b0'; x.fill(); x.strokeStyle = '#0c1024'; x.lineWidth = 2; x.stroke(); }
    const used = [], fits = (q, w) => { if (used.some(u => Math.abs(u[0] - q[0]) < (u[2] + w) / 2 + 8 && Math.abs(u[1] - q[1]) < 24)) return false; used.push([q[0], q[1], w]); return true; };
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const tag = (t, q, size, col) => { x.font = '600 ' + size + 'px -apple-system, "Segoe UI", sans-serif'; const w = x.measureText(t).width; used.push([q[0], q[1], w]); x.lineWidth = 4; x.strokeStyle = 'rgba(12,16,36,.9)'; x.strokeText(t, q[0], q[1]); x.fillStyle = col; x.fillText(t, q[0], q[1]); };
    for (const p of M.places || []) tag(p.n, F2(toXY([p.lat, p.lon])), 16, '#fff');
    for (const t of M.routes || []) { const L = lines(t).slice().sort((p, q) => q.length - p.length)[0], q = F2(L[L.length >> 1]); if (fc.z > .04) tag(t.name, [q[0], q[1] - 13], 13.5, '#ffc79c'); }
    if (fc.z > .09) for (const n of M.names || []) { if (n[4] === 3 && fc.z < .26 || n[4] === 2 && fc.z < .13) continue; const q = F2([n[1], n[2]]); if (q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H) continue; x.font = '500 11px -apple-system, "Segoe UI", sans-serif'; if (!fits(q, x.measureText(n[0]).width)) continue; x.save(); x.translate(q[0], q[1]); x.rotate(-n[3]); x.lineWidth = 3; x.strokeStyle = 'rgba(12,16,36,.85)'; x.strokeText(n[0], 0, 0); x.fillStyle = 'rgba(214,222,250,.82)'; x.fillText(n[0], 0, 0); x.restore(); }
    x.textBaseline = 'alphabetic';
  }
  const gap = (q, l) => { let m = 1e9; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; if (!a || !b || b.j) continue; const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy)); } return m; };
  function hit(q) {
    if (!M || !onTap) return; const P = flat ? F2 : proj(cam), up = flat ? 0 : 34;
    for (const p of (M.places || []).filter(p => flat || !p.far)) { const c = P(toXY([p.lat, p.lon])); if (c && Math.abs(q[0] - c[0]) < 46 && Math.abs(q[1] - (c[1] - up)) < 20) return onTap({ place: p.n }); }
    let best = null; for (const rt of M.routes || []) for (const l of lines(rt)) { const g = gap(q, l.map(P)); if (g < 13 && (!best || g < best.g)) best = { g, id: rt.id }; }
    if (best) return onTap({ route: best.id });
    if (!flat) return onTap({ open: true });
    const ids = runs.filter(r => gap(q, r.xy.map(p => { const c = F2(p); if (p.j) c.j = true; return c; })) < 11).map(r => r.id); onTap(ids.length ? { ids } : null);
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); };
  function zoomAt(q, f) { const p = INV(q); fc.z = clampZ(fc.z * f); fc.x = p[0] - (q[0] - W / 2) / fc.z; fc.y = p[1] + (q[1] - H / 2) / fc.z; queue(); }
  function listen(c) {
    if (c._on) return; c._on = true; const pts = new Map(); let moved = 0, down = null, gz = 1; const at = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    c.addEventListener('pointerdown', (e) => { if (e.button) return; const q = at(e); pts.set(e.pointerId, q); if (pts.size === 1) { moved = 0; down = q; } else moved = 99; if (flat) { stop(); try { c.setPointerCapture(e.pointerId); } catch (x) {} } });
    c.addEventListener('pointermove', (e) => { const o = pts.get(e.pointerId); if (!o) return; const q = at(e); if (down) moved = Math.max(moved, Math.hypot(q[0] - down[0], q[1] - down[1])); if (flat && fc && moved > 5) { if (pts.size === 1) { fc.x -= (q[0] - o[0]) / fc.z; fc.y += (q[1] - o[1]) / fc.z; queue(); } else { const t = [...pts.entries()].find(z => z[0] !== e.pointerId)[1], m0 = [(o[0] + t[0]) / 2, (o[1] + t[1]) / 2], m1 = [(q[0] + t[0]) / 2, (q[1] + t[1]) / 2]; fc.x -= (m1[0] - m0[0]) / fc.z; fc.y += (m1[1] - m0[1]) / fc.z; zoomAt(m1, Math.hypot(q[0] - t[0], q[1] - t[1]) / Math.max(20, Math.hypot(o[0] - t[0], o[1] - t[1]))); } } pts.set(e.pointerId, q); });
    c.addEventListener('pointerup', (e) => { const had = pts.delete(e.pointerId); if (had && !pts.size && moved <= 6) hit(at(e)); }); c.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
    c.addEventListener('wheel', (e) => { if (!flat || !e.ctrlKey) return; e.preventDefault(); stop(); zoomAt(at(e), Math.exp(-e.deltaY * .012)); }, { passive: false });
    c.addEventListener('gesturestart', (e) => { if (!flat) return; e.preventDefault(); gz = 1; }); c.addEventListener('gesturechange', (e) => { if (!flat || pts.size) return; e.preventDefault(); stop(); zoomAt(at(e), e.scale / gz); gz = e.scale; });
  }
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  function draw() {
    if (flat && M && fc) { x.clearRect(0, 0, W, H); return drawFlat(); }
    x.clearRect(0, 0, W, H); if (!M) return;
    const pr = proj(cam); x.lineCap = x.lineJoin = 'round';
    for (const w of M._p) {
      line(pr, w.p);
      if (w.k === 'w') { x.fillStyle = 'rgba(60,110,190,.38)'; x.fill(); }
      else if (w.k === 'r') { x.strokeStyle = 'rgba(90,150,230,.42)'; x.lineWidth = 1.6; x.stroke(); }
      else if (w.k === 'c') { x.fillStyle = 'rgba(255,178,122,.2)'; x.fill(); x.strokeStyle = 'rgba(255,190,130,.85)'; x.lineWidth = 1.4; x.stroke(); }
      else { const s = STYLE[w.k] || STYLE[4]; x.strokeStyle = 'rgba(190,202,240,' + s[0] + ')'; x.lineWidth = s[1]; x.stroke(); }
    }
    const order = runs.slice().reverse(), many = order.length > 40;
    order.forEach((r, i) => {
      const lead = sel ? r.id === sel : i === order.length - 1, passes = lead ? [[12, .18, 16], [5, .6, 9], [2.2, 1, 0]] : many ? [[1.5, sel ? .1 : .28, 0]] : [[6, .12, 8], [1.8, sel ? .3 : .65, 0]];
      for (const [w, a, b] of passes) { line(pr, r.xy); x.shadowColor = '#ff9a4d'; x.shadowBlur = b; x.strokeStyle = lead && w < 3 ? '#fff0dc' : 'rgba(255,160,90,' + a + ')'; x.lineWidth = w; x.stroke(); }
      x.shadowBlur = 0;
    });
    x.font = '600 14px -apple-system, "Segoe UI", sans-serif'; x.textAlign = 'center';
    for (const p of (M.places || []).filter(p => !p.far)) { const q = pr(toXY([p.lat, p.lon])); if (!q || q[1] > H - 4 || q[1] < 44) continue; const y = q[1] - 34; x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(q[0], y + 6); x.lineTo(q[0], q[1]); x.stroke(); x.shadowColor = '#000'; x.shadowBlur = 6; x.fillStyle = '#fff'; x.fillText(p.n, q[0], y); x.shadowBlur = 0; }
  }
  function step(t) {
    const k = Math.min(1, Math.max(0, (t - t0) / (flat ? 500 : 800))), e = 1 - Math.pow(1 - k, 3), o = {};
    for (const n in to) o[n] = n === 'z' ? from.z * Math.pow(to.z / from.z, e) : from[n] + (to[n] - from[n]) * e; if (flat) fc = o; else cam = o; draw(); raf = k < 1 ? requestAnimationFrame(step) : 0;
  }
  function size() { const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; if (!W) return false; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); return true; }
  return {
    unpack, zoom: (f) => { if (flat && fc) { stop(); zoomAt([W / 2, H / 2], f); } },
    mount(canvas, map, list, picked, view) {
      cv = canvas; x = cv.getContext('2d'); if (!map || !size()) return; M = prep(map); const V = view || {}, was = flat; flat = !!V.flat; onTap = V.tap || null; hot = { route: V.route || null, ids: V.ids || null }; listen(cv);
      every = list.filter(r => r.rt && r.rt.length > 1).map(r => ({ id: r.id, xy: unpack(r.rt).map((p, i) => { const q = toXY(p); if (r.bk && r.bk.includes(i)) q.j = true; return q; }) })).filter(r => r.id === picked || Math.hypot(r.xy[0][0], r.xy[0][1]) < 40000);
      runs = V.show ? every.filter(r => V.show.has(r.id)) : every;
      if (flat) {
        sel = runs.some(q => q.id === picked) ? picked : null; stop(); const key = V.focus || '', nx = focus(key), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!fc || !was) { fc = nx; draw(); } else if (key !== fkey && key) { if (still) { fc = nx; draw(); } else { from = fc; to = nx; t0 = performance.now(); raf = requestAnimationFrame(step); } } else draw();
        fkey = key; return;
      }
      const r = runs.find(q => q.id === picked), next = r ? close(r) : area(), moved = picked !== sel; sel = r ? picked : null;
      cancelAnimationFrame(raf);
      if (cam && moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) { from = cam; to = next; t0 = performance.now(); raf = requestAnimationFrame(step); } else { cam = next; draw(); }
    },
    resize() { if (cv && cv.isConnected && M && size()) draw(); }
  };
})();
