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

  function lines(v, lo, hi) { let d = '', f = '', run = []; const y = (x) => (H - 4 - (x - lo) / (hi - lo) * (H - 10)).toFixed(1), end = () => { if (run.length) { const p = run.map(([i, x]) => i + ' ' + y(x)); if (run.length === 1) p.push((run[0][0] + .6) + ' ' + y(run[0][1])); d += 'M' + p.join('L'); f += `M${run[0][0]} ${H}L${p.join('L')}L${run.at(-1)[0]} ${H}Z`; } run = []; };
    let miss = 0; v.forEach((x, i) => { if (x == null) { if (++miss > 3) end(); } else { miss = 0; run.push([i + .5, x]); } }); end(); return [d, f]; }
  function graphs(D, r) {
    const L = KIND.filter(k => D.g && D.g[k[0]]); if (!L.length) return ''; const n = D.n, sec = D.el / n; live = { n, sec, L: [] };
    const gaps = (D.p || []).filter(p => p[1] - p[0] > sec).map(p => `<rect x="${(p[0] / sec).toFixed(1)}" width="${((p[1] - p[0]) / sec).toFixed(1)}" y="0" height="${H}"/>`).join('');
    const body = L.map(([k, name, unit, fmt, c]) => {
      const v = nums(D.g[k]), s = v.filter(x => x != null).sort((a, b) => a - b); let lo = s[0], hi = s.at(-1);
      const T = D.t || {}, mean = k === 'v' ? (r.sec && r.mi ? fmt(r.mi * 1609.344 / r.sec) : fmt(avg(v))) : k === 'hr' && r.hr ? r.hr[0] : k === 'el' ? null : fmt(({ pw: T.pw, sl: T.sl, gc: T.gc, vo: T.vo, ca: T.ca })[k] || avg(v)), rest = k === 'el' ? `${fmt(lo)} to ${fmt(hi)} ${unit}` : `${mean} ${unit} average`;
      if (k === 'v') lo = Math.max(lo, s[Math.floor(s.length * .03)] * .92); const least = { v: .5, hr: 20, el: 30, pw: 40, ca: 16, sl: .15, gc: 24, vo: 1.5 }[k]; if (hi - lo < least) { const m = (hi + lo) / 2; lo = m - least / 2; hi = m + least / 2; }
      const [d, f] = lines(v.map(x => x == null ? null : Math.max(lo, x)), lo, hi); live.L.push({ v, fmt, unit, rest });
      return `<div class="gr" style="--c:${c}"><p><b>${name}</b><span class="num">${rest}</span></p><div class="gbox"><svg viewBox="0 0 ${n} ${H}" preserveAspectRatio="none" aria-hidden="true"><g class="gap">${gaps}</g><path class="fill" d="${f}"/><path class="line" d="${d}"/></svg><small class="num">${fmt(hi)}</small><small class="num">${fmt(lo)}</small></div></div>`;
    }).join('');
    const step = [60, 120, 300, 600, 900, 1200, 1800, 3600].find(x => D.el / x <= 5) || 7200, ticks = []; for (let t = 0; t < D.el - step * .35; t += step) ticks.push(`<span style="left:${t / D.el * 100}%">${clock(t)}</span>`);
    return `<div><h3>Graphs</h3><p class="dim sm num" id="gtime">Slide across any graph to read that moment.${gaps ? ' Shaded parts are pauses.' : ''}</p><div class="graphs" data-hint="Slide across any graph to read that moment.${gaps ? ' Shaded parts are pauses.' : ''}">${body}<div class="gaxis num">${ticks.join('')}</div><i class="gcur" hidden></i></div></div>`;
  }
  /* one finger or the mouse reads every graph at the same second */
  function bind(root) {
    const box = root.querySelector('.graphs'), me = live; if (!box || !me) return; const cur = box.querySelector('.gcur'), out = [...box.querySelectorAll('.gr p span')], time = root.querySelector('#gtime');
    const at = (e) => { const b = box.querySelector('.gbox').getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), i = Math.min(me.n - 1, Math.floor(f * me.n)); cur.hidden = false; cur.style.left = f * 100 + '%'; time.textContent = 'At ' + clock(f * me.n * me.sec); me.L.forEach((g, j) => { let x = null; for (let k = 0; k < 3 && x == null; k++) x = g.v[i - k] ?? g.v[i + k] ?? null; out[j].textContent = x == null ? 'No reading' : g.fmt(x) + ' ' + g.unit; }); };
    const off = () => { cur.hidden = true; time.textContent = box.dataset.hint; me.L.forEach((g, j) => { out[j].textContent = g.rest; }); };
    box.addEventListener('pointerdown', at); box.addEventListener('pointermove', at); box.addEventListener('pointerleave', off); box.addEventListener('pointercancel', off);
  }
  function route(D, r, unpack) {
    const e = D.rv; if (!e || !r.rt) return ''; const P = unpack(r.rt), v = nums(e); if (P.length < 3 || v.length !== P.length) return ''; const k = Math.cos(P[0][0] * Math.PI / 180), X = P.map(p => p[1] * k), Y = P.map(p => -p[0]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), W = 400, h = 230, z = Math.min((W - 28) / (x1 - x0 || 1e-9), (h - 28) / (y1 - y0 || 1e-9)), ox = (W - (x1 - x0) * z) / 2, oy = (h - (y1 - y0) * z) / 2, q = P.map((_, i) => [(ox + (X[i] - x0) * z).toFixed(1), (oy + (Y[i] - y0) * z).toFixed(1)]);
    const s = v.filter(x => x != null).sort((a, b) => a - b), lo = s[Math.floor(s.length * .1)], hi = s[Math.floor(s.length * .9)], col = (x) => { const f = x == null ? .5 : Math.min(1, Math.max(0, (x - lo) / (hi - lo || 1))); return `hsl(${Math.round(8 + f * 137)} 85% 66%)`; };
    let g = ''; for (let i = 1; i < q.length; i++) if (!(r.bk && r.bk.includes(i))) g += `<path d="M${q[i - 1].join(' ')}L${q[i].join(' ')}" stroke="${col(v[i])}"/>`;
    return `<div><h3>Route by pace</h3><svg class="rpace" viewBox="0 0 ${W} ${h}" role="img" aria-label="Route colored by pace">${g}<circle cx="${q[0][0]}" cy="${q[0][1]}" r="5"/></svg><p class="key dim sm num"><span>${pace(lo)}</span><i></i><span>${pace(hi)} /mi</span></p></div>`;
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
  return { load, of, ready, graphs, bind, route, zones, splits, more };
})();
