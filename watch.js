/* Full runs from the iPhone app "Ascent Sync". It drops one raw file per watch workout in the private repo (ascent/inbox/x-*.json).
   convert() turns that into the run itself and its page: route, graphs, splits, reps, zones and form numbers. The maths lives here, not in the app, so fixes never need a reinstall.
   Raw file: { v, id, a, b (ms), dur (s), m (metres), tz, indoor, f, hu, up, ef, ev: [[type, s, length]], q: { key: [avg or sum, min, max] }, route: [[s, lat, lon, alt m, m/s]], s: { hr, pw, sl, gc, vo, st, sp, ds: [[from s, to s, value]] } } */
const Watch = (() => {
  'use strict';
  const MI = 1609.344, mean = (l) => l.length ? l.reduce((t, x) => t + x, 0) / l.length : null, med = (l) => l.slice().sort((x, y) => x - y)[l.length >> 1];
  const num = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  const line = (P, k) => { const p = P[0].map(() => 0); return P.map(q => q.map((x, i) => { const y = Math.round(x * k[i]), o = num(y - p[i]); p[i] = y; return o; }).join('')).join(''); };
  const pack = (v, d) => { const l = v.filter(x => x != null); if (l.length < 5) return null; let a = Math.min(...l), b = Math.max(...l); if (b - a < 1e-6) b = a + 1; return [+a.toFixed(d), +b.toFixed(d), v.map(x => x == null ? ' ' : String.fromCharCode(35 + Math.round((x - a) / (b - a) * 88))).join('').replace(/\\/g, '[')]; };
  const far = (p, q) => Math.hypot((p[0] - q[0]) * 111000, (p[1] - q[1]) * 111320 * Math.cos(p[0] * Math.PI / 180));
  /* keep only the points that matter. miss(a, b, p) is how far p is from the straight line between a and b, in metres */
  function thin(P, tol, miss) { const keep = new Uint8Array(P.length), st = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1; while (st.length) { const [a, b] = st.pop(); let w = 0, k = -1; for (let i = a + 1; i < b; i++) { const e = miss(P[a], P[b], P[i]); if (e > w) { w = e; k = i; } } if (w > tol) { keep[k] = 1; st.push([a, k], [k, b]); } } return P.filter((_, i) => keep[i]); }
  const off = (a, b, p) => { const c = Math.cos(a[0] * Math.PI / 180), dx = (b[1] - a[1]) * c, dy = b[0] - a[0], x = (p[1] - a[1]) * c, y = p[0] - a[0], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0; return Math.hypot(x - t * dx, y - t * dy) * 111000; };
  const late = (a, b, p) => { const f = (p[2] - a[2]) / ((b[2] - a[2]) || 1); return far([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], p); };
  const pauses = (ev) => ev.filter(e => e[0] === 1 || e[0] === 2).sort((x, y) => x[1] - y[1]);

  /* the run second by second, cut at every lap press and pause. Gives mile splits and the pieces the reps come from. */
  function pieces(w) {
    const n = Math.ceil((w.b - w.a) / 1000) + 1, v = new Float64Array(n), g = new Float64Array(n).fill(-1), ev = pauses(w.ev), mk = w.ev.filter(e => e[0] === 4).map(e => e[1]);
    for (const [a, b, m] of w.s.ds || []) { const len = Math.max(b - a, .5); if (len > 60) continue; for (let t = Math.max(0, Math.floor(a)); t < Math.min(n, Math.ceil(b)); t++) { const o = Math.min(b, t + 1) - Math.max(a, t); if (o > 0) v[t] += m * o / len; } }
    for (const q of w.route || []) { const t = Math.round(q[0]); if (t >= 0 && t < n) g[t] = q[4]; }
    const on = new Uint8Array(n).fill(1); { let st = 1, c = 0; for (const e of ev) { for (; c < Math.min(n, Math.round(e[1])); c++) on[c] = st; st = e[0] === 2 ? 1 : 0; } for (; c < n; c++) on[c] = st; }
    let act = 0, W = 0, seen = 0; for (let i = 0; i < n; i++) if (on[i]) { act++; W += v[i]; if (g[i] >= 0) seen++; }
    let sp, gps = false; if (Math.abs(W / w.m - 1) < .12) sp = v; else if (seen / act > .8) { sp = g.map(x => Math.max(0, x)); gps = true; } else return null;
    let tot = 0; for (let i = 0; i < n; i++) if (on[i]) tot += sp[i]; const fix = w.m / tot, k = gps || Math.abs(fix - 1) < .06 ? Math.min(1.06, Math.max(.94, fix)) : 1, cum = new Float64Array(n + 1); for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + (on[i] ? sp[i] * k : 0);
    const got = (a, b) => cum[Math.min(n, b)] - cum[Math.min(n, a)], splits = []; let rem = null;
    { let t = 0, last = 0, nx = MI; for (let i = 0; i < n; i++) { if (on[i]) t++; while (cum[i + 1] >= nx) { const tt = t - (cum[i + 1] - nx) / (cum[i + 1] - cum[i] || 1); splits.push(Math.round(tt - last)); last = tt; nx += MI; } } const left = cum[n] - (nx - MI); if (left > 30) rem = [Math.round(left), Math.round(t - last)]; }
    const cut = [0, ...mk, ...ev.map(e => e[1]), n].map(Math.round).sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 3), P = [];
    for (let i = 0; i < cut.length - 1; i++) { const a = cut[i], b = cut[i + 1]; P.push(on[(a + b) >> 1] ? { a, b, m: got(a, b), s: b - a } : { a, b, off: 1, m: 0, s: b - a }); }
    const easy = P.filter(p => !p.off && p.m > 150 && p.s > 40).map(p => p.m / p.s).filter(x => x > 2.4 && x < 4.1), ez = easy.length ? med(easy) : 3.4, thr = Math.max(4.02, Math.min(4.3, ez * 1.17)), Q = [];
    for (const p of P) { // fast stretches he didn't press a lap for
      if (p.off || p.s < 45 || p.m / p.s >= thr) { Q.push(p); continue; }
      const sm = (t) => { let z = 0, c = 0; for (let j = Math.max(p.a, t - 4); j <= Math.min(p.b - 1, t + 4); j++) { z += sp[j] * k; c++; } return z / c; }, add = (a, b, auto) => { if (b - a > 3) Q.push({ a, b, m: got(a, b), s: b - a, auto }); }; let st = -1, cur = p.a;
      for (let t = p.a; t <= p.b; t++) { const f = t < p.b && sm(t) > Math.max(thr + .25, ez * 1.25); if (f && st < 0) st = t; if (!f && st >= 0) { if (t - st >= 24 && got(st, t) >= 130) { add(cur, st); add(st, t, 1); cur = t; } st = -1; } } add(cur, p.b);
    }
    for (const p of Q) p.f = !p.off && p.s >= 10 && p.m >= 60 && p.m / p.s >= thr && p.m / p.s < 9;
    return { splits, rem, Q };
  }
  const DS = [100, 150, 200, 300, 400, 500, 600, 700, 800, 1000, 1200, 1500, 1600, 2000, 2400, 3000, 3200, 4800, 5000], snap = (m) => { const b = DS.slice().sort((a, c) => Math.abs(m - a) / a - Math.abs(m - c) / c)[0]; return Math.abs(m - b) / b <= .075 ? b : null; };
  /* names the workout, like "4 x 1000 m, then 4 strides", or returns null for a plain run */
  function name(all, mi) {
    const Q = all.filter(p => p.off || p.m > 25 || p.s > 8).map(p => Object.assign({}, p)); let R = Q.filter(p => p.f); const marked = R.filter(p => !p.auto); if (marked.length || R.length < 3) Q.forEach(p => { if (p.auto) p.f = false; }); R = Q.filter(p => p.f); const auto = R.length && !marked.length, strd = (p) => p.s <= 26 && p.m <= 135; let title = null, ch = [], best = [];
    for (const p of Q.filter(p => !p.off && p.m > 1450 && p.m < 1720)) { const last = ch.at(-1), z = last ? Q.slice(Q.indexOf(last) + 1, Q.indexOf(p)) : []; if (z.reduce((a, q) => a + q.s, 0) > 300 || z.some(q => q.f)) ch = []; if (ch.length && p.s / p.m < ch.at(-1).s / ch.at(-1).m) ch.push(p); else ch = [p]; if (ch.length > best.length) best = ch.slice(); }
    if (best.length >= 4 && (best[0].s / best[0].m) / (best.at(-1).s / best.at(-1).m) > 1.06) { best.forEach(p => { p.f = true; p.l = '1 mile'; p.prog = 1; }); R = Q.filter(p => p.f); }
    const core = R.filter(p => !strd(p));
    if (!auto) {
      const mins = core.map(p => { const m = Math.round(p.s / 60); return m >= 1 && p.s - m * 60 >= -1 && p.s - m * 60 <= 5 ? m : 0; }), sn = core.map(p => snap(p.m)), set = [...new Set(sn.filter(Boolean))], allT = core.length >= 3 && mins.every(Boolean) && !core.every((p, i) => sn[i] && Math.abs(p.m - sn[i]) / sn[i] < .031), long = core.some((p, i) => p.s > 480 && mins[i]), c = {}; sn.forEach(x => { if (x) c[x] = (c[x] || 0) + 1; });
      core.forEach((p, i) => {
        if (p.l) return; if (mi >= 13 && p.m > 20000) { p.l = 'Half marathon'; return; } if (allT || (p.s > 480 && mins[i])) { p.l = mins[i] + ' min'; return; } if (long && p.s > 270) { const m5 = Math.round(p.s / 300) * 5; if (Math.abs(p.s - m5 * 60) <= 15) { p.l = m5 + ' min'; return; } }
        let d = sn[i]; if (!d || Math.abs(p.m - d) / d > .05) { const s2 = set.slice().sort((a, b) => Math.abs(p.m - a) / a - Math.abs(p.m - b) / b)[0]; if (s2 && Math.abs(p.m - s2) / s2 <= .115 && (!d || c[s2] > c[d])) d = s2; }
        p.l = d ? (d === 1600 ? '1 mile' : d + ' m') : p.m > 1900 ? (p.m / MI).toFixed(1) + ' mi' : Math.round(p.m / 50) * 50 + ' m';
      });
    } else core.forEach(p => { p.l = 'pickup'; });
    R.forEach(p => { if (strd(p) && !p.l) p.l = 'stride'; }); const ns = R.filter(p => p.l === 'stride').length;
    let ok = core.length >= 2 || ns >= 2 || (core.length === 1 && (core[0].m >= 1200 || (core[0].m >= 350 && core[0].s / core[0].m < .236))); if (core.length === 2 && core.every(p => p.m < 450) && core.some(p => p.s / p.m > .243)) ok = false; if (mi >= 13 && mi < 13.5) { title = 'Half marathon'; ok = true; }
    if (!ok) return null;
    if (!title) {
      const seq = []; let pr = false; R.forEach(p => { if (p.prog) { if (!pr) { pr = true; seq.push(best.length + ' mile progression'); } } else seq.push(p.l); });
      const fold = (a) => { const g = []; for (let i = 0; i < a.length;) { let N = 1, L = 1; for (let l = 1; l <= 6; l++) { let n = 1; while (i + l * (n + 1) <= a.length && a.slice(i, i + l).join('|') === a.slice(i + l * n, i + l * (n + 1)).join('|')) n++; if (n > 1 && n * l > N * L) { N = n; L = l; } } if (N === 1) L = 1; g.push([N, a.slice(i, i + L)]); i += N * L; } return g; };
      const one = (n, l) => l === 'stride' ? (n > 1 ? n + ' strides' : '1 stride') : l === 'pickup' ? n + ' pickups' : n > 1 ? n + ' x ' + l : l, g = fold(seq).map(([n, a]) => a.length > 1 ? n + ' x (' + fold(a).map(([m, b]) => one(m, b[0])).join(' + ') + ')' : one(n, a[0])); title = g.join(g.length >= 5 ? ', ' : ', then ');
      if (!R.some(p => p.prog) && core.length > 1 && R.length === core.length && Q.slice(Q.indexOf(R[0]), Q.indexOf(R.at(-1)) + 1).every(p => p.f)) title += ' (no rest)'; if (core.length === 1 && !ns && /min$|mi$/.test(title)) title += ' tempo'; if (ns && !core.length) title = 'Easy run + ' + title;
    }
    const F = Q.map((p, i) => p.f ? i : -1).filter(i => i >= 0), s = [], sum = (a, b) => { let m = 0, t = 0, z = 0; for (let i = a; i < b; i++) { if (Q[i].off) z += Q[i].s; else { m += Q[i].m; t += Q[i].s; } } return [Math.round(m), t, z]; }; // rows: [kind, metres, seconds, label or standing seconds]
    if (F.length) { const u = sum(0, F[0]), c = sum(F.at(-1) + 1, Q.length); if (u[0] > 60) s.push([0, u[0], u[1]]); F.forEach((f, j) => { const p = Q[f]; s.push([1, Math.round(p.m), p.s, p.l]); if (j < F.length - 1) { const r = sum(f + 1, F[j + 1]); if (r[1] + r[2] > 0) s.push([2, r[0], r[1] + r[2], r[2]]); } }); if (c[0] > 60) s.push([3, c[0], c[1]]); }
    return Object.assign({ t: title, a: title }, s.length ? { s } : {});
  }

  function detail(w, run) {
    const end = (w.b - w.a) / 1000, ev = pauses(w.ev), on = (t) => { let o = true; for (const e of ev) if (e[1] <= t) o = e[0] === 2; return o; }, act = (t) => { let s = 0, p = 0, o = true; for (const e of ev) { if (e[1] > t) break; if (o) s += e[1] - p; p = e[1]; o = e[0] === 2; } return o ? s + t - p : s; };
    const N = Math.min(150, Math.max(40, Math.round(end / 10))), bin = end / N, cols = {}, S = (k) => (w.s[k] || []).filter(x => x[0] >= 0 && x[0] <= end), G = w.route || [], put = (k, t, v) => { const i = Math.floor(t / bin); if (i >= 0 && i < N && on(t)) (cols[k] = cols[k] || [...Array(N)].map(() => []))[i].push(v); };
    for (const x of S('st')) { const d = x[1] - x[0], c = x[2] / d * 60; if (d >= 1 && d <= 90 && c > 90 && c < 260) put('ca', (x[0] + x[1]) / 2, c); }
    for (const k of ['hr', 'pw', 'sl', 'gc', 'vo']) for (const x of S(k)) if (x[1] - x[0] < 60) put(k, x[0], x[2]); if (!G.length) for (const x of S('sp')) put('v', x[0], x[2]);
    for (const q of G) { if (q[4] > 0) put('v', q[0], q[4]); put('el', q[0], q[3] * 3.28084); }
    let live = 0; for (let i = 0; i < N; i++) if (on((i + .5) * bin)) live++; const g = {};
    for (const k in cols) { let v = cols[k].map(mean); if (v.filter(x => x != null).length < live * .5) continue; if (k === 'v' || k === 'el' || k === 'pw') { const h = k === 'el' ? 2 : 1; v = v.map((x, i) => x == null ? null : mean(v.slice(Math.max(0, i - h), i + h + 1).filter(y => y != null))); } if (k === 'v') v = v.map(x => x != null && x > 1.1 ? Math.min(x, 8) : null); const e = pack(v, k === 'v' || k === 'sl' || k === 'vo' ? 3 : 0); if (e) g[k] = e; }
    const o = { n: N, el: Math.round(end), g }, p = []; let st = null; for (const e of ev) { if (e[0] === 1 && st == null) st = e[1]; else if (e[0] === 2 && st != null) { if (e[1] - st > 4) p.push([Math.round(st), Math.round(e[1])]); st = null; } } if (p.length) o.p = p;
    if (run.splits && run.splits.length) { const cum = [0]; run.splits.concat(run.rem ? [run.rem[1]] : []).forEach(x => cum.push(cum.at(-1) + x)); const ok = {}; for (const k of ['hr', 'pw', 'st']) ok[k] = S(k).filter(x => x[1] - x[0] < 90 && on(x[0])).map(x => [act(x[0]), x[2], x[1] - x[0]]);
      o.sp = cum.slice(1).map((e, i) => { const at = (k) => ok[k].filter(x => x[0] >= cum[i] && x[0] < e), av = (k) => { const l = at(k).map(x => x[1]); return l.length > 2 ? Math.round(mean(l)) : null; }, ss = at('st').filter(x => x[2] >= 1), d = ss.reduce((a, x) => a + x[2], 0) / 60; return [av('hr'), av('pw'), d > .3 ? Math.round(ss.reduce((a, x) => a + x[1], 0) / d) : null]; }); }
    const q = w.q || {}, Q = (k, i, d) => q[k] && q[k][i] != null ? +(+q[k][i]).toFixed(d || 0) : null, t = { pw: Q('pw', 0), pwx: Q('pw', 2), sl: Q('sl', 0, 2), gc: Q('gc', 0), vo: Q('vo', 0, 1), st: Q('st', 0), kc: Q('kc', 0), hrn: Q('hr', 1), ef: w.ef || null, hu: w.hu != null ? Math.round(w.hu) : null, ind: w.indoor ? 1 : null }; if (t.st) t.ca = Math.round(t.st / (w.dur / 60)); for (const k in t) if (t[k] == null) delete t[k]; o.t = t;
    const near = (s) => { const l = (w.s.hr || []).filter(x => x[0] >= end - 10 && x[0] <= end + 200 && Math.abs(x[0] - end - s) < 15); return l.length ? Math.round(mean(l.map(x => x[2]))) : null; }, e0 = near(0), e1 = near(60); if (e0 && e1) o.rc = [e0, e1, near(120)];
    if (run.rt && G.length > 9) o.tr = line(thin(G.map(x => [x[1], x[2], x[0]]), 7, late), [1e5, 1e5, 1]);
    return o;
  }
  const day = (ms, tz) => { const f = (z) => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms); try { return f(tz || 'America/Indianapolis'); } catch (e) { return f('America/Indianapolis'); } };
  /* raw file in, { id, run, d } out. null when it is too short to be a run */
  function convert(w) {
    if (!w || w.v !== 1 || !(w.b > w.a) || !(w.m > 0)) return null; w.ev = w.ev || []; w.s = w.s || {};
    const mi = Math.round(w.m / MI * 100) / 100, sec = Math.round(w.dur); if (mi < .2 || sec < 60 || sec / mi < 200) return null;
    const run = { date: day(w.a, w.tz), mi, sec, note: w.indoor ? 'Treadmill' : '', start: new Date(Math.round(w.a / 1000) * 1000).toISOString() }, G = w.route || [];
    if (G.length > 1) { const P = G.map(x => [x[1], x[2]]); let tol = 8, s = thin(P, tol, off); while (s.length > 120) s = thin(P, tol *= 1.5, off); run.rt = line(s, [1e5, 1e5]); const bk = []; for (let i = 1; i < P.length; i++) if (far(P[i], P[i - 1]) > 250) for (let j = 1; j < s.length; j++) if (far(s[j - 1], P[i - 1]) < 60 && far(s[j], P[i]) < 60 && !bk.includes(j)) { bk.push(j); break; } if (bk.length) run.bk = bk; }
    const c = pieces(w); if (c) { const m = c.splits.length + (c.rem ? c.rem[0] / MI : 0), t = c.splits.reduce((a, b) => a + b, 0) + (c.rem ? c.rem[1] : 0); if (Math.abs(m - mi) <= .15 && Math.abs(t - sec) <= 25) { if (c.splits.length) run.splits = c.splits; if (c.rem) run.rem = c.rem; } const k = name(c.Q, mi); if (k) run.w = k; }
    const h = w.q && w.q.hr; if (h && h[0] > 40) run.hr = [Math.round(h[0]), Math.round(h[2])]; if (w.f != null) run.f = Math.round(w.f); if (w.up != null) run.up = Math.round(w.up * 3.28084);
    return { id: 'h' + Math.round(w.a / 1000).toString(36), run, d: detail(w, run) };
  }
  /* what to save. A run he deleted stays deleted, and anything he typed (notes, label, place, his own distance or workout name) is never replaced. */
  function merge(x, A) {
    const own = 'run/' + x.id, t = Date.parse(x.run.start), near = A.has(own) ? null : A.list('run/').find(r => r.start && Math.abs(Date.parse(r.start) - t) < 3e5) || A.list('run/').find(r => r.date === x.run.date && !r.start && !r.race && r.mi && Math.abs(r.mi - x.run.mi) < .35), id = near ? near.id : x.id, k = 'run/' + id, old = A.get(k), auto = [x.run.mi, x.run.sec];
    if (!old) return A.has(k) ? null : { id, put: { [k]: Object.assign({}, x.run, { auto, x: 1 }, x.run.sec / x.run.mi > 660 ? { slow: true } : {}) } }; // his rule: slower than 11 minutes a mile waits to be sorted
    if (!old.x && !old.auto && old.start && (old.hr || old.rt)) return null; // already complete from the big Health import
    const v = Object.assign({}, old, { x: 1 }); for (const f of ['rt', 'bk', 'splits', 'rem', 'hr', 'up', 'f', 'start']) if (x.run[f] != null) v[f] = x.run[f]; if (x.run.f != null) delete v.fe;
    if (!old.mi || (old.auto && old.mi === old.auto[0] && old.sec === old.auto[1])) Object.assign(v, { mi: auto[0], sec: auto[1], auto }); if (x.run.w && (!old.w || !old.w.t || old.w.t === old.w.a)) v.w = x.run.w; if (!old.note && x.run.note) v.note = x.run.note; delete v.d;
    return { id, put: JSON.stringify(v) === JSON.stringify(old) ? {} : { [k]: v } };
  }
  return { convert, merge };
})();
if (typeof module !== 'undefined') module.exports = Watch;
