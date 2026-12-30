/* The Train map: real streets drawn in perspective at the foot of the ridge, with runs as glowing lines. */
const RunMap = (() => {
  'use strict';
  let cv, x, W, H, cam = null, from = null, to = null, t0 = 0, raf = 0, M = null, runs = [], sel = null;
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
  function line(pr, pts) { x.beginPath(); let on = false; for (const p of pts) { const q = pr(p); if (!q || q[1] > H * 2 || q[0] < -W || q[0] > 2 * W) { on = false; continue; } on ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); on = true; } }
  function draw() {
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
    for (const p of M.places || []) { const q = pr(toXY([p.lat, p.lon])); if (!q || q[1] > H - 4 || q[1] < 44) continue; const y = q[1] - 34; x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(q[0], y + 6); x.lineTo(q[0], q[1]); x.stroke(); x.shadowColor = '#000'; x.shadowBlur = 6; x.fillStyle = '#fff'; x.fillText(p.n, q[0], y); x.shadowBlur = 0; }
  }
  function step(t) {
    const k = Math.min(1, (t - t0) / 800), e = 1 - Math.pow(1 - k, 3); cam = {};
    for (const n in to) cam[n] = from[n] + (to[n] - from[n]) * e; draw(); raf = k < 1 ? requestAnimationFrame(step) : 0;
  }
  function size() { const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; if (!W) return false; cv.width = W * d; cv.height = H * d; x.setTransform(d, 0, 0, d, 0, 0); return true; }
  return {
    mount(canvas, map, list, picked) {
      cv = canvas; x = cv.getContext('2d'); if (!map || !size()) return; M = prep(map);
      runs = list.filter(r => r.rt && r.rt.length > 1).map(r => ({ id: r.id, xy: unpack(r.rt).map(toXY) })).filter(r => r.id === picked || Math.hypot(r.xy[0][0], r.xy[0][1]) < 40000);
      const r = runs.find(q => q.id === picked), next = r ? close(r) : area(), moved = picked !== sel; sel = r ? picked : null;
      cancelAnimationFrame(raf);
      if (cam && moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) { from = cam; to = next; t0 = performance.now(); raf = requestAnimationFrame(step); } else { cam = next; draw(); }
    },
    resize() { if (cv && cv.isConnected && M && size()) draw(); }
  };
})();
