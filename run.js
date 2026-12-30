/* The full page for one run: graphs, heart rate zones, splits and form numbers.
   Past runs read ascent/detail.json in the private repo, loaded the first time a run is opened. Runs from the shortcut carry their own in run.d. */
const RunDetail = (() => {
  'use strict';
  let all = null, loading = null; const FILE = 'ascent/detail.json', SAVED = 'asc.detail';
  try { all = JSON.parse(localStorage.getItem(SAVED)); } catch (e) { }
  function load() {
    return loading || (loading = PrivateData.read(FILE).then(r => { if (r.data) { all = r.data; try { localStorage.setItem(SAVED, JSON.stringify(all)); } catch (e) { } } return all; }).catch(() => { loading = null; return all; }));
  }
  const of = (r) => r.d || (all && all[r.id]) || null, ready = () => !!all;
  const nums = (e) => [...e[2]].map(c => c === ' ' ? null : e[0] + (c.charCodeAt(0) - 35) / 88 * (e[1] - e[0]));
  const clock = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
  const pace = (v) => clock(1609.344 / v), whole = (v) => String(Math.round(v)), avg = (a) => { a = a.filter(x => x != null); return a.reduce((s, x) => s + x, 0) / a.length; };
  const KIND = [['v', 'Pace', '/mi', pace, '#ffb27a'], ['hr', 'Heart rate', 'bpm', whole, '#ff8f9c'], ['el', 'Elevation', 'ft', whole, '#8fdcae'], ['pw', 'Power', 'watts', whole, '#c3b2ff'], ['ca', 'Cadence', 'steps/min', whole, '#8ecbff'], ['sl', 'Stride length', 'm', v => v.toFixed(2), '#f3d27a'], ['gc', 'Ground contact', 'ms', whole, '#f5a8d8'], ['vo', 'Vertical oscillation', 'cm', v => v.toFixed(1), '#8fe0dc']];
  const ZC = ['#7fb8ff', '#7fe0c0', '#f3d27a', '#ffae72', '#ff8590'], H = 72;
  let live = null;

  const LEAST = { v: .5, hr: 20, el: 30, pw: 40, ca: 16, sl: .15, gc: 24, vo: 1.5 }, saved = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  /* a route with the second each point was reached: lat, lon, time */
  function track(s) { const o = [], p = [0, 0, 0]; let i = 0, k = 0; while (i < s.length) { let c, v = 0, b = 0; do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << b; b += 5; } while (c >= 32); p[k] += v & 1 ? ~(v >> 1) : v >> 1; if (++k === 3) { k = 0; o.push([p[0] / 1e5, p[1] / 1e5, p[2]]); } } return o; }
  /* miles covered at the edge of every bin, from speed, scaled to the run's distance. Pauses add nothing. */
  function miles(D, r) {
    if (!D.g || !D.g.v || !r.mi) return null; const v = nums(D.g.v), sec = D.el / D.n, m = avg(v), off = (i) => (D.p || []).some(p => p[0] <= i * sec && p[1] >= (i + 1) * sec), c = [0]; v.forEach((x, i) => c.push(c[i] + (x == null ? (off(i) ? 0 : i && i < D.n - 1 ? m * .5 : 0) : x))); if (!c.at(-1)) return null;
    const raw = (f) => { const i = Math.min(D.n - 1, Math.floor(f)); return c[i] + (c[i + 1] - c[i]) * (f - i); }, pins = [[0, 0, 0]]; let t = 0; (r.splits || []).forEach((s, k) => { t += s; let w = t; for (const p of D.p || []) if (p[0] < w) w += p[1] - p[0]; const f = w / sec, a = pins.at(-1); if (k + 1 < r.mi && f < D.n && raw(f) > a[1]) pins.push([f, raw(f), k + 1]); }); pins.push([D.n, c.at(-1), r.mi]);
    let k = 0; return c.map((x, i) => { while (k < pins.length - 2 && i > pins[k + 1][0]) k++; const a = pins[k], b = pins[k + 1]; return a[2] + (b[1] > a[1] ? Math.min(1, Math.max(0, (x - a[1]) / (b[1] - a[1]))) : 0) * (b[2] - a[2]); });
  }
  function graphs(D, r, unpack) {
    const L = D ? KIND.filter(k => D.g && D.g[k[0]]) : [], P = D && D.tr ? track(D.tr) : r.rt ? unpack(r.rt).map((p, i) => [p[0], p[1], null, r.bk && r.bk.includes(i)]) : null; if (!L.length && !P) { live = null; return ''; }
    const G = L.map(([k, name, unit, fmt, c]) => {
      const v = nums(D.g[k]), s = v.filter(x => x != null).sort((a, b) => a - b); let lo = s[0], hi = s.at(-1); const q = [s[Math.floor(s.length * .08)], s[Math.floor(s.length * .92)]];
      const T = D.t || {}, mean = k === 'v' ? (r.sec && r.mi ? fmt(r.mi * 1609.344 / r.sec) : fmt(avg(v))) : k === 'hr' && r.hr ? r.hr[0] : k === 'el' ? null : fmt(({ pw: T.pw, sl: T.sl, gc: T.gc, vo: T.vo, ca: T.ca })[k] || avg(v)), rest = k === 'el' ? `${fmt(lo)} to ${fmt(hi)} ${unit}` : `${mean} ${unit} average`;
      if (k === 'v') lo = Math.max(lo, s[Math.floor(s.length * .03)] * .92); if (hi - lo < LEAST[k]) { const m = (hi + lo) / 2; lo = m - LEAST[k] / 2; hi = m + LEAST[k] / 2; }
      return { k, name, unit, fmt, c, v, lo, hi, q, rest };
    });
    const mi = D ? miles(D, r) : null, timed = P && P[0][2] != null && G.length; live = { D, n: D ? D.n : 0, sec: D ? D.el / D.n : 0, G, P, timed, mi, by: mi && saved('asc.by', 'mi') === 'mi' ? 'mi' : 't', paint: G.some(g => g.k === saved('asc.paint', 'v')) ? saved('asc.paint', 'v') : G.length ? G[0].k : '' };
    const map = P ? `<div class="rmap" role="img" aria-label="Map of this run"><div class="tiles"></div><svg></svg><div class="mread num" hidden></div>${timed ? '<div class="mkey num"></div>' : ''}<small class="mcred">© <a tabindex="-1" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></small></div>${timed && G.length > 1 ? `<div class="mpick" role="group" aria-label="What the map shows">${G.map(g => `<button type="button" data-paint="${g.k}" style="--c:${g.c}">${g.name}</button>`).join('')}</div>` : ''}` : '';
    if (!G.length) return `<div class="rwrap">${map}</div>`;
    return `<div class="rwrap">${map ? `<div class="rtop">${map}</div>` : ''}<div class="ghead"><h3>Graphs</h3>${mi ? '<div class="seg"><button type="button" data-by="mi">Distance</button><button type="button" data-by="t">Time</button></div>' : ''}</div><p class="dim sm num" id="gtime"></p><div class="graphs">${G.map(g => `<div class="gr" style="--c:${g.c}"><p><b>${g.name}</b><span class="num">${g.rest}</span></p><div class="gbox"><svg preserveAspectRatio="none" aria-hidden="true"></svg><small class="num">${g.fmt(g.hi)}</small><small class="num">${g.fmt(g.lo)}</small></div></div>`).join('')}<div class="gaxis num"></div><i class="gcur" hidden></i></div></div>`;
  }
  const tone = (k, f) => k === 'v' ? `hsl(${Math.round(4 + f * 141)} 88% 62%)` : `hsl(${Math.round(215 - f * 210)} 90% ${Math.round(64 - 4 * Math.abs(f - .5))}%)`;
  /* web map tiles behind the route, sized so the whole run fits */
  function mapView(root, me) {
    const box = root.querySelector('.rmap'); if (!box) return null; const svg = box.querySelector('svg'), W = box.clientWidth, h = box.clientHeight; if (!W) return null;
    const wx = (lo) => (lo + 180) / 360, wy = (la) => { const s = Math.sin(la * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }, Q = me.P.map(p => [wx(p[1]), wy(p[0])]), xs = Q.map(p => p[0]), ys = Q.map(p => p[1]), a = [Math.min(...xs), Math.min(...ys)], b = [Math.max(...xs), Math.max(...ys)];
    const size = Math.min((W - 56) / (b[0] - a[0] || 1e-9), (h - 92) / (b[1] - a[1] || 1e-9), 256 * 2 ** 16.5), z = Math.max(2, Math.min(18, Math.round(Math.log2(size / 256) + (devicePixelRatio > 1 ? .5 : 0)))), px = size / 2 ** z, ox = W / 2 - (a[0] + b[0]) / 2 * size, oy = (h - 6) / 2 - (a[1] + b[1]) / 2 * size, at = Q.map(p => [p[0] * size + ox, p[1] * size + oy]);
    const top = 2 ** z; let t = ''; for (let i = Math.floor(-ox / px); i * px + ox < W; i++) for (let j = Math.max(0, Math.floor(-oy / px)); j < top && j * px + oy < h; j++) { const l = Math.round(i * px + ox), u = Math.round(j * px + oy); t += `<img alt="" draggable="false" referrerpolicy="origin" src="https://tile.openstreetmap.org/${z}/${((i % top) + top) % top}/${j}.png" style="left:${l}px;top:${u}px;width:${Math.round((i + 1) * px + ox) - l}px;height:${Math.round((j + 1) * px + oy) - u}px">`; }
    const tiles = box.querySelector('.tiles'); tiles.innerHTML = t; tiles.querySelectorAll('img').forEach(m => { m.onerror = () => m.remove(); }); svg.setAttribute('viewBox', `0 0 ${W} ${h}`);
    const M = me.P, gap = (i) => M[i][3] || (me.D && (me.D.p || []).some(p => M[i - 1][2] <= p[0] + 3 && M[i][2] >= p[1] - 3) && Math.hypot((M[i][0] - M[i - 1][0]) * 111000, (M[i][1] - M[i - 1][1]) * 111320 * Math.cos(M[0][0] * Math.PI / 180)) > 25);
    const spot = (s) => { let i = 1; while (i < M.length - 1 && M[i][2] < s) i++; const f = Math.min(1, Math.max(0, (s - M[i - 1][2]) / ((M[i][2] - M[i - 1][2]) || 1))); return [at[i - 1][0] + (at[i][0] - at[i - 1][0]) * f, at[i - 1][1] + (at[i][1] - at[i - 1][1]) * f]; };
    const xy = (p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1); let base = ''; for (let i = 1; i < at.length; i++) base += gap(i) || i === 1 ? (i === 1 ? 'M' + xy(at[0]) + (gap(1) ? 'M' : 'L') + xy(at[1]) : 'M' + xy(at[i])) : 'L' + xy(at[i]);
    function paint() {
      const g = me.G.find(q => q.k === me.paint); let lines = `<path d="${base}" class="on" stroke="#ffb27a"/>`;
      if (me.timed && g) { lines = ''; const by = {}; for (let i = 1; i < M.length; i++) { if (gap(i)) continue; const s0 = M[i - 1][2], s1 = M[i][2]; let s = s0; do { const n = Math.min(me.n - 1, Math.max(0, Math.floor(s / me.sec + 1e-6))), e = Math.min(s1, (n + 1) * me.sec > s ? (n + 1) * me.sec : s1); let x = null; for (let k = 0; k < 4 && x == null; k++) x = g.v[n - k] ?? g.v[n + k] ?? null; const f = (v) => s1 > s0 ? (v - s0) / (s1 - s0) : 1, pt = (v) => xy([at[i - 1][0] + (at[i][0] - at[i - 1][0]) * f(v), at[i - 1][1] + (at[i][1] - at[i - 1][1]) * f(v)]), c = x == null ? '#9aa0b5' : tone(g.k, Math.round(Math.min(1, Math.max(0, (x - g.q[0]) / ((g.q[1] - g.q[0]) || 1))) * 16) / 16); if (e > s || s1 === s0) by[c] = (by[c] || '') + 'M' + (s1 > s0 ? pt(s) : xy(at[i - 1])) + 'L' + (s1 > s0 ? pt(e) : xy(at[i])); if (e <= s) break; s = e; } while (s < s1); }
        lines = Object.keys(by).map(c => `<path d="${by[c]}" class="on" stroke="${c}"/>`).join(''); box.querySelector('.mkey').innerHTML = `<span>${g.fmt(g.q[0])}</span><i style="background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(f => tone(g.k, f)).join(',')})"></i><span>${g.fmt(g.q[1])} ${g.unit}</span>`; }
      const s = at[0], e = at.at(-1); svg.innerHTML = `<path d="${base}" class="under"/>${lines}<circle class="fin" cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="5"/><circle class="go" cx="${s[0].toFixed(1)}" cy="${s[1].toFixed(1)}" r="5"/><circle class="me" r="8" visibility="hidden"/>`;
    }
    paint(); const read = box.querySelector('.mread');
    return { box, paint, show(s, text) { const c = svg.querySelector('.me'); if (s == null) { c.setAttribute('visibility', 'hidden'); read.hidden = true; return; } const p = spot(s); c.setAttribute('visibility', 'visible'); c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]); read.hidden = false; read.textContent = text; },
      near(x, y) { let best = 1e9, sec = null; for (let i = 0; i < me.n; i++) { const p = spot((i + .5) * me.sec), d = Math.hypot(p[0] - x, p[1] - y); if (d < best) { best = d; sec = (i + .5) * me.sec; } } return best < 36 ? sec : null; } };
  }
  /* one finger or the mouse reads every graph and the map at the same moment */
  let watch = null;
  function bind(root) {
    const me = live; if (watch) { watch.disconnect(); watch = null; } if (!me || !root.querySelector('.rwrap')) return; let map = mapView(root, me); const box = root.querySelector('.graphs'), hint = root.querySelector('#gtime');
    const fresh = () => { map = mapView(root, me); }, mb = root.querySelector('.rmap'); if (mb) { let w = mb.clientWidth; watch = new ResizeObserver(() => { if (mb.clientWidth && mb.clientWidth !== w) { w = mb.clientWidth; fresh(); } }); watch.observe(mb); }
    if (!box) return; const cur = box.querySelector('.gcur'), out = [...box.querySelectorAll('.gr p span')], total = me.D.el, far = me.mi ? me.mi.at(-1) : 0;
    const mileAt = (s) => { const f = Math.min(me.n, s / me.sec), i = Math.min(me.n - 1, Math.floor(f)); return me.mi[i] + (me.mi[i + 1] - me.mi[i]) * (f - i); }, timeAt = (m) => { let i = 0; while (i < me.n - 1 && me.mi[i + 1] <= m) i++; const d = me.mi[i + 1] - me.mi[i]; return (i + (d > 0 ? Math.max(0, Math.min(1, (m - me.mi[i]) / d)) : .5)) * me.sec; };
    function draw() {
      const D = me.by === 'mi', X = (i) => D ? me.mi[i] / far * 1000 : i / me.n * 1000, stops = (me.D.p || []).filter(p => p[1] - p[0] > (D ? 4 : me.sec)), y = (g, x) => H - 4 - (Math.max(g.lo, x) - g.lo) / (g.hi - g.lo) * (H - 10);
      const shade = stops.map(p => D ? `<path d="M${(mileAt((p[0] + p[1]) / 2) / far * 1000).toFixed(1)} 0V${H}"/>` : `<rect x="${(p[0] / total * 1000).toFixed(1)}" width="${((p[1] - p[0]) / total * 1000).toFixed(1)}" y="0" height="${H}"/>`).join('');
      box.querySelectorAll('.gbox svg').forEach((s, k) => { const g = me.G[k]; let d = '', f = '', run = [], miss = 0; const end = () => { if (run.length) { if (run.length === 1) run.push([run[0][0] + 3, run[0][1]]); const p = run.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)); d += 'M' + p.join('L'); f += `M${run[0][0].toFixed(1)} ${H}L${p.join('L')}L${run.at(-1)[0].toFixed(1)} ${H}Z`; } run = []; };
        g.v.forEach((x, i) => { if (x == null) { if (++miss > 3 && !D) end(); } else { if (miss > 3 && D && X(i) - (run.length ? run.at(-1)[0] : 0) > 60) end(); miss = 0; run.push([(X(i) + X(i + 1)) / 2, y(g, x)]); } }); end(); s.setAttribute('viewBox', `0 0 1000 ${H}`); s.innerHTML = `<g class="gap">${shade}</g><path class="fill" d="${f}"/><path class="line" d="${d}"/>`; });
      const max = D ? far : total, step = (D ? [.1, .25, .5, 1, 2, 3, 5] : [60, 120, 300, 600, 900, 1200, 1800, 3600]).find(x => max / x <= 6) || max; let t = ''; for (let v = 0; v < max - step * .3; v += step) t += `<span style="left:${v / max * 100}%">${D ? +v.toFixed(2) + (v ? '' : ' mi') : clock(v)}</span>`; box.querySelector('.gaxis').innerHTML = t;
      hint.textContent = `Slide across any graph to read that moment${me.timed ? ' and see it on the map' : ''}.${stops.length ? D ? ' Dashed lines are pauses.' : ' Shaded parts are pauses.' : ''}`; root.querySelectorAll('[data-by]').forEach(b => b.setAttribute('aria-pressed', b.dataset.by === me.by)); root.querySelectorAll('[data-paint]').forEach(b => b.setAttribute('aria-pressed', b.dataset.paint === me.paint));
    }
    const val = (g, i) => { let x = null; for (let k = 0; k < 3 && x == null; k++) x = g.v[i - k] ?? g.v[i + k] ?? null; return x == null ? 'No reading' : g.fmt(x) + ' ' + g.unit; };
    let on = null; const show = (s) => { on = s; const i = Math.min(me.n - 1, Math.floor(s / me.sec)), where = (me.mi ? mileAt(s).toFixed(2) + ' mi · ' : '') + clock(s); cur.hidden = false; cur.style.left = (me.by === 'mi' ? mileAt(s) / far : s / total) * 100 + '%'; me.G.forEach((g, j) => { out[j].textContent = val(g, i); }); if (map && me.timed) { const g = me.G.find(q => q.k === me.paint); map.show(s, where + ' · ' + val(g, i)); } else hint.textContent = where; };
    const off = () => { on = null; cur.hidden = true; me.G.forEach((g, j) => { out[j].textContent = g.rest; }); if (map && me.timed) map.show(null); draw(); };
    const slide = (e) => { const b = box.querySelector('.gbox').getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)); show(me.by === 'mi' ? timeAt(f * far) : f * total); }, leave = (e) => { if (e.pointerType === 'mouse') off(); };
    box.addEventListener('pointerdown', slide); box.addEventListener('pointermove', slide); box.addEventListener('pointerleave', leave);
    if (map && me.timed) { const pick = (e) => { if (e.target.closest('a')) return; const b = mb.getBoundingClientRect(), s = map.near(e.clientX - b.left, e.clientY - b.top); if (s != null) show(s); else if (e.pointerType === 'mouse' && on != null) off(); }; mb.addEventListener('pointerdown', pick); mb.addEventListener('pointermove', pick); mb.addEventListener('pointerleave', leave); }
    root.querySelector('.rwrap').addEventListener('click', (e) => { const p = e.target.closest('[data-paint]'), b = e.target.closest('[data-by]'); if (p) { me.paint = p.dataset.paint; save('asc.paint', me.paint); if (map) map.paint(); const s = on; draw(); if (s != null) show(s); } if (b) { me.by = b.dataset.by; save('asc.by', me.by); draw(); if (on != null) show(on); } });
    draw();
  }
  function zones(D) {
    let z = D.z; if (!z && D.g && D.g.hr && all) { const last = Object.keys(all).reverse().map(k => all[k]).find(o => o.z && o.g && o.g.hr); if (last) { z = last.z.map(q => [q[0], q[1], 0]); nums(D.g.hr).forEach(x => { if (x == null) return; const q = z.find((q, i) => x < q[1] || i === z.length - 1); q[2] += D.el / D.n; }); } }
    if (!z || !z.some(q => q[2])) return ''; const top = Math.max(...z.map(q => q[2]));
    return `<div><h3>Heart rate zones</h3><table class="zones">${z.map((q, i) => `<tr><td>Zone ${i + 1}<small>${!q[0] ? 'under ' + q[1] : !q[1] ? q[0] + ' and up' : q[0] + ' to ' + (q[1] - 1)}</small></td><td><i style="width:${Math.max(1.5, q[2] / top * 100)}%;background:${ZC[i] || ZC[4]}"></i></td><td class="num">${clock(q[2])}</td></tr>`).join('')}</table></div>`;
  }
  function splits(D, r) {
    const S = r.splits || []; if (!S.length) return ''; const x = (D && D.sp) || [], has = [0, 1, 2].map(j => x.some(q => q && q[j])), lo = Math.min(...S), hi = Math.max(...S), cells = (i) => has.map((h, j) => h ? `<td class="num">${(x[i] && x[i][j]) || ''}</td>` : '').join(''), extra = has.some(Boolean);
    const line = (a, s, i, w) => `<tr><td>${a}</td><td class="num pc"><i style="width:${w}%"></i>${clock(s)}</td>${cells(i)}</tr>`;
    return `<div><h3>Mile splits</h3><table class="miles${extra ? ' wide' : ''}">${extra ? `<tr><th>Mile</th><th>Time</th>${['Heart', 'Watts', 'Steps/min'].map((t, j) => has[j] ? `<th>${t}</th>` : '').join('')}</tr>` : ''}${S.map((s, i) => line(i + 1, s, i, hi > lo ? 45 + 55 * (hi - s) / (hi - lo) : 80)).join('')}${r.rem ? line((r.rem[0] / 1609.344).toFixed(2), r.rem[1], S.length, 0) : ''}</table></div>`;
  }
  function more(D, r) {
    const t = D.t || {}, p = (D.p || []).reduce((s, q) => s + q[1] - q[0], 0), c = D.rc, f = (n) => n.toLocaleString('en-US'), L = [
      ['Total time, with pauses', D.el && r.sec && D.el - r.sec > 3 ? clock(D.el) : ''], ['Paused', p && D.el - (r.sec || 0) > 3 ? clock(D.el - r.sec) : ''], ['Average power', t.pw && t.pw + ' watts'], ['Highest power', t.pwx && t.pwx + ' watts'], ['Average cadence', t.ca && t.ca + ' steps/min'], ['Steps', t.st && f(t.st)], ['Stride length', t.sl && t.sl.toFixed(2) + ' m'], ['Ground contact time', t.gc && t.gc + ' ms'], ['Vertical oscillation', t.vo && t.vo.toFixed(1) + ' cm'],
      ['Lowest heart rate', t.hrn && t.hrn + ' bpm'], ['Heart rate at the finish', c && c[0] + ' bpm'], ['1 minute after', c && c[1] && c[1] + ' bpm'], ['2 minutes after', c && c[2] && c[2] + ' bpm'], ['Effort', t.ef && t.ef + ' of 10'], ['Humidity', t.hu != null && t.hu + '%'], ['Active energy', t.kc && f(t.kc) + ' cal'], ['Indoor run', t.ind && 'Yes']].filter(x => x[1]);
    return L.length ? `<div><h3>More from your watch</h3><table class="more">${L.map(x => `<tr><td>${x[0]}</td><td class="num">${x[1]}</td></tr>`).join('')}</table></div>` : '';
  }
  return { load, of, ready, graphs, bind, zones, splits, more };
})();
