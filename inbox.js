/* Runs from the iPhone shortcut "Ascent Runs".
   It drops small text files in the private repo (ascent/inbox): a time when a watch workout starts or ends, and recent
   walking and running distance from Health. A second shortcut, "Ascent Heart Rate", adds heart rate readings. This turns them into runs. */
const Inbox = (() => {
  'use strict';
  const T = (s) => { const x = Date.parse(String(s).trim().replace(/([+-]\d\d)(\d\d)$/, '$1:$2')); return isNaN(x) ? null : x; };
  const MILE = { mi: 1, mile: 1, miles: 1, km: .621371, m: .000621371, ft: 1 / 5280, yd: 1 / 1760 };
  function parse(text) {
    const o = { at: null, how: '', v: [], u: [], s: [], e: [], src: [], hv: [], ht: [] }; let k = null;
    if (!/^ASCENT1\b/.test(text)) return null;
    for (const l of text.split(/\r?\n/).slice(1)) { const h = /^#(v|u|s|e|src|hv|ht)$/.exec(l.trim()), m = /^(at|how): ?(.*)$/.exec(l); if (h) k = h[1]; else if (!k && m) o[m[1]] = m[2].trim(); else if (k && l.trim()) o[k].push(l.trim()); }
    o.zone = (/([+-]\d\d:?\d\d|Z)$/.exec(o.at) || [''])[0]; o.at = T(o.at); if (!o.at) return null;
    const n = o.v.length, whole = o.s.length === n && o.e.length === n; o.bad = n > 0 && !whole;
    o.samples = !whole ? [] : o.v.map((v, i) => ({ mi: parseFloat(v.replace(/,/g, '')) * (MILE[((o.u.length === n ? o.u[i] : o.u[0]) || (/[a-z]+$/i.exec(v) || ['mi'])[0]).toLowerCase()] || 0), a: T(o.s[i]), b: T(o.e[i]), src: o.src.length === n ? o.src[i] : '' })).filter(x => x.mi > 0 && x.a && x.b && x.b >= x.a);
    o.hr = o.hv.length === o.ht.length ? o.hv.map((v, i) => ({ t: T(o.ht[i]), v: parseFloat(v) })).filter(x => x.t && x.v > 30 && x.v < 240) : [];
    return o;
  }
  const local = (ms, zone) => { const m = /([+-])(\d\d):?(\d\d)/.exec(zone), off = m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0; return new Date(ms + off * 6e4).toISOString().slice(0, 10); };
  /* one device only, the watch if it is there, so a phone in a pocket doesn't double the miles */
  function within(all, a, b, hr) {
    const by = {}; all.forEach(x => { if (x.a >= a - 5000 && x.b <= b + 60000) (by[x.src] = by[x.src] || []).push(x); });
    const names = Object.keys(by), watch = names.filter(n => /watch/i.test(n)), sum = (n) => by[n].reduce((t, x) => t + x.mi, 0), pick = (watch.length ? watch : names).sort((p, q) => sum(q) - sum(p))[0]; if (pick === undefined) return null;
    const l = by[pick].slice().sort((p, q) => p.a - q.a), mi = sum(pick), t0 = Math.max(a, l[0].a), t1 = Math.min(b, Math.max(...l.map(x => x.b))); const g = moving(l, t0, t1, hr || []); if (g.sec >= 60 && g.mi > mi * .6) return { mi: g.mi, sec: g.sec, t0, hr: g.hr }; return { mi: Math.round(mi * 100) / 100, sec: Math.round((t1 - t0) / 1000), t0 };
  }
  /* the watch leaves pauses out of its time, but Health samples keep going. Count only the seconds spent at running speed (4 mph over about 30 seconds). */
  function moving(l, a, b, hr) {
    const n = Math.ceil((b - a) / 1000), s = new Float64Array(n + 1), c = new Float64Array(n + 2), go = [], h = 15; let sec = 0, mi = 0, sum = 0, top = 0, num = 0;
    for (const x of l) { const k = Math.max(1, Math.round((x.b - x.a) / 1000)), at = Math.floor((x.a - a) / 1000); for (let j = 0; j < k; j++) if (at + j >= 0 && at + j <= n) s[at + j] += x.mi / k; }
    for (let j = 0; j <= n; j++) c[j + 1] = c[j] + s[j];
    for (let j = 0; j <= n; j++) { const p = Math.max(0, j - h), q = Math.min(n + 1, j + h); go[j] = (c[q] - c[p]) / (q - p) * 3600 >= 4; if (go[j]) { sec++; mi += s[j]; } }
    for (const x of hr) { if (x.t < a || x.t > b || !go[Math.floor((x.t - a) / 1000)]) continue; sum += x.v; num++; top = Math.max(top, x.v); }
    return { sec, mi: Math.round(mi * 100) / 100, hr: num >= 20 ? [Math.round(sum / num), Math.round(top)] : null };
  }
  /* files: [text]. Returns [{ id, date, mi, sec, start }] */
  function runs(files) {
    const F = files.map(parse).filter(Boolean), seen = {}, all = [], beats = {};
    F.forEach(f => f.samples.forEach(x => { const k = x.a + '|' + x.b + '|' + x.src; if (!seen[k]) { seen[k] = 1; all.push(x); } }));
    F.forEach(f => f.hr.forEach(x => { beats[x.t] = x; })); const hr = Object.values(beats);
    const pings = F.filter(f => !f.v.length && f.how !== 'sync' && !f.bad).sort((p, q) => p.at - q.at), out = [];
    for (let i = 0; i < pings.length; i++) {
      const p = pings[i], q = pings[i + 1]; if (!q || q.at - p.at > 5 * 36e5 || q.at - p.at < 6e4) continue;
      const w = within(all, p.at, q.at, hr); if (!w || w.mi < .1 || w.sec < 60) continue; // after an end, the next start usually has too little running between them
      if (w.sec / w.mi > 1200) continue; // slower than 20 minutes a mile is not a run
      out.push({ id: 'w' + Math.round(p.at / 1000).toString(36), date: local(p.at, p.zone), mi: w.mi, sec: w.sec, start: new Date(p.at).toISOString(), hr: w.hr || null }); i++;
    }
    return { runs: out, bad: F.some(f => f.bad), got: all.length, pings: pings.length };
  }
  /* what to change: new runs, and imported ones whose distance grew because the watch synced late. Never touches one he edited, deleted or logged himself. */
  function changes(files, A) {
    const r = runs(files), have = A.list('run/'), put = {};
    for (const x of r.runs) {
      const k = 'run/' + x.id, v = A.get(k), n = { date: x.date, mi: x.mi, sec: x.sec, note: '', start: x.start, auto: [x.mi, x.sec] }; if (x.hr) n.hr = x.hr;
      if (A.has(k)) { if (v && v.auto && v.mi === v.auto[0] && v.sec === v.auto[1] && x.mi > v.mi) put[k] = Object.assign({}, v, { mi: x.mi, sec: x.sec, auto: [x.mi, x.sec] }, x.hr ? { hr: x.hr } : {}); else if (v && v.auto && !v.hr && x.hr) put[k] = Object.assign({}, v, { hr: x.hr }); continue; }
      if (have.some(h => h.date === x.date && ((h.start && Math.abs(Date.parse(h.start) - Date.parse(x.start)) < 3e5) || (!h.auto && h.mi && Math.abs(h.mi - x.mi) < .35)))) continue; put[k] = n;
    }
    return { put, info: r };
  }
  return { parse, runs, changes };
})();
if (typeof module !== 'undefined') module.exports = Inbox;
