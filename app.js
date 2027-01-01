(() => {
  'use strict';
  const { A, D, hub } = DB, { ymd, plus } = Parse;
  const $ = (s, r) => (r || document).querySelector(s), view = $('#view');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  /* where he is, kept on this device only: { on, lat, lon, tz, dev }. The clock follows that place unless the device has changed zones since. */
  let geo = {}; try { geo = JSON.parse(localStorage.getItem('asc.geo')) || {}; } catch (e) {}
  const devZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone, keepGeo = (g) => { geo = g; try { localStorage.setItem('asc.geo', JSON.stringify(g)); } catch (e) {} };
  const wall = () => { const n = new Date(); if (!geo.on || !geo.tz || geo.tz === geo.dev || geo.dev !== devZone()) return n; try { return new Date(n.toLocaleString('en-US', { timeZone: geo.tz })); } catch (e) { return n; } };
  const today = () => ymd(wall());
  const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const diff = (s) => Math.round((Date.UTC(...s.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(...today().split('-').map((x, i) => i === 1 ? x - 1 : +x))) / 864e5);
  const add = (s, n) => ymd(plus(at(s), n));
  const fd = (s, o) => at(s).toLocaleDateString('en-US', o || { weekday: 'short', month: 'short', day: 'numeric' });
  const ft = (t) => { if (!t) return ''; let [h, m] = t.split(':').map(Number); return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM'); };
  const clock = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
  const ago = (s) => { const n = diff(s); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? fd(s, { weekday: 'long' }) : fd(s); };
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const cfg = (k, d) => { const v = A.get('cfg/' + k); return v == null ? d : v; };
  const color = (cls) => { const c = DB.school.classes.find(c => c.name === cls); return c ? c.color : 'var(--ac)'; };
  const I = {
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>', plan: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 2.8V6M16 2.8V6"/>',
    school: '<path d="M2.5 9 12 4.5 21.5 9 12 13.500z"/><path d="M6.500 11.200V16c1.500 1.600 3.300 2.400 5.500 2.400s4-.800 5.500-2.400v-4.800M21.500 9v5.500"/>', train: '<circle cx="15" cy="4.500" r="1.800"/><path d="m5 11 3.500-3.500 4 .5 1.500 4 4 1.500M12.500 8 10 13.500l3.500 3V21.500M9.500 15 8 17.500H4"/>',
    habits: '<circle cx="12" cy="12" r="8.800"/><path d="m8.300 12.300 2.600 2.600 5-5.500"/>', goals: '<path d="m2.500 19.500 7-13 4 7 2-3 6 9z"/><path d="M9.500 6.500V2.500l4 1.500-4 1.500"/>', settings: '<path d="M4 7.500h9M17.500 7.500H20M4 16.500h2.500M11 16.500h9"/><circle cx="15.200" cy="7.500" r="2.200"/><circle cx="8.700" cy="16.500" r="2.200"/>',
    check: '<path d="m2.500 6.500 2.600 2.600 5-6"/>', mic: '<rect x="8.500" y="2.500" width="7" height="12" rx="3.500"/><path d="M5 11.500a7 7 0 0 0 14 0M12 18.500v3"/>'
  };
  const svg = (n, v) => `<svg viewBox="0 0 ${v || 24} ${v || 24}" aria-hidden="true">${I[n]}</svg>`;
  const TABS = [['today', 'Today'], ['plan', 'Plan'], ['school', 'School'], ['train', 'Train'], ['habits', 'Habits'], ['goals', 'Goals']];
  let tab = 'today', sub = { plan: 'week', school: 'work' }, cursor = today(), pickDay = null, pickRun = null, what = { cls: null, w: 20, t: 90 }, draft = '';

  /* ---------- everything with a date, in one shape ---------- */
  const K = (t) => t.k || (t.cls || 'Personal') + '|' + t.title;
  const cleared = (t) => !!hub.dismissed[K(t)];
  function due(iso) { if (!iso) return [null, null]; const d = new Date(iso), h = d.getHours(), m = d.getMinutes(); return [ymd(d), h === 23 && m === 59 ? null : String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0')]; }
  function tasks() {
    return DB.school.assignments.map(t => [t, 'class']).concat(hub.tasks.map(t => [t, 'mine'])).map(([t, src]) => {
      const k = K(t), f = (src === 'class' && A.get('fix/' + k)) || {}, own = 'date' in f, [d, tm] = due(t.due); if (f.hide) return null;
      return { type: 'task', src, k, id: t.id, title: f.title || t.title, cls: t.cls, kind: f.kind || t.kind, date: own ? f.date : d, time: own ? f.time : tm, dur: f.dur || t.dur || null, rem: t.rem, done: cleared(t), c: color(t.cls), raw: t };
    }).filter(Boolean);
  }
  const events = () => A.list('event/');
  const onDay = (e, s) => (e.rep ? s >= e.date && (!e.until || s <= e.until) && e.rep.includes(at(s).getDay()) && !(e.skip || []).includes(s) : e.date === s);
  function dayItems(s) {
    const ev = events().filter(e => onDay(e, s)).map(e => ({ type: 'event', id: e.id, title: e.title, time: e.time, dur: e.dur, rep: e.rep, note: e.note, rem: e.rem, date: s, c: 'var(--ac)' }));
    return tasks().filter(t => t.date === s).concat(ev).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.type < b.type ? -1 : 1));
  }
  const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

  /* classes by rotation day, worked out from the last day number you set */
  function classesOn(s) {
    const a = cfg('day'), rot = cfg('rotation'), dow = at(s).getDay(); if (!a || !rot || dow === 0 || dow === 6 || s < a.date) return null;
    let n = a.n, d = a.date, steps = 0; while (d < s && steps++ < 20) { d = add(d, 1); const w = at(d).getDay(); if (w && w < 6) n = n % 8 + 1; } if (d !== s) return null;
    return { n, sure: d === a.date, list: rot.map(r => ((n + r - 1) % 8 + 8) % 8 + 1).map(p => ({ p, c: DB.school.classes.find(c => c.period === p) })) };
  }

  /* warnings that need no AI: stacked tests, a busy night before a test, overlapping times */
  function warnings() {
    const out = [], name = (s) => ago(s).toLowerCase().replace(/^[a-z]/, c => diff(s) > 1 ? c.toUpperCase() : c);
    for (let i = 0; i < 10; i++) {
      const s = add(today(), i), it = dayItems(s).filter(x => !x.done), tests = it.filter(x => x.kind === 'test');
      const studied = (t) => tasks().concat(events()).some(x => /^study/i.test(x.title) && x.title.includes(t.title) && !x.done);
      if (tests.length > 1) out.push({ id: 'stack-' + s, text: `${tests.length} tests on ${name(s)}: ${tests.map(t => t.title).join(' and ')}.`, study: tests.find(t => !studied(t)), s });
      else if (tests.length && i > 0) {
        const eve = dayItems(add(s, -1)).filter(x => x.type === 'event' && !/^study/i.test(x.title) && (!x.time || mins(x.time) >= 900) && !(diff(x.date) < 0));
        if (eve.length && !studied(tests[0])) out.push({ id: 'eve-' + s + tests[0].title, text: `${tests[0].title} is ${name(s)}, and you have ${eve.map(x => x.title.toLowerCase()).join(' and ')} the day before.`, study: tests[0], s });
      }
      const timed = it.filter(x => x.time && x.type === 'event'); timed.forEach((a, j) => { const b = timed[j + 1]; if (b && mins(b.time) < mins(a.time) + (a.dur || 60)) out.push({ id: 'over-' + s + a.id + b.id, text: `${a.title} (${ft(a.time)}) and ${b.title} (${ft(b.time)}) overlap ${name(s)}.` }); });
    }
    /* you moved a Classroom date, then the teacher changed theirs */
    DB.school.assignments.forEach(t => { const f = A.get('fix/' + K(t)); if (!f || f.hide || !('date' in f) || (f.base || null) === (t.due || null)) return; const d = due(t.due)[0]; if (d === f.date) return; out.unshift({ id: 'fix-' + K(t) + (t.due || ''), fix: K(t), text: `Your teacher changed ${f.title || t.title} to ${d ? ago(d) : 'no due date'}. You have it on ${f.date ? ago(f.date) : 'no day'}.` }); });
    return out.filter(w => !A.get('hide/' + w.id)).slice(0, 3);
  }
  function studyDay(s) { const n = Math.max(0, diff(s) - 2); return add(today(), n); }

  /* ---------- pieces ---------- */
  function item(x, o) {
    o = o || {}; const n = x.date ? diff(x.date) : null;
    const meta = [x.cls || null, o.date && x.date ? ago(x.date) : null, x.time ? ft(x.time) : null, x.dur ? x.dur + ' min' : null, x.note || null].filter(Boolean).join(' · ');
    const lead = x.type === 'task' ? `<button class="tick" role="checkbox" aria-checked="${x.done}" aria-label="Done: ${esc(x.title)}" data-act="tick" data-k="${esc(K(x))}">${svg('check', 12)}</button>` : '<span class="mark"></span>';
    const open = x.type === 'event' ? `data-act="edit-event" data-id="${x.id}" data-date="${x.date}"` : x.src === 'mine' ? `data-act="edit-task" data-id="${x.id}"` : '';
    return `<div class="it${x.done ? ' done' : ''}" style="--c:${x.c}">${lead}<${open ? 'button' : 'div'} class="t" ${open}>${esc(x.title)}${meta ? `<small class="${n < 0 && !x.done && !o.soft ? 'late' : ''}">${esc(meta)}</small>` : ''}</${open ? 'button' : 'div'}>${x.kind === 'test' ? '<span class="end">Test</span>' : ''}</div>`;
  }
  const list = (a, none, o) => a.length ? `<div class="items">${a.map(x => item(x, o)).join('')}</div>` : `<p class="empty">${none}</p>`;
  const seg = (name, opts, cur) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button data-act="sub" data-n="${name}" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
  const syncBtn = () => { const s = DB.state; return `<button class="sync" data-act="settings" data-s="${s}"><i></i><span>${{ ok: 'Synced', busy: 'Syncing', off: 'Connect', err: DB.error && DB.error.code === 'offline' ? 'Offline' : 'Sync problem' }[s]}</span></button>`; };
  const top = (t, extra) => `<div class="top"><h1>${t}</h1><div class="row">${extra || ''}${syncBtn()}</div></div>`;

  /* ---------- habits, using the same answers as the Dry January site ---------- */
  const ch = () => cfg('challenge');
  const hv = (s, id) => D.get(s + '/' + id);
  function hres(s, id) { const c = ch(); if (id !== c.group.id) return hv(s, id); const v = c.group.items.map(f => hv(s, f[0])); return v.includes('slip') ? 'slip' : v.every(x => x === 'kept') ? 'kept' : null; }
  const hall = () => ch().habits.concat([{ id: ch().group.id, name: ch().group.name }]);
  const hday = (n) => add(ch().start, n - 1);
  const hnow = () => -Math.round((at(ch().start) - at(today())) / 864e5) + 1;
  const hdone = (s) => hall().every(h => hres(s, h.id));
  function hstats(id) {
    const c = ch(), n = hnow(); let kept = 0, best = 0, run = 0, slip = 0, now = 0;
    for (let d = 1; d <= c.days; d++) { const r = hres(hday(d), id); if (r === 'kept') { kept++; best = Math.max(best, ++run); } else { if (r === 'slip') slip++; run = 0; } }
    let d = Math.min(n, c.days); if (d >= 1 && d === n && !hres(hday(d), id)) d--; while (d >= 1 && hres(hday(d), id) === 'kept') { now++; d--; }
    return { kept, best, now, slip, answered: kept + slip };
  }
  function questions(s) {
    const c = ch(), g = c.group, r = hres(s, g.id), slips = g.items.filter(f => hv(s, f[0]) === 'slip').length;
    return c.habits.map(h => { const v = hv(s, h.id); return `<div class="q"><span id="q-${h.id}">${esc(h.q)}</span><div class="yn" role="group" aria-labelledby="q-${h.id}"><button data-act="ans" data-id="${h.id}" data-day="${s}" data-v="slip" aria-pressed="${v === 'slip'}">Yes</button><button data-act="ans" data-id="${h.id}" data-day="${s}" data-v="kept" aria-pressed="${v === 'kept'}">No</button></div></div>`; }).join('') +
      `<div class="q" style="display:block"><span>${esc(g.name)}</span><button class="all" role="checkbox" aria-checked="${r === 'kept' ? 'true' : r === 'slip' ? 'mixed' : 'false'}" data-act="ansall" data-day="${s}">${r === 'slip' ? `Avoided ${g.items.length - slips} of ${g.items.length}` : 'Avoided all of it'}</button><p class="dim sm" style="margin-bottom:9px">Had one? Tap it.</p><div class="row">${g.items.map(f => `<button class="chip" data-act="food" data-id="${f[0]}" data-day="${s}" data-s="${hv(s, f[0]) || ''}" aria-pressed="${hv(s, f[0]) === 'slip'}">${esc(f[1])}</button>`).join('')}</div></div>`;
  }

  /* ---------- training ---------- */
  /* runs with a friend (kind 'with') and slow ones not sorted yet stay out of the normal lists; the friend's name lives in private data as cfg/pal */
  const pal = () => cfg('pal'), apart = (r) => r.kind === 'with' || r.slow, runs = () => everyRun().filter(r => !apart(r)), palRuns = () => everyRun().filter(r => r.kind === 'with'), unsorted = () => everyRun().filter(r => r.slow && r.kind !== 'with');
  const everyRun = () => A.list('run/').sort((a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1));
  const lifts = () => A.list('lift/').sort((a, b) => b.date.localeCompare(a.date) || (b.id > a.id ? 1 : -1));
  function week(off) { const s = add(today(), -((at(today()).getDay() + 6) % 7) + 7 * (off || 0)); return [0, 1, 2, 3, 4, 5, 6].map(i => add(s, i)); }
  const milesOn = (s) => runs().filter(r => r.date === s).reduce((a, r) => a + (r.mi || 0), 0);
  function vdot(sec, m) { const t = sec / 60, v = m / t; return (-4.6 + .182258 * v + .000104 * v * v) / (.8 + .1894393 * Math.exp(-.012778 * t) + .2989558 * Math.exp(-.1932605 * t)); }
  const vel = (o2) => (-.182258 + Math.sqrt(.182258 ** 2 + 4 * .000104 * (o2 + 4.6))) / (2 * .000104); // metres per minute
  function paces() {
    const pr = cfg('prs', []).filter(p => p.m >= 1500); const best = pr.map(p => ({ p, v: vdot(p.sec, p.m) })).sort((a, b) => b.v - a.v)[0]; if (!best) return null;
    const per = (f, m) => clock(m / vel(best.v * f) * 60), mile = 1609.34;
    return { from: best.p, rows: [['Easy', per(.7, mile) + ' to ' + per(.62, mile) + ' /mi'], ['Tempo', per(.88, mile) + ' /mi'], ['Intervals', per(.975, 400) + ' /400 · ' + per(.975, 1000) + ' /1000'], ['Fast reps', per(1.06, 200) + ' /200 · ' + per(1.06, 400) + ' /400']] };
  }

  /* ---------- goals ---------- */
  const goals = () => cfg('goals', []).map(g => Object.assign({ shared: true }, g)).concat(A.list('goal/'));
  const gdone = (g) => g.shared ? D.get('goal/' + g.id) === true : !!g.done;
  const saved = (g) => A.list('save/' + g.id + '/').reduce((a, s) => a + s.amt, 0);
  const cash = (n) => '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 });

  /* ---------- screens ---------- */
  function hello() { const h = wall().getHours(); return h < 4 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
  function brief() {
    if (wall().getHours() < 17) return '';
    const s = add(today(), 1), it = dayItems(s).filter(x => !x.done), c = classesOn(s), pack = [];
    if (it.some(x => /\b(run|practice|meet|race|track)\b/i.test(x.title))) pack.push('running shoes and kit'); else if (it.some(x => /\b(gym|lift)\b/i.test(x.title))) pack.push('gym clothes');
    it.forEach(x => { const m = x.title.match(/^bring (?:your |a |the )?(?:copy of )?(.+?)(?: to class)?!?$/i); if (m) pack.push(m[1]); });
    if (it.some(x => x.kind === 'test' && /algebra|chem/i.test(x.cls || ''))) pack.push('calculator');
    if (!it.length && !c) return '';
    return `<div class="sub"><h3>Tomorrow <small class="dim">${fd(s)}</small></h3>${c ? `<p class="sm" style="margin-bottom:6px">Day ${c.n}${c.sure ? '' : ' (estimated)'}: ${c.list.map(x => esc(x.c ? x.c.name : 'Free')).join(', ')}</p>` : ''}${list(it, 'Nothing due.')}${pack.length ? `<p class="sm" style="margin-top:4px">Pack: ${esc(pack.join(', '))}.</p>` : ''}</div>`;
  }
  function todayView() {
    const s = today(), it = dayItems(s), open = tasks().filter(t => !t.done), late = open.filter(t => t.src === 'mine' && t.date && diff(t.date) < 0), some = open.filter(t => t.src === 'mine' && !t.date);
    const next = open.filter(t => t.date && diff(t.date) > 0 && diff(t.date) <= 14).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4), miss = missing().length, w = week(), mi = w.map(milesOn), tot = mi.reduce((a, b) => a + b, 0), hi = Math.max(3, ...mi);
    const c = ch(), g0 = goals().filter(g => !gdone(g)), cls = classesOn(s), mine = late.concat(it, some);
    let hab = '<p class="empty">No challenge set.</p>';
    if (c) { const n = hnow(), left = 1 - n; hab = n < 1 ? `<p class="big num">${left}</p><p class="dim">${left === 1 ? 'day' : 'days'} to go</p><p class="sm dim push">First check-in is ${fd(c.start, { weekday: 'long' })}.</p>` : n > c.days ? `<p class="big">Done</p><p class="dim">${c.days} days finished</p><div class="push"><button class="btn tiny" data-act="go" data-v="habits">See recap</button></div>` : `<p class="big num">Day ${n}</p><p class="dim">of ${c.days}</p><div class="pips" style="margin-top:14px">${hall().map(h => `<i class="${hres(s, h.id) || ''}"></i>`).join('')}</div><div class="push"><button class="btn tiny${hdone(s) ? '' : ' main'}" data-act="go" data-v="habits">${hdone(s) ? 'Answered' : 'Check in'}</button></div>`; }
    return `<div class="today"><section class="hero"><div class="row" style="justify-content:space-between;align-items:flex-start"><p class="date">${fd(s, { weekday: 'long', month: 'long', day: 'numeric' })}${sky.temp != null ? ` · ${Math.round(sky.temp)}° ${sky.away ? 'outside' : 'in Indy'}` : ''}</p>${syncBtn()}</div><h1>${hello()}${cfg('name') ? ', ' + esc(cfg('name')) : ''}</h1>
      <div class="omni"><form data-form="omni"><input id="omni" autocomplete="off" enterkeyhint="done" aria-label="Add anything" placeholder="${DB.ai.key ? (innerWidth < 500 ? 'Add or change anything' : 'Add, change or ask anything') : innerWidth < 500 ? 'Type or say anything' : 'Type your day, a run, anything'}" value="${esc(draft)}">${(DB.ai.groq && Voice.can()) || window.webkitSpeechRecognition ? `<button type="button" class="mic" data-act="mic"></button>` : ''}<button class="btn main">${DB.ai.key ? 'Go' : 'Add'}</button></form><div class="guess" id="guess" aria-live="polite"></div></div></section>
      <div class="space"></div><div class="alerts">${warnings().map(w => `<div class="alert"><p>${esc(w.text)}</p>${w.study ? `<button class="btn tiny" data-act="study" data-t="${esc(w.study.title)}" data-c="${esc(w.study.cls || '')}" data-s="${w.s}">Study ${ago(studyDay(w.s)).toLowerCase().replace(/^(?!today|tom)./, x => x.toUpperCase())}?</button>` : ''}${w.fix ? `<button class="btn tiny" data-act="fix" data-k="${esc(w.fix)}" data-v="theirs">Use teacher's date</button><button class="btn tiny" data-act="fix" data-k="${esc(w.fix)}" data-v="mine">Keep current</button>` : `<button class="btn tiny" data-act="hide" data-id="${esc(w.id)}">Dismiss</button>`}</div>`).join('')}</div>
      <div class="cards"><section class="panel"><h2>Today ${cls ? `<small class="dim">Day ${cls.n}${cls.sure ? '' : '?'}</small>` : ''}</h2>${cls ? `<p class="sm dim" style="margin-bottom:6px">${cls.list.map(x => esc(x.c ? x.c.name : 'Free')).join(' · ')}</p>` : ''}${list(mine, 'Nothing planned. Type something above.', { date: false })}${brief()}</section>
      <section class="panel"><h2>Coming up</h2>${list(next, 'Clear for two weeks.', { date: true })}${miss ? `<div class="push"><button class="btn tiny" data-act="go" data-v="school"><span class="late">${plural(miss, 'missing assignment')}</span></button></div>` : ''}</section>
      <section class="panel"><h2>Training</h2><p class="big num">${Math.round(tot * 10) / 10}</p><p class="dim">miles this week</p><div class="push"><div class="bars">${mi.map(m => `<i class="${m ? 'on' : ''}" style="height:${m ? 8 + m / hi * 92 : 6}%" title="${m} mi"></i>`).join('')}</div><div class="bl"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div></div></section>
      <section class="panel"><h2>${c ? esc(c.title) : 'Habits'}</h2>${hab}${g0.filter(g => g.target).slice(0, 1).map(g => `<p class="sm" style="margin-top:14px">${esc(g.name)} <span class="dim num">${cash(saved(g))}</span></p><div class="prog"><i style="width:${Math.min(100, saved(g) / g.target * 100)}%"></i></div>`).join('')}</section></div>
      <div class="panel strip">${[...Array(14)].map((_, i) => { const d = add(s, i), a = dayItems(d).filter(x => !x.done); return `<button data-act="day" data-day="${d}" class="${i ? '' : 'now'}" aria-label="${fd(d)}, ${plural(a.length, 'item')}">${i ? fd(d, at(d).getDate() === 1 ? { month: 'short' } : { weekday: 'short' }) : 'Today'}<b>${at(d).getDate()}</b><span class="dots">${a.slice(0, 5).map(x => `<i style="--c:${x.c}"></i>`).join('')}</span></button>`; }).join('')}</div>
      <section class="panel" style="margin-top:14px"><label>One line about today. It stays in your private data.<input data-journal value="${esc(A.get('journal/' + s) || '')}" maxlength="400" placeholder="What happened?"></label></section></div>`;
  }

  function planView() {
    const wk = sub.plan === 'week', c = at(cursor); let title, body;
    if (wk) {
      const s = add(cursor, -c.getDay()), days = [...Array(7)].map((_, i) => add(s, i)); title = fd(days[0], { month: 'short', day: 'numeric' }) + ' to ' + fd(days[6], at(days[6]).getMonth() === at(days[0]).getMonth() ? { day: 'numeric' } : { month: 'short', day: 'numeric' });
      body = `<div class="panel week">${days.map(d => { const cl = classesOn(d); return `<section class="day${d === today() ? ' now' : ''}"><header>${fd(d, { weekday: 'short' })} <b>${at(d).getDate()}</b>${cl ? `<span class="sm">Day ${cl.n}${cl.sure ? '' : '?'}</span>` : ''}</header>${dayItems(d).map(x => `<button class="pill${x.done ? ' done' : ''}" style="--c:${x.c}" ${x.type === 'event' ? `data-act="edit-event" data-id="${x.id}" data-date="${d}"` : x.src === 'mine' ? `data-act="edit-task" data-id="${x.id}"` : `data-act="tick" data-k="${esc(K(x))}"`}>${esc(x.title)}<small>${[x.cls, ft(x.time)].filter(Boolean).map(esc).join(' · ')}</small></button>`).join('')}${runs().filter(r => r.date === d).map(r => `<button class="pill" data-act="see-run" data-id="${r.id}">${r.mi ? r.mi + ' mi' : 'Run'}<small>${r.sec ? clock(r.sec) : 'Logged run'}</small></button>`).join('')}<button class="plus" data-act="new" data-day="${d}" aria-label="Add on ${fd(d)}">+</button></section>`; }).join('')}</div>`;
    } else {
      title = fd(cursor, { month: 'long', year: 'numeric' }); const f = ymd(new Date(c.getFullYear(), c.getMonth(), 1)), s = add(f, -at(f).getDay()), n = Math.ceil((at(f).getDay() + new Date(c.getFullYear(), c.getMonth() + 1, 0).getDate()) / 7) * 7;
      body = `<div class="panel month">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(x => `<div class="h">${x}</div>`).join('')}${[...Array(n)].map((_, i) => { const d = add(s, i), a = dayItems(d); return `<button data-act="day" data-day="${d}" class="${at(d).getMonth() !== c.getMonth() ? 'out ' : ''}${d === today() ? 'now' : ''}" aria-label="${fd(d)}, ${plural(a.length, 'item')}"><b>${at(d).getDate()}</b>${a.slice(0, 4).map(x => `<span style="--c:${x.c}">${esc(x.title)}</span>`).join('')}</button>`; }).join('')}</div>`;
    }
    const loose = tasks().filter(t => !t.done && !t.date && t.src === 'mine');
    return top(title, `${seg('plan', [['week', 'Week'], ['month', 'Month']], sub.plan)}<button class="btn" data-act="move" data-n="-1" aria-label="Earlier">‹</button><button class="btn" data-act="move" data-n="0">Now</button><button class="btn" data-act="move" data-n="1" aria-label="Later">›</button>`) + body + (loose.length ? `<section class="panel" style="margin-top:14px"><h2>No day yet</h2>${list(loose, '')}</section>` : '');
  }

  const ps = (b) => DB.school.powerschool.filter(p => p.bucket === b);
  const missing = () => ps('zero').filter(p => !cleared(p));
  function psRow(p, tick) {
    const sc = p.score === null ? 'Not graded' : p.score + '/' + p.possible, done = cleared(p);
    return `<div class="it${done ? ' done' : ''}" style="--c:${color(p.cls)}">${tick ? `<button class="tick" role="checkbox" aria-checked="${done}" aria-label="Clear: ${esc(p.title)}" data-act="tick" data-k="${esc(K(p))}">${svg('check', 12)}</button>` : '<span class="mark"></span>'}<div class="t">${esc(p.title)}<small>${esc([p.cls, p.due ? fd(p.due, { month: 'short', day: 'numeric' }) : null, p.cat].filter(Boolean).join(' · '))}</small></div><span class="end num${p.bucket === 'zero' ? ' late' : ''}">${sc}</span></div>`;
  }
  function whatIf() {
    const G = DB.school.grades.filter(g => g.scale !== 'points' && g.pct != null); if (!G.length) return '';
    const g = G.find(x => x.cls === what.cls) || G[0], need = (what.t - g.pct * (1 - what.w / 100)) / (what.w / 100);
    return `<section class="panel"><h2>Score needed</h2><div class="stack"><label>Class<select data-what="cls">${G.map(x => `<option${x === g ? ' selected' : ''}>${esc(x.cls)}</option>`).join('')}</select></label><label>This test is worth <b class="num" id="wv">${what.w}%</b> of the grade<input type="range" min="1" max="60" value="${what.w}" data-what="w"></label><label>Target grade: at least <b class="num" id="wt">${what.t}%</b><input type="range" min="60" max="100" value="${what.t}" data-what="t"></label><p id="wr" class="num">${need > 100 ? `<b>${need.toFixed(1)}%</b>, so not with this one alone.` : need <= 0 ? '<b>You are already there</b>, whatever you score.' : `You need <b>${need.toFixed(1)}%</b> on it.`}</p><p class="dim sm">Now ${g.pct}%. This assumes the test moves your whole grade by that weight, so treat it as an estimate.</p></div></section>`;
  }
  function schoolView() {
    const S = DB.school, tabs = seg('school', [['work', 'Work'], ['grades', 'Grades'], ['study', 'Study'], ['cleared', 'Cleared']], sub.school); let b = '';
    const link = (g) => (cfg('gradeUrl') || '').replace('{frn}', g.frn);
    if (!S.generated) b = '<section class="panel"><p class="empty">Connect sync to see your classes.</p></section>';
    else if (sub.school === 'work') {
      const open = tasks().filter(t => !t.done && t.cls), by = {}; open.sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).forEach(t => (by[t.cls] = by[t.cls] || []).push(t));
      const un = ps('ungraded').filter(p => p.due && p.due < today() && !cleared(p));
      b = `<div class="cols"><div class="stack"><section class="panel"><h2>Actually missing <small class="dim">${missing().length}</small></h2><p class="dim sm" style="margin-bottom:6px">Scored zero in PowerSchool. Tick one to clear it for good.</p>${missing().length ? `<div class="items">${missing().map(p => psRow(p, 1)).join('')}</div>` : '<p class="empty">Nothing missing.</p>'}</section>${un.length ? `<section class="panel"><h2>Past due, no grade yet <small class="dim">${un.length}</small></h2><p class="dim sm">Probably just not graded. Worth a glance.</p><div class="items">${un.map(p => psRow(p, 1)).join('')}</div></section>` : ''}</div><section class="panel"><h2>Open work <small class="dim">${open.length}</small></h2>${Object.keys(by).sort().map(k => `<h3 style="margin:12px 0 2px"><span class="cdot" style="--c:${color(k)}"></span>${esc(k)}</h3>${list(by[k], '', { date: true, soft: true })}`).join('') || '<p class="empty">All clear.</p>'}</section></div>`;
    } else if (sub.school === 'grades') {
      const low = ps('lowscore'), ff = ps('falseflag');
      b = `<div class="cols"><section class="panel"><h2>Grades <small class="dim">updated ${new Date(S.psGenerated || S.generated).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</small></h2>${S.grades.map(g => `<a class="g" style="text-decoration:none" target="_blank" rel="noopener" ${link(g) ? `href="${esc(link(g))}"` : ''}><b>${esc(g.letter)}</b><span><i class="cdot" style="--c:${color(g.cls)}"></i>${esc(g.cls)}</span><span class="num dim" style="flex:none">${g.pct == null ? '' : g.scale === 'points' ? g.pct + ' pts' : g.pct + '%'}</span></a>`).join('')}</section><div class="stack">${whatIf()}${low.length ? `<section class="panel"><h2>Scores under 60% <small class="dim">${low.length}</small></h2><p class="dim sm">Turned in, but these are pulling the grade down.</p><div class="items">${low.map(p => psRow(p)).join('')}</div></section>` : ''}${ff.length ? `<section class="panel"><details><summary>${ff.length} flagged missing but full credit. You owe nothing here.</summary><div class="items">${ff.map(p => psRow(p)).join('')}</div></details></section>` : ''}</div></div>`;
    } else if (sub.school === 'study') {
      const tests = tasks().filter(t => !t.done && t.kind === 'test' && t.date && diff(t.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)), T = S.trainers || [], card = (x) => `<div class="it" style="--c:${color(x.cls)}"><span class="mark"></span><div class="t">${esc(x.cls)}<small>${esc(x.label)}${x.terms ? ' · ' + x.terms + ' cards' : ''}</small></div><a class="btn tiny" href="../ush-study/${esc(x.file)}">Open</a></div>`, cur = T.filter(x => !x.past), old = T.filter(x => x.past);
      b = `<div class="cols"><div class="stack"><section class="panel"><h2>Tests ahead</h2>${list(tests, 'None on the calendar.', { date: true })}</section><section class="panel"><h2>Classroom</h2><div class="row">${S.classes.map(c => `<a class="btn tiny" target="_blank" rel="noopener" href="https://classroom.google.com/c/${esc(c.id)}"><i class="cdot" style="--c:${c.color};margin:0"></i>${esc(c.name)}</a>`).join('')}</div></section></div><section class="panel"><h2>Trainers</h2><div class="items">${cur.map(card).join('') || '<p class="empty">None active.</p>'}</div>${old.length ? `<details><summary>${old.length} older trainers</summary><div class="items">${old.map(card).join('')}</div></details>` : ''}</section></div>`;
    } else {
      const ks = Object.keys(hub.dismissed).sort((a, b) => String(hub.dismissed[b].at).localeCompare(String(hub.dismissed[a].at)));
      b = `<section class="panel"><h2>Cleared</h2><p class="dim sm" style="margin-bottom:6px">Untick one to bring it back.</p><div class="items">${ks.map(k => { const d = hub.dismissed[k]; return `<div class="it" style="--c:${color(d.cls)}"><button class="tick" role="checkbox" aria-checked="true" aria-label="Bring back: ${esc(d.title)}" data-act="tick" data-k="${esc(k)}">${svg('check', 12)}</button><div class="t">${esc(d.title || k)}<small>${esc([d.cls || 'Personal', d.at ? new Date(d.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null, d.note].filter(Boolean).join(' · '))}</small></div></div>`; }).join('') || '<p class="empty">Nothing cleared yet.</p>'}</div></section>`;
    }
    return top('School', tabs) + b;
  }

  /* ---------- training log: every run, by season and week ---------- */
  const r1 = (n) => Math.round(n * 10) / 10, monday = (s) => add(s, -((at(s).getDay() + 6) % 7));
  /* a school year runs June to May: the summer before it, cross country, winter, track */
  function year(n) { const hs = cfg('hs', null), g = hs ? 9 + n - hs : 0; return { id: 'y' + n, n, from: n + '-06-01', to: n + 1 + '-05-31', name: g > 0 && g < 13 ? g + (g === 1 ? 'st' : g === 2 ? 'nd' : g === 3 ? 'rd' : 'th') : n + '-' + String(n + 1).slice(2) }; }
  const yearOf = (d) => +d.slice(0, 4) - (+d.slice(5, 7) < 6 ? 1 : 0);
  /* real season dates where they differ from the usual Aug 1 and Nov 1: [XC starts, winter starts] */
  const TURN = { 2026: ['-08-03', '-10-26'] };
  const seasons = (y) => { const [xc, win] = TURN[y.n] || ['-08-01', '-11-01']; return [['Summer', y.n + '-06-01', add(y.n + xc, -1)], ['XC', y.n + xc, add(y.n + win, -1)], ['Winter', y.n + win, add(y.n + 1 + '-03-01', -1)], ['Track', y.n + 1 + '-03-01', y.n + 1 + '-05-31']].map(x => ({ id: x[1], from: x[1], to: x[2], short: x[0], name: y.name + ' ' + (x[0] === 'XC' ? 'XC' : x[0].toLowerCase()) })); };
  const season = (d) => seasons(year(yearOf(d))).find(s => d >= s.from && d <= s.to);
  const cut = (s) => (s && s.length > 110 ? s.slice(0, 107).replace(/\s+\S*$/, '') + '...' : s);
  const wtag = (x) => x.w && x.w.t ? x.w.t : '';
  /* what a run was. His rules: 7 miles or more is a long run, 6:50 or slower under 7 is maintenance, anything with reps is a workout. r.kind is his own pick. */
  const shortWork = (t) => { t = t.replace(/(\d+) x (?=[\d(])/g, '$1x').replace(/, then /g, ', '); t = t.replace(/(x\(?\d+) m\b/g, '$1'); return /,|\dx/.test(t) && !/mile|min|stride/.test(t) ? t.replace(/(\d+) m\b/g, '$1') : t; };
  const KINDS = { work: 'Workout', long: 'Long run', main: 'Maintenance', race: 'Race', warm: 'Race warm-up', get with() { return 'With ' + (pal() || 'a friend'); } };
  function kindOf(x) {
    const t = wtag(x), pace = x.sec && x.mi ? x.sec / x.mi : 0, easy = /^easy run/i.test(t), off = /^(team camp|warm-?up)/i.test(t); let k = KINDS[x.kind] ? x.kind : /\brace\b|marathon/i.test(t) ? 'race' : t && !easy && !off ? 'work' : x.mi >= 7 ? 'long' : pace && pace < 410 && !off ? 'work' : 'main', more = '';
    if (k === 'with') return { k, name: KINDS.with, side: '' };
    if (k === 'warm') return { k, name: ((x.w && x.w.s) || []).some(q => q[0] === 1 && q[3] !== 'stride') ? 'Fast race warm-up' : KINDS.warm, side: /^warm-?up/i.test(t) ? '' : t };
    if (k === 'race') more = t.replace(/\s*\brace\b/i, ''); else if (k === 'work') more = t && !easy && !off ? shortWork(t) : pace && x.mi ? x.mi + ' mi at ' + clock(pace) : ''; else if (easy) return { k, name: KINDS[k] + t.slice(8), side: '' };
    return { k, name: KINDS[k] + (more ? ': ' + more : ''), side: x.race ? [x.race.meet, x.race.pl].filter(Boolean).join(', ') : off || (t && !more) ? t : '' };
  }
  const runRow = (x) => { const q = kindOf(x); return `<button class="run" data-act="see-run" data-id="${x.id}"><span class="rk ${q.k}">${esc(q.name)}<small>${esc([x.mi ? x.mi + ' mi' : '', fd(x.date), wayOf(x), q.side, cut(x.note)].filter(Boolean).join(' · '))}</small></span><span class="num dim" style="flex:none;text-align:right">${x.race ? clock(Math.floor(x.race.s)) : x.sec ? clock(x.sec) : ''}<small>${x.race ? (x.race.team ? 'team' : clock(x.race.s / (x.race.m / 1609.344)) + ' /mi') : x.sec && x.mi ? clock(x.sec / x.mi) + ' /mi' : ''}</small></span></button>`; };
  const mapCredit = '<p class="mapby">Map data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></p>';
  let logSpan = null; const inLog = (r) => sub.train !== 'log' || !logSpan || (r.date >= logSpan.from && r.date <= logSpan.to);
  function logView(head) {
    const R = runs(); if (!R.length) return head + '<section class="panel"><p class="empty">No runs yet. On Today, try "ran 5 miles in 38:20 easy".</p></section>';
    const Y = [...new Set(R.map(r => yearOf(r.date)))].sort((a, b) => b - a).map(year), any = (s) => R.some(r => r.date >= s.from && r.date <= s.to), S = Y.flatMap(seasons).filter(any), held = String(sub.log || '').endsWith('~'), pick = Y.concat(S).find(s => s.id === String(sub.log || '').replace('~', '')) || (sub.log === 'all' ? null : S.find(s => R[0].date >= s.from && R[0].date <= s.to)), yr = pick && Y.find(y => pick.from >= y.from && pick.to <= y.to), btn = (id, name, on, off) => `<button data-act="sub" data-n="log" data-v="${id}" aria-pressed="${on}"${off ? ' disabled' : ''}>${esc(name)}</button>`, L = pick ? R.filter(r => r.date >= pick.from && r.date <= pick.to) : R;
    if (pick && pick.short) sub.want = pick.short; else if (pick && !held) sub.want = null; const same = (y) => { const x = seasons(y).find(q => q.short === sub.want); return x && any(x) ? x.id : y.id + (sub.want ? '~' : ''); };
    logSpan = pick; const W = {}; L.forEach(r => { const k = monday(r.date); (W[k] = W[k] || []).push(r); }); const first = monday(L[L.length - 1].date), end = monday(pick ? (pick.to < today() ? L[0].date : today()) : today()), weeks = []; for (let k = first; k <= end; k = add(k, 7)) weeks.push({ k, l: W[k] || [], mi: (W[k] || []).reduce((a, r) => a + (r.mi || 0), 0) });
    const sum = (l) => l.reduce((a, r) => a + (r.mi || 0), 0), top1 = Math.max(...weeks.map(w => w.mi), 1), best = weeks.reduce((a, w) => (w.mi > a.mi ? w : a)), long = L.reduce((a, r) => ((r.mi || 0) > (a.mi || 0) ? r : a)), T = L.filter(r => r.mi && r.sec), pace = T.length ? T.reduce((a, r) => a + r.sec, 0) / sum(T) : null, span = (k) => fd(k, { month: 'short', day: 'numeric' }) + ' to ' + fd(add(k, 6), { month: 'short', day: 'numeric' });
    const PL = pick ? [] : palRuns();
    const openW = weeks.slice().reverse().find(w => w.l.length), stat = (n, t) => `<div><p class="big num">${n}</p><p class="dim sm">${t}</p></div>`;
    return head + `<div class="trainslot"><div class="seg logseg" role="group" aria-label="Grade">${btn('all', 'All', !pick)}${Y.map(y => btn(same(y), y.name, yr === y)).join('')}</div>${yr ? `<div class="seg logseg" role="group" aria-label="Season">${btn(yr.id, 'Year', pick === yr)}${seasons(yr).map(x => btn(x.id, x.short, pick.id === x.id, !any(x))).join('')}</div>` : ''}</div>${mapBlock('', null)}${spotPanel()}
      <section class="panel" style="margin-bottom:14px"><h2>${pick ? esc(pick === yr ? (/\d-/.test(pick.name) ? pick.name : pick.name + ' grade') : pick.name) : 'All your running'} <small class="dim">${fd(L[L.length - 1].date, { month: 'short', day: 'numeric', year: 'numeric' })} to ${fd(L[0].date, { month: 'short', day: 'numeric', year: 'numeric' })}</small></h2>
      <div class="stats">${stat(r1(sum(L) + sum(PL)).toLocaleString('en-US'), 'miles')}${stat(L.length + PL.length, 'runs')}${stat(r1(best.mi), 'biggest week, ' + fd(best.k, { month: 'short', day: 'numeric' }))}${stat(long.mi || 0, 'longest run, ' + fd(long.date, { month: 'short', day: 'numeric' }))}${pace ? stat(clock(pace), 'average pace /mi') : ''}</div>
      <div class="wk${weeks.length > 40 ? ' many' : ''}" role="img" aria-label="Miles each week. Biggest was ${r1(best.mi)}.">${weeks.map(w => `<i class="${w.mi ? 'on' : ''}" style="height:${Math.max(3, w.mi / top1 * 100)}%" title="${span(w.k)}: ${r1(w.mi)} mi"></i>`).join('')}</div><p class="dim sm" style="display:flex;justify-content:space-between;margin-top:6px"><span>${fd(first, { month: 'short', year: 'numeric' })}</span><span>Miles each week</span><span>${fd(end, { month: 'short', year: 'numeric' })}</span></p></section>
      <section class="panel"><h2>Weeks</h2>${weeks.slice().reverse().map(w => w.l.length ? `<details class="week1"${w === openW ? ' open' : ''}><summary><span>${span(w.k)}${pick && pick !== yr ? '' : ', ' + w.k.slice(0, 4)}<small>${plural(w.l.length, 'run')}</small></span><b class="num">${r1(w.mi)} mi</b></summary>${w.l.map(runRow).join('')}</details>` : `<p class="off dim">${span(w.k)}<span>No runs</span></p>`).join('')}</section>` + palCard();
  }

  /* the friend's own page: miles, pace and a timeline, apart from the main log */
  const palSum = (P) => { const mi = P.reduce((a, r) => a + (r.mi || 0), 0), T = P.filter(r => r.mi && r.sec), pace = T.length ? T.reduce((a, r) => a + r.sec, 0) / T.reduce((a, r) => a + r.mi, 0) : null; return { mi: Math.round(mi * 100) / 100, pace }; };
  function palCard() {
    const P = palRuns(), U = unsorted(); if (!pal() || !(P.length || U.length)) return ''; const z = palSum(P);
    return `<button class="panel palcard" data-act="pal"><span><b>${esc(KINDS.with)}</b><small class="dim">${plural(P.length, 'run')} · ${r1(z.mi)} mi${z.pace ? ' · ' + clock(z.pace) + ' /mi' : ''}${U.length ? ' · ' + U.length + ' to sort' : ''}</small></span><span class="dim">Timeline</span></button>`;
  }
  function palSheet() {
    const P = palRuns(), U = unsorted(), z = palSum(P), days = [...new Set(P.map(r => r.date))].sort(); let best = 0, n = 0; days.forEach((d, i) => { n = i && add(days[i - 1], 1) === d ? n + 1 : 1; best = Math.max(best, n); });
    const stat = (v, t) => `<div><p class="big num">${v}</p><p class="dim sm">${t}</p></div>`, dn = (a, b) => Math.round((at(b) - at(a)) / 864e5), long = (d) => d < 60 ? plural(Math.round(d / 7), 'week') : plural(Math.round(d / 30.4), 'month'), yr = (d) => fd(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    const rows = P.map((r, i) => { const older = P[i + 1], gap = older ? dn(older.date, r.date) : 0; return `<li><button data-act="see-run" data-id="${r.id}"><span>${yr(r.date)}${older ? '' : '<small>First one</small>'}${r.note ? `<small>${esc(cut(r.note))}</small>` : ''}</span><span class="num">${r.mi || '?'} mi<small>${r.sec && r.mi ? clock(r.sec / r.mi) + ' /mi' : ''}</small></span></button></li>${gap >= 14 ? `<li class="gap">${long(gap)} between</li>` : ''}`; }).join(''), since = P.length ? dn(P[0].date, today()) : 0;
    openSheet(`<h2>${esc(KINDS.with)}</h2><div class="stats">${stat(z.mi, 'miles')}${stat(P.length, P.length === 1 ? 'run' : 'runs')}${z.pace ? stat(clock(z.pace), 'average pace /mi') : ''}${best > 1 ? stat(best, 'days in a row, best') : ''}</div>
      ${U.length ? `<h3 class="palh">Slow ones to sort</h3><p class="dim sm">Slower than 11:00 a mile, so they do not count until you pick.</p>${U.map(r => `<div class="sortit"><span>${yr(r.date)}<small>${r.mi} mi · ${clock(r.sec / r.mi)} /mi</small></span><span class="row"><button class="btn tiny" data-act="pal-yes" data-id="${r.id}">${esc(KINDS.with)}</button><button class="btn tiny" data-act="pal-no" data-id="${r.id}">Leave out</button></span></div>`).join('')}` : ''}
      <h3 class="palh">Timeline</h3><ol class="pal">${since >= 14 ? `<li class="gap">Next one goes here. Last was ${long(since)} ago.</li>` : ''}${rows}</ol>
      <div class="row" style="margin-top:16px"><button class="btn main" data-act="pal-new">Log one</button><button class="btn" data-act="close">Close</button></div>`);
  }

  /* which of the named routes a run used: metres of its line within 35 m of that route's streets */
  let routeMap = null, routeGrid = {}, passes = {};
  function routesOf(r) {
    const M = DB.map; if (!M || !M.routes) return []; if (!r.rt) return (r.on || []).filter(i => M.routes.some(t => t.id === i)); if (routeMap !== M) { routeMap = M; routeGrid = {}; passes = {}; }
    const kx = 111320 * Math.cos(M.c[0] * Math.PI / 180), xy = (p) => [(p[1] - M.c[1]) * kx, (p[0] - M.c[0]) * 111000], walk = (l, step, f) => { for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / step)); for (let j = 0; j < n; j++) f(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, d / n); } };
    if (!routeGrid.on) { routeGrid.on = {}; for (const t of M.routes) { const g = routeGrid.on[t.id] = new Set(); for (const s of t.l) walk(RunMap.unpack(s).map(xy), 8, (x, y) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b <= 5) g.add(Math.round(x / 15 + a) + ',' + Math.round(y / 15 + b)); }); } }
    const key = r.id + '|' + r.rt.length; if (passes[key]) return passes[key].in; const got = {}, near = {}, zone = {}; walk(RunMap.unpack(r.rt).map(xy), 12, (x, y, d) => { const c = Math.round(x / 15) + ',' + Math.round(y / 15); for (const t of M.routes) if (routeGrid.on[t.id].has(c)) got[t.id] = (got[t.id] || 0) + d; for (const p of M.places || []) { const q = xy([p.lat, p.lon]); if (Math.hypot(x - q[0], y - q[1]) < 1500) near[p.n] = true; } for (const z of M.zones || []) { const la = y / 111000 + M.c[0], lo = x / kx + M.c[1]; if (la > z.b[0] && lo > z.b[1] && la < z.b[2] && lo < z.b[3]) zone[z.n] = (zone[z.n] || 0) + d; } });
    passes[key] = { in: M.routes.filter(t => (got[t.id] || 0) >= t.min).map(t => t.id), near, got, way: ((M.zones || []).find(z => zone[z.n] >= z.min) || {}).n }; return passes[key].in;
  }
  /* labels for areas with no button of their own: from GPS, or from the note when there is no GPS */
  const wayOf = (r) => { if (r.way) return r.way; const M = DB.map; if (!M || !M.zones) return ''; if (!r.rt) return (M.zones.find(z => z.re && new RegExp(z.re, 'i').test(r.note || '')) || {}).n || ''; routesOf(r); const p = passes[r.id + '|' + r.rt.length]; return (p && p.way) || ''; };
  const nearPlace = (r, n) => { if (!r.rt) return r.at === n; routesOf(r); const p = r.rt && passes[r.id + '|' + r.rt.length]; return !!(p && p.near[n]); };
  /* what is picked on the map: { place } | { route } | { ids } */
  let spot = null;
  function spotRuns() { const R = runs().filter(inLog); return !spot ? [] : spot.route ? R.filter(r => routesOf(r).includes(spot.route)) : spot.place ? R.filter(r => nearPlace(r, spot.place)) : R.filter(r => spot.ids.includes(r.id)); }
  const fact = (n, t) => `<div><p class="big num">${n}</p><p class="dim sm">${t}</p></div>`, dy = (s) => fd(s, { month: 'short', day: 'numeric', year: 'numeric' });
  function spotPanel() {
    if (!spot) return ''; const L = spotRuns(), t = spot.route && DB.map.routes.find(q => q.id === spot.route), name = t ? t.name : spot.place ? spot.place + ' area' : 'This spot';
    if (!L.length) return `<section class="panel" style="margin-bottom:14px"><h2>${esc(name)} <button class="btn tiny" data-act="spot-off">Close</button></h2><p class="empty">${sub.train === 'log' && logSpan ? 'No runs here in ' + esc(logSpan.name) + '.' : 'No runs here yet.'}</p></section>`;
    const T = L.filter(r => r.mi && r.sec), mi = L.reduce((a, r) => a + (r.mi || 0), 0), paper = L.filter(r => !r.rt).length, on = t ? L.reduce((a, r) => a + (!r.rt ? 0 : passes[r.id + '|' + r.rt.length].got[t.id] || 0), 0) / 1609.344 : 0, long = L.reduce((a, r) => (r.mi || 0) > (a.mi || 0) ? r : a), E = T.filter(r => r.mi >= 2 && !wtag(r)), fast = E.length ? E.reduce((a, r) => r.sec / r.mi < a.sec / a.mi ? r : a) : null, by = []; L.forEach(r => { const s = season(r.date), o = by.find(q => q.id === s.id); o ? o.n++ : by.push({ id: s.id, name: s.name, n: 1 }); });
    return `<section class="panel" id="spot" style="margin-bottom:14px"><h2>${esc(name)} <button class="btn tiny" data-act="spot-off">Close</button></h2><div class="stats">${fact(L.length, L.length === 1 ? 'run' : 'runs')}${t ? fact(r1(on), 'miles on this route') : ''}${fact(r1(mi).toLocaleString('en-US'), t ? 'miles in those runs' : 'miles')}${T.length ? fact(clock(T.reduce((a, r) => a + r.sec, 0) / T.reduce((a, r) => a + r.mi, 0)), 'average pace /mi') : ''}${fast ? fact(clock(fast.sec / fast.mi), 'fastest regular run, ' + dy(fast.date)) : ''}${fact(long.mi || 0, 'longest, ' + dy(long.date))}</div>
      <p class="dim sm" style="margin-top:14px">First on ${dy(L[L.length - 1].date)}, last on ${dy(L[0].date)}. ${by.map(s => esc(s.name) + ' ' + s.n).join(' · ')}.${paper ? ` ${plural(paper, 'run')} ${paper === 1 ? 'has' : 'have'} no GPS${t ? ', so the miles on this route leave ' + (paper === 1 ? 'it' : 'them') + ' out' : ''}.` : ''}</p><div style="margin-top:8px">${L.slice(0, spot.all ? 999 : 5).map(runRow).join('')}</div>${L.length > 5 && !spot.all ? `<button class="btn" style="margin-top:8px" data-act="spot-all">Show all ${L.length}</button>` : ''}</section>`;
  }
  const mapView = () => { const f = sub.map === 'flat'; return { flat: f, show: sub.train === 'log' && logSpan ? new Set(runs().filter(inLog).map(r => r.id)) : null, route: spot && spot.route, ids: spot ? spotRuns().map(r => r.id) : null, focus: pickRun ? 'run:' + pickRun : spot && spot.place ? 'place:' + spot.place : spot && spot.route ? 'route:' + spot.route : '', tap: (s) => { if (s && s.open) { sub.map = 'flat'; pickRun = null; spot = null; } else { spot = s; pickRun = null; if (s) sub.map = 'flat'; } render(true); } }; };

  /* the map with its buttons, on Overview and on the Training log */
  function mapBlock(info, r) {
    const flat = sub.map === 'flat', chip = (on, s, l) => `<button class="btn tiny chip" data-act="spot" data-v="${esc(s)}" aria-pressed="${on}">${esc(l)}</button>`, M = DB.map, routed = runs().some(x => x.rt);
    return `<div class="mapwrap${flat ? ' flat' : ''}"><canvas id="map" role="img" aria-label="${flat ? 'Overhead map of your runs. Tap a route or place.' : 'Map of your runs'}"></canvas>${flat ? '<div class="zoom"><button data-act="zoom" data-v="1.6" aria-label="Zoom in">+</button><button data-act="zoom" data-v="0.625" aria-label="Zoom out">−</button></div>' : ''}<div class="mapinfo">${flat && !r ? '' : info}${!routed ? '<p class="dim sm" style="margin-top:10px">Your routes will glow here once a run has GPS.</p>' : ''}</div></div>${M ? `<div class="row chips"><div class="seg">${[['3d', '3D'], ['flat', 'Overhead']].map(v => `<button data-act="sub" data-n="map" data-v="${v[0]}" aria-pressed="${flat === (v[0] === 'flat')}">${v[1]}</button>`).join('')}</div>${(M.places || []).map(p => chip(!!spot && spot.place === p.n, 'place:' + p.n, p.n)).join('')}${(M.routes || []).map(t => chip(!!spot && spot.route === t.id, 'route:' + t.id, t.name)).join('')}</div>` : ''}`;
  }
  function trainView() {
    const tabs = `<div class="seg">${[['map', 'Overview'], ['log', 'Training log']].map(x => `<button data-act="sub" data-n="train" data-v="${x[0]}" aria-pressed="${(sub.train || 'map') === x[0]}">${x[1]}</button>`).join('')}</div>`;
    const head = top('Train', tabs + (/iPhone/.test(navigator.userAgent) ? `<a class="btn" href="${localStorage.getItem('asc.app') ? 'ascentsync://sync' : 'shortcuts://run-shortcut?name=Ascent%20Runs&input=text&text=sync'}">Get runs</a>` : '') + '<button class="btn" data-act="import">Import GPX</button><button class="btn main" data-act="new-run">Log a run</button>');
    if (sub.train === 'log') return logView(head) + mapCredit;
    const R = runs(), L = lifts(), w = week(), tot = w.reduce((a, d) => a + milesOn(d), 0), last = week(-1).reduce((a, d) => a + milesOn(d), 0), p = paces(), r = everyRun().find(x => x.id === pickRun);
    const week1 = `<p class="big num">${Math.round(tot * 10) / 10} mi</p><p class="dim">this week${last ? ', ' + Math.round(last * 10) / 10 + ' last week' : ''}</p>`, info = r ? `<p class="big num">${r.mi || '?'} mi</p><p class="dim">${ago(r.date)}${r.sec ? ' · ' + clock(r.sec) : ''}${r.sec && r.mi ? ' · ' + clock(r.sec / r.mi) + ' /mi' : ''}</p>${r.note ? `<p class="sm" style="margin-top:6px">${esc(cut(r.note))}</p>` : ''}${r.splits && r.splits.length ? `<p class="sm num dim" style="margin-top:6px">Splits ${r.splits.map(clock).join(', ')}</p>` : ''}<div class="row" style="margin-top:10px"><button class="btn tiny" data-act="run" data-id="${r.id}">Whole map</button><button class="btn tiny" data-act="see-run" data-id="${r.id}">Details</button></div>` : '';
        return head + `<div class="trainslot">${week1}</div>` + mapBlock(info, r) + `${spotPanel()}
      <div class="cols"><section class="panel"><h2>Runs${R.length ? '<button class="btn tiny" data-act="sub" data-n="train" data-v="log">See all</button>' : ''}</h2>${R.length ? R.slice(0, 10).map(runRow).join('') : '<p class="empty">No runs yet. On Today, try "ran 5 miles in 38:20 easy".</p>'}</section>
      <div class="stack">${p ? `<section class="panel"><h2>Your paces <small class="dim">from your ${esc(p.from.name)}</small></h2><table>${p.rows.map(x => `<tr><td>${x[0]}</td><td class="num">${x[1]}</td></tr>`).join('')}</table><p class="dim sm" style="margin-top:8px">Estimates. Your coach's numbers win.</p></section>` : ''}<section class="panel"><h2>PRs <button class="btn tiny" data-act="prs">Edit</button></h2><table>${cfg('prs', []).map(x => `<tr><td>${esc(x.name)}</td><td class="num">${clock(x.sec)}</td></tr>`).join('')}</table></section><section class="panel"><h2>Lifting</h2>${L.length ? `<table>${L.slice(0, 12).map(x => `<tr><td>${esc(x.name)}<br><small>${ago(x.date)}</small></td><td class="num">${x.sets} x ${x.reps}${x.wt ? ' at ' + x.wt : ''} <button class="btn tiny" data-act="del" data-k="lift/${x.id}" aria-label="Delete ${esc(x.name)}">×</button></td></tr>`).join('')}</table>` : '<p class="empty">Nothing logged. Try "bench 3x8 at 135" on Today.</p>'}</section></div></div>` + palCard() + mapCredit;;
  }

  function habitsView() {
    const c = ch(); if (!c) return top('Habits') + '<section class="panel"><p class="empty">Connect sync to load your challenge.</p></section>';
    const n = hnow(), all = hall(), lastD = Math.min(n, c.days), d = pickDay && pickDay <= today() && pickDay >= c.start ? pickDay : lastD >= 1 ? hday(lastD) : null; let ask, recap = '';
    const missed = []; for (let i = 1; i < Math.min(n, c.days + 1); i++) if (!hdone(hday(i)) && hday(i) !== d) missed.push(hday(i));
    if (!d) ask = `<section class="panel"><p class="big num">${1 - n}</p><p class="dim">${1 - n === 1 ? 'day' : 'days'} until ${fd(c.start, { month: 'long', day: 'numeric' })}</p><p style="margin-top:14px">Your first questions show up here on ${fd(c.start, { weekday: 'long' })}.</p><p class="dim sm" style="margin-top:8px">${all.map(h => esc(h.name)).join(' · ')}</p></section>`;
    else ask = `<section class="panel"><h2>${ago(d)} <small class="dim">Day ${Math.round((at(d) - at(c.start)) / 864e5) + 1} of ${c.days}</small></h2>${questions(d)}${missed.length ? `<button class="btn" style="margin-top:12px" data-act="hday" data-day="${missed[0]}">Fill in ${fd(missed[0], { month: 'short', day: 'numeric' })}</button>` : ''}</section>`;
    if (n > c.days) { const st = all.map(h => Object.assign({ name: h.name }, hstats(h.id))).filter(x => x.answered), rate = (x) => x.kept / x.answered; if (st.length) { const s2 = st.slice().sort((a, b) => rate(b) - rate(a)), lg = st.slice().sort((a, b) => b.best - a.best)[0], pf = [...Array(c.days)].filter((_, i) => all.every(h => hres(hday(i + 1), h.id) === 'kept')).length; recap = `<section class="panel" style="margin-bottom:14px"><h2>Your recap</h2><table><tr><td>Perfect days</td><td>${pf} of ${c.days}</td></tr><tr><td>Best habit</td><td>${esc(s2[0].name)}</td></tr><tr><td>Hardest habit</td><td>${esc(s2[s2.length - 1].name)}</td></tr><tr><td>Longest streak</td><td>${plural(lg.best, 'day')} (${esc(lg.name)})</td></tr></table></section>`; } }
    return top(esc(c.title)) + recap + `<div class="cols">${ask}<div class="stack"><section class="panel"><h2>Month</h2><div class="hgrid">${[...Array(at(c.start).getDay())].map(() => '<span></span>').join('')}${[...Array(c.days)].map((_, i) => { const s = hday(i + 1); return `<button data-act="hday" data-day="${s}" ${i + 1 > n ? 'disabled' : ''} class="${i + 1 === n ? 'now ' : ''}${s === d ? 'sel' : ''}" aria-label="${fd(s)}: ${all.map(h => h.name + ' ' + ({ kept: 'kept', slip: 'slipped' }[hres(s, h.id)] || 'no answer')).join(', ')}">${at(s).getDate()}<span class="pips">${all.map(h => `<i class="${hres(s, h.id) || ''}"></i>`).join('')}</span></button>`; }).join('')}</div></section><section class="panel"><h2>Streaks</h2><table>${all.map(h => { const s = hstats(h.id); return `<tr><td>${esc(h.name)}</td><td class="num">${s.now ? plural(s.now, 'day') + ' in a row' : 'No streak yet'}<br><small>${s.kept} of ${c.days} kept</small></td></tr>`; }).join('')}</table></section></div></div>`;
  }

  function goalsView() {
    return top('Goals', '<button class="btn main" data-act="new-goal">Add a goal</button>') + `<div class="cols">${goals().map(g => { const dn = gdone(g), s = g.target ? saved(g) : 0; return `<section class="panel goal"><div class="row" style="flex-wrap:nowrap;align-items:flex-start"><button class="tick" style="width:30px;height:30px" role="checkbox" aria-checked="${dn}" aria-label="Reached: ${esc(g.name)}" data-act="goal" data-id="${esc(g.id)}">${svg('check', 12)}</button><h3 style="flex:1">${esc(g.name)}</h3>${g.shared ? '' : `<button class="btn tiny" data-act="del" data-k="goal/${esc(g.id)}" aria-label="Delete ${esc(g.name)}">×</button>`}</div>${dn ? '<p class="dim" style="margin-top:10px">Summit reached.</p>' : ''}${g.target ? `<p class="num" style="margin-top:16px">${cash(s)} <span class="dim">of ${cash(g.target)}</span></p><div class="prog"><i style="width:${Math.min(100, s / g.target * 100)}%"></i></div><form class="row" style="margin-top:14px;flex-wrap:nowrap" data-form="save" data-id="${esc(g.id)}"><input name="amt" inputmode="decimal" placeholder="Amount" aria-label="Amount"><button class="btn">Add</button><button class="btn" value="out">Take out</button></form>` : ''}</section>`; }).join('') || '<p class="empty">No goals yet.</p>'}</div>`;
  }

  /* ---------- drawing ---------- */
  const VIEWS = { today: todayView, plan: planView, school: schoolView, train: trainView, habits: habitsView, goals: goalsView };
  let waiting = false;
  function render(force) {
    const f = document.activeElement, typing = f && view.contains(f) && /INPUT|SELECT|TEXTAREA/.test(f.tagName) && f.id !== 'omni' && f.type !== 'range';
    if (typing && !force) { waiting = true; return; } waiting = false;
    const keepOmni = f && f.id === 'omni', sel = keepOmni ? [f.selectionStart, f.selectionEnd] : null, mark = f && view.contains(f) && f.dataset.act ? ['act', 'id', 'k', 'v', 'day'].filter(n => f.dataset[n]).map(n => `[data-${n}="${CSS.escape(f.dataset[n])}"]`).join('') : null;
    if (!PrivateData.hasKey() && !A.get('cfg/name') && !A.list('event/').length) view.innerHTML = `<section class="hero"><h1>Ascent</h1><div class="panel connect"><h2>Connect this device</h2>${keyForm()}</div></section>`;
    else view.innerHTML = VIEWS[tab]();
    const onMap = tab === 'train'; document.body.classList.toggle('deep', tab !== 'today' && !onMap); document.body.classList.toggle('train', onMap); tint();
    $('#nav').innerHTML = TABS.map(([id, l]) => `<button data-act="go" data-v="${id}" ${id === tab ? 'aria-current="page"' : ''}>${svg(id)}${l}</button>`).join('') + `<button class="set" data-act="settings">${svg('settings')}Settings</button>`;
    if (keepOmni) { const o = $('#omni'); if (o) { o.focus({ preventScroll: true }); o.setSelectionRange(...sel); } } else if (mark) { const e = view.querySelector(mark); if (e) e.focus({ preventScroll: true }); }
    if (tab === 'today') { guess(); micLook(); } else if (Voice.state === 'live') Voice.cancel(); if (tab === 'train' && $('#map')) RunMap.mount($('#map'), DB.map, everyRun().filter(r => !apart(r) || r.id === pickRun).map(r => { const c = courseOf(r); return c ? Object.assign({}, r, { rt: c.l, bk: null }) : r; }), pickRun, mapView());
  }
  const go = (t) => { tab = t; pickRun = null; pickDay = null; history.replaceState(null, '', '#' + t); render(true); scrollTo(0, 0); };
  view.addEventListener('focusout', () => setTimeout(() => { if (waiting) render(); }, 60));
  const keyForm = () => `<form data-form="key"><label>Paste your key or setup link. You do this once per device.<input name="key" type="password" autocomplete="off" required></label><button class="btn main">Connect</button><p class="sm" id="keymsg" role="status"></p></form>`;

  /* ---------- adding things ---------- */
  const ctx = () => ({ classes: DB.school.classes, alias: hub.alias });
  const REP = (r) => r.length === 7 ? 'every day' : r.join() === '1,2,3,4,5' ? 'weekdays' : 'every ' + r.map(i => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]).join(', ');
  function describe(r) {
    if (r.type === 'run') return ['Run', [r.mi ? r.mi + ' mi' : null, r.sec ? clock(r.sec) : null, r.sec && r.mi ? clock(r.sec / r.mi) + ' /mi' : null, r.date !== today() ? ago(r.date) : null, r.note].filter(Boolean).join(' · ')];
    if (r.type === 'reps') return ['Workout notes', r.note]; if (r.type === 'lift') return [r.name, `${r.sets} x ${r.reps}${r.wt ? ' at ' + r.wt + ' lb' : ''}`]; if (r.type === 'save') return ['Saved', cash(r.amt)];
    return [r.title, [r.cls, r.rep ? REP(r.rep) : r.date && !r.noday ? ago(r.date) : r.type === 'task' || r.noday ? 'no date' : null, ft(r.time), r.dur ? r.dur + ' min' : null].filter(Boolean).join(' · ')];
  }
  /* no date given: it is already saved without one, and this offers a day for 10 seconds. Picking a date pauses the clock. */
  const WAIT = 10000; let dayAsk = null, dayTimer = 0;
  const waitName = (x) => x.title + ([x.time ? ft(x.time) : null, x.note].filter(Boolean).length ? ' (' + [x.time ? ft(x.time) : null, x.note].filter(Boolean).join(', ') + ')' : '');
  const dayClock = () => { clearTimeout(dayTimer); if (!dayAsk) return; dayAsk.end = Date.now() + WAIT; dayTimer = setTimeout(() => { if (dayAsk && !dayAsk.pick) { dayAsk = null; guess(); } }, WAIT); };
  const askDay = (items) => { clearTimeout(dayTimer); dayAsk = items && items.length ? { items: items.slice(0, 6), pick: null } : null; dayClock(); };
  const dayDrop = (items) => { const gone = (items || []).filter(x => A.get('event/' + x.id)); if (gone.length) A.put(Object.fromEntries(gone.map(x => ['event/' + x.id, null]))); askDay(null); };
  function setDay(id, date) {
    const x = dayAsk && dayAsk.items.find(i => i.id === id); if (!x) return; const t = hub.tasks.find(i => i.id === id);
    dayAsk.items = dayAsk.items.filter(i => i !== x); dayAsk.pick = null; if (!dayAsk.items.length) askDay(null); else dayClock();
    if (date && t) {
      if (x.line) { const l = x.line[2]; l[l.length - 1] = ago(date) + (x.time && !l.includes(ft(x.time)) ? ' ' + ft(x.time) : ''); }
      if (x.event) { const e = { title: x.title, date, time: x.time || null, dur: x.dur || null, rep: null }; if (x.note) e.note = x.note; if (x.rem != null) e.rem = x.rem; A.put({ ['event/' + id]: e }); hub.edit({ op: 'del', id }); }
      else hub.edit({ op: 'upd', t: { id, title: x.title, due: iso(date, x.time) } });
    }
    render(true);
  }
  function dayCard() {
    if (!dayAsk) return ''; const many = dayAsk.items.length > 1;
    return `<div class="dayask" role="group" aria-label="Pick a day">${dayAsk.items.map(x => `<div class="dq"><p>${many ? '' : '<span class="dim">When is</span> '}<b>${esc(x.title)}</b>${many ? '' : '<span class="dim">?</span>'}</p>${dayAsk.pick === x.id ? `<div class="dr"><input type="date" id="dayin" aria-label="Date" value="${dayAsk.val}"><button class="btn tiny main" data-act="day-set" data-id="${x.id}">Set</button><button class="btn tiny" data-act="day-none" data-id="${x.id}">No date</button></div>` : `<div class="dr"><button class="btn tiny" data-act="day-today" data-id="${x.id}">Today</button><button class="btn tiny" data-act="day-pick" data-id="${x.id}">Pick a date</button><button class="btn tiny" data-act="day-none" data-id="${x.id}">No date</button></div>`}</div>`).join('')}${dayAsk.pick ? '' : `<i class="dt" style="animation-delay:-${Math.max(0, WAIT - (dayAsk.end - Date.now()))}ms"></i>`}</div>`;
  }
  function guess() { const g = $('#guess'); if (!g) return; if (DB.ai.key) { g.innerHTML = dayCard() + card(); return; } g.innerHTML = dayCard() + (draft.trim().length < 3 ? '' : Parse.all(draft, ctx(), wall()).map(r => { const [a, b] = describe(r); return `<div><b>${esc(a)}</b><span class="dim">${esc(b)}</span></div>`; }).join('')); }
  const iso = (date, time) => date ? date + 'T' + (time || '23:59') : null;
  function commit(list) {
    const undoA = {}, undoH = [], put = {}, hops = [], undated = []; let to = null;
    for (const r of list) {
      const id = uid(); let k = null, v = null;
      if (r.noday && (r.type === 'task' || r.type === 'event')) { const x = { id, title: r.title, time: r.time, dur: r.dur, event: r.type === 'event', rem: r.rem }, t = { id, title: waitName(x), cls: r.cls, due: null, kind: r.kind, created: new Date().toISOString() }; if (r.dur) t.dur = r.dur; if (r.rem != null) t.rem = r.rem; if (hub.dismissed[K(t)]) hops.push({ op: 'undis', k: K(t) }); hops.push({ op: 'add', t }); undoH.push({ op: 'del', id }); undated.push(x); continue; }
      if (r.type === 'task') { const t = { id, title: r.title, cls: r.cls, due: iso(r.date, r.time), kind: r.kind, created: new Date().toISOString() }; if (r.dur) t.dur = r.dur; if (r.rem != null) t.rem = r.rem; if (hub.dismissed[K(t)]) hops.push({ op: 'undis', k: K(t) }); hops.push({ op: 'add', t }); undoH.push({ op: 'del', id }); }
      else if (r.type === 'event') { k = 'event/' + id; v = { title: r.title, date: r.date || today(), time: r.time, dur: r.dur, rep: r.rep }; if (r.rem != null) v.rem = r.rem; }
      else if (r.type === 'run') { k = 'run/' + id; v = { date: r.date, mi: r.mi, sec: r.sec, note: r.note || '' }; }
      else if (r.type === 'lift') { k = 'lift/' + id; v = { date: r.date, name: r.name, sets: r.sets, reps: r.reps, wt: r.wt }; }
      else if (r.type === 'reps') { const t = runs().find(x => x.date === today()); if (t) { k = 'run/' + t.id; const old = A.get(k); v = Object.assign({}, old, { note: [old.note, r.note].filter(Boolean).join('. ') }); undoA[k] = old; } else { k = 'run/' + id; v = { date: today(), mi: null, sec: null, note: r.note }; } }
      else if (r.type === 'save') { const g = goals().find(x => x.target); if (!g) continue; k = 'save/' + g.id + '/' + id; v = { amt: r.amt, date: today() }; }
      if (k) { put[k] = v; if (!(k in undoA)) undoA[k] = null; }
      to = to || r.date || today();
    }
    askDay(undated.slice()); if (hops.length) hub.edit(...hops); if (Object.keys(put).length) A.put(put);
    toast('Added ' + (list.length === 1 ? describe(list[0])[0] : plural(list.length, 'thing')), () => { if (undoH.length) hub.edit(...undoH); if (Object.keys(undoA).length) A.put(undoA); dayDrop(undated); render(); });
    return to;
  }
  function fly(text, day, from) {
    const target = view.querySelector(`.strip [data-day="${day}"]`); if (!target || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const b = target.getBoundingClientRect(); if (b.top > innerHeight || b.left > innerWidth) return;
    const e = document.createElement('div'); e.className = 'fly'; e.textContent = text; document.body.append(e); const x0 = from.left + 20, y0 = from.top + 8, x1 = b.left + 8, y1 = b.top + 14;
    e.style.left = x0 + 'px'; e.style.top = y0 + 'px';
    e.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${(x1 - x0) * .45}px,${(y1 - y0) * .3 - 30}px) scale(.95)`, opacity: 1, offset: .45 }, { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(.35)`, opacity: .2 }], { duration: 1050, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => e.remove();
  }
  let tt; function toast(t, undo) { const b = $('#toast'); b.innerHTML = `<span>${esc(t)}</span>${undo ? '<button>Undo</button>' : ''}`; b.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => b.classList.remove('on'), 6000); if (undo) b.querySelector('button').onclick = () => { undo(); b.classList.remove('on'); }; }

  /* ---------- the mic ---------- */
  function micLook() { const m = $('.mic'); if (!m) return; const s = Voice.state; m.classList.toggle('live', s === 'live'); m.classList.toggle('busy', s === 'busy'); m.setAttribute('aria-label', s === 'live' ? 'Stop and use this' : s === 'busy' ? 'Writing it down' : 'Speak'); m.disabled = s === 'busy'; m.innerHTML = s === 'live' ? '<i class="stop"></i>' : svg('mic'); m.style.removeProperty('--lv'); }
  Voice.watch((s, v) => { if (s === 'level') { const m = $('.mic'); if (m) m.style.setProperty('--lv', v.toFixed(2)); } else micLook(); });
  const micWords = () => [...new Set((DB.ai.words || '').split(/[\n,]/).map(x => x.trim()).filter(Boolean).concat(DB.school.classes.map(c => c.name), ['Ascent', 'PR', 'tempo', 'fartlek', 'strides', '5K']))];
  function dictate() {
    if (Voice.state === 'live') { Voice.stop(); return; } if (Voice.state !== 'off') return;
    Voice.start(micWords(), (text, err) => {
      if (err) { toast(Voice.explain(err)); return; } if (!text) { toast('Nothing was heard'); return; }
      draft = [draft.trim(), text].filter(Boolean).join(' '); const o = $('#omni'); if (o) { o.value = draft; o.focus(); o.setSelectionRange(draft.length, draft.length); o.scrollLeft = o.scrollWidth; } guess();
    });
  }

  /* ---------- the text box with Claude ---------- */
  const when = (d, t) => (d ? ago(d) + (t ? ' ' + ft(t) : '') : '');
  AI.init({ now: wall, A, D, hub, ymd, uid, today, add, at, tasks, events, runs, lifts, goals, gdone, saved, cfg, ch, clock, paces, classesOn, cleared, due, iso, when, REP, ft, fd, onDay, waitName, cash, school: () => DB.school });
  let talk = null; // what the box is showing: { busy } or { lines, said, undo } or { lines, said, ask }
  const DEV = (() => { let d = localStorage.getItem('asc.dev'); if (!d) { d = uid(); localStorage.setItem('asc.dev', d); } return d; })(), month = () => 'aiuse/' + today().slice(0, 7) + '/';
  const spent = () => A.list(month()).reduce((a, x) => a + (x.usd || 0), 0), asked = () => A.list(month()).reduce((a, x) => a + (x.n || 0), 0);
  const spend = (usd) => { const k = month() + DEV, o = A.get(k) || { usd: 0, n: 0 }; return { [k]: { usd: Math.round((o.usd + usd) * 1e6) / 1e6, n: o.n + 1 } }; };
  function card() {
    if (!talk) return ''; if (talk.busy) return '<div class="ai"><p class="dim think">Working on it</p></div>';
    const l = talk.lines || [];
    return `<div class="ai">${talk.said ? `<p>${esc(talk.said)}</p>` : ''}${talk.ask ? `<p>${l.length > 1 ? 'Make these ' + l.length + ' changes?' : 'Do this?'}</p>` : ''}${l.length ? `<ul>${l.map(x => `<li><span class="dim">${esc(x[0])}</span> <b>${esc(x[1])}</b>${x[2].filter(Boolean).length ? ` <small>${esc(x[2].filter(Boolean).join(' · '))}</small>` : ''}</li>`).join('')}</ul>` : ''}${talk.school ? '<p class="dim sm">Changed in Ascent only. Classroom still shows the original.</p>' : ''}<div class="row">${talk.ask ? '<button class="btn tiny main" data-act="ai-yes">Do it</button><button class="btn tiny" data-act="ai-x">Cancel</button>' : `${talk.undo ? '<button class="btn tiny" data-act="ai-undo">Undo</button>' : ''}<button class="btn tiny" data-act="ai-x">Close</button>`}</div></div>`;
  }
  const story = (l) => l.map(x => x[0] + ' ' + x[1] + (x[2].filter(Boolean).length ? ' (' + x[2].filter(Boolean).join(', ') + ')' : '')).join('; ');
  function apply(r, box) {
    const st = r.st, undo = AI.undoOf(st), g0 = st.money, was = g0 && saved(g0) >= g0.target;
    const undated = st.undated || []; askDay(undated.slice());
    if (st.ops.length) hub.edit(...st.ops); if (Object.keys(st.d).length) D.put(st.d); if (Object.keys(st.a).length) A.put(st.a);
    const any = st.ops.length || Object.keys(st.a).length || Object.keys(st.d).length;
    talk = { lines: st.lines, said: r.said, school: st.school, undo: any ? () => { if (undo.ops.length) hub.edit(...undo.ops); if (Object.keys(undo.d).length) D.put(undo.d); if (Object.keys(undo.a).length) A.put(undo.a); dayDrop(undated); AI.remember('Undo that', 'Undid it: ' + story(st.lines)); } : null };
    AI.remember(r.text, [story(st.lines), r.said].filter(Boolean).join('. '));
    for (const x of st.after) { if (x[0] === 'sky') { localStorage.setItem('asc.sky', x[1]); paint(); } else { if (x[2]) { cursor = x[2]; sub.plan = 'week'; } go(x[1]); } }
    render(); if (tab !== 'today' && any) toast(plural(st.lines.length, 'change') + ' made', talk.undo); if (box && st.fly && st.lines.length === 1) fly(st.lines[0][1], st.fly, box);
    if (st.party) party(st.party); else if (g0 && !was && !gdone(g0) && saved(g0) >= g0.target) ACT.goal({ id: g0.id });
  }
  /* no Claude right now: plain adds still work, but a change or question must not turn into a new item */
  const plain = (t) => !/^(?:please |can you |could you )?(?:move|change|delete|remove|cancel|resched|push|switch|make|set|rename|mark|undo|skip|fix|edit|update|clear|show|open|what|when|how|which|who|why|is|are|do i|did i|am i|actually|plan|finish|done|turned)\b|\?\s*$/i.test(t.trim());
  async function send(box) {
    const text = draft.trim(); if (!text || (talk && talk.busy)) return; if (text.length > 2000) { talk = { said: 'That is too long. Try it in smaller pieces.' }; guess(); return; }
    talk = { busy: true }; guess();
    try {
      if (spent() >= DB.ai.cap) throw Object.assign(new Error('cap'), { code: 'cap' }); AI.spent = 0;
      const r = await AI.ask(text); r.text = text; A.put(spend(r.usd)); if (draft.trim() === text) { draft = ''; const o = $('#omni'); if (o) o.value = ''; }
      if (r.sure || !r.st.lines.length) apply(r, box); else { talk = { ask: true, lines: r.st.lines, said: r.said, school: r.st.school, r }; render(); }
    } catch (e) {
      if (AI.spent) A.put(spend(AI.spent)); const l = !e.code || e.code === 'refused' || e.code === 'long' || !plain(text) ? [] : Parse.all(text, ctx(), wall()); talk = { said: AI.explain(e) + (l.length ? ' This was added the basic way, so check it.' : e.code === 'refused' ? '' : ' Your text is still in the box.') }; if (!e.code) console.error(e);
      if (l.length) { draft = ''; const o = $('#omni'); if (o) o.value = ''; commit(l); } render();
    }
  }

  /* ---------- sheets ---------- */
  const sheet = $('#sheet'); let onSave = null;
  /* every pop-up gets a bar with its title and a close button that stays put while the rest scrolls. Run pages bring their own (bare). */
  function openSheet(html, save, bare) {
    sheet.classList.remove('runpage'); delete sheet.dataset.run; sheet.innerHTML = html; onSave = save || null;
    if (!bare) {
      const bar = document.createElement('div'), h = sheet.querySelector('h2'); bar.className = 'sbar'; bar.innerHTML = '<button type="button" class="sx" data-act="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>'; if (h) bar.prepend(h); sheet.prepend(bar);
      const f = sheet.querySelector('.sbar + form input, .sbar + form select'); if (f) f.autofocus = true; else { bar.tabIndex = -1; bar.autofocus = true; } // otherwise the phone outlines the first row
      if (!sheet.open) sheet.scrollTop = 0;
    }
    if (!sheet.open) sheet.showModal();
  }
  const F = (l, n, v, a) => `<label>${l}<input name="${n}" value="${esc(v == null ? '' : v)}" ${a || ''}></label>`;
  /* a date or time that may be empty. iPhones draw an empty one as today or right now, so the box only appears once there is something in it. */
  const P = (l, n, v, type) => `<div class="pk${v ? ' has' : ''}"><div class="pkl"><span>${l}</span><button type="button" data-act="pk-clear" aria-label="Clear ${l.toLowerCase()}">Clear</button></div><input type="${type}" name="${n}" aria-label="${l}" value="${esc(v || '')}"><button type="button" class="pkset" data-act="pk-set"><span class="dim">No ${type}</span><b>Set ${type}</b></button></div>`;
  const foot = (del) => `<div class="row"><button class="btn main">Save</button><button type="button" class="btn" data-act="close">Cancel</button>${del ? `<button type="button" class="btn danger" style="margin-left:auto" data-act="sheet-del">Delete</button>` : ''}</div>`;
  let onDel = null;
  function taskSheet(id) {
    const t = hub.tasks.find(x => x.id === id); if (!t) return; let [d, tm] = due(t.due), name = t.title; const held = d ? null : / \((\d{1,2})(?::(\d\d))? ([AP])M\)$/.exec(name); if (held) { name = name.slice(0, held.index); tm = String(held[1] % 12 + (held[3] === 'P' ? 12 : 0)).padStart(2, '0') + ':' + (held[2] || '00'); } // a time waiting for its day is kept in the name
    onDel = () => { hub.edit({ op: 'del', id }); toast('Deleted', () => hub.edit({ op: 'add', t })); };
    openSheet(`<form data-form="sheet"><h2>Edit task</h2>${F('Name', 'title', name, 'required')}<label>Class<select name="cls"><option value="">Personal</option>${DB.school.classes.map(c => `<option${c.name === t.cls ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label><div class="two">${P('Day', 'date', d, 'date')}${P('Time', 'time', tm, 'time')}</div>${Notify.field(t.rem)}${foot(1)}</form>`, (f) => {
      const late = f.time && !f.date ? ' (' + ft(f.time) + ')' : '', next = { id, title: f.title.endsWith(late) ? f.title : f.title + late, cls: f.cls || null, due: iso(f.date, f.time), rem: Notify.given(f, t.rem) }, o = [{ op: 'upd', t: next }]; if (hub.dismissed[K(t)]) { o.push({ op: 'undis', k: K(t) }, { op: 'dis', k: K(next), v: Object.assign({}, hub.dismissed[K(t)], { cls: next.cls, title: next.title }) }); }
      if (f.cls && f.cls !== t.cls) { const w = f.title.toLowerCase().split(/\W+/).filter(x => x.length > 3)[0]; if (w && !/^(read|study|finish|homework|test|quiz|essay|project|worksheet)$/.test(w)) o.push({ op: 'alias', w, cls: f.cls }); } hub.edit(...o);
    });
  }
  function eventSheet(id, date) {
    const e = id ? A.get('event/' + id) : { title: '', date, time: '', dur: '' }; if (!e) return; const k = 'event/' + (id || uid());
    onDel = () => { A.put({ [k]: null }); toast('Deleted', () => A.put({ [k]: e })); };
    openSheet(`<form data-form="sheet"><h2>${id ? 'Edit' : 'Add to ' + ago(date)}</h2>${id ? '' : `<label>What<input name="title" required autocomplete="off" placeholder="chem test at 9am, practice at 3:30"></label><p class="dim sm">Type it like you would on Today.</p>`}${id ? F('Name', 'title', e.title, 'required') + `<div class="two">${F(e.rep ? 'Starts' : 'Day', 'date', e.date, 'type="date" required')}${P('Time', 'time', e.time, 'time')}</div>${F('Minutes', 'dur', e.dur, 'inputmode="numeric"')}${Notify.field(e.rem)}<label>Notes<textarea name="note" rows="2">${esc(e.note)}</textarea></label>` : ''}${e.rep ? `<p class="dim sm">Repeats ${REP(e.rep)}. <button type="button" class="btn tiny" data-act="skip" data-id="${id}" data-date="${date}">Skip just ${fd(date, { month: 'short', day: 'numeric' })}</button></p>` : ''}${foot(id)}</form>`, (f) => {
      if (id) A.put({ [k]: Object.assign({}, e, { title: f.title, date: f.date, time: f.time || null, dur: +f.dur || null, rem: Notify.given(f, e.rem), note: f.note.trim() }) });
      else commit(Parse.all(f.title, ctx(), wall()).map(r => ('title' in r && !r.rep ? Object.assign(r, { date, noday: false }) : r)));
    });
  }
  /* one run: what the workout was, every rep, mile splits */
  let runPage = 'main', mainAt = 0;
  /* where a run without GPS happened: the usual streets of its named route, or a pin on its place. Extra places live in private data as cfg/venues: [{ n, lat, lon }] */
  const venues = () => ((DB.map && DB.map.places) || []).concat(cfg('venues', []));
  /* the course a race was on. Private data: cfg/courses { id: { n, s, l: packed line, lap } }, and run.course = id */
  const courseOf = (r) => (!r.rt && r.course && cfg('courses', {})[r.course]) || null;
  function placeOf(r) {
    if (r.rt) return null; const c = courseOf(r), m = r.race && r.race.m;
    if (c) { const laps = c.lap && m ? Math.round(m / 400) : 0; return { name: esc(c.n), line: true, real: true, lap: !!c.lap, say: esc(c.lap ? (laps ? laps + (laps === 1 ? ' lap' : ' laps') + (/relay/i.test((r.race || {}).e || '') ? ', your leg' : '') : 'Track') : c.s + (m && m < 4900 ? '. You raced a ' + m / 1000 + 'K on part of it' : '')), P: RunMap.unpack(c.l).map(p => [p[0], p[1], null]) }; }
    const t = DB.map && (r.on || []).map(i => DB.map.routes.find(q => q.id === i)).find(Boolean);
    if (t) return { name: esc(t.name), line: true, P: t.l.flatMap(l => RunMap.unpack(l).map((p, i) => [p[0], p[1], null, i === 0])) };
    const v = r.at && venues().find(p => p.n === r.at); return v ? { name: esc(v.n), P: [[v.lat, v.lon, null]] } : null;
  }
  function runView(id, again, view) {
    const r0 = A.get('run/' + id); if (!r0) return; const r = Object.assign({}, r0, { id }), w = r.w || {}, S = w.s || [], q = kindOf(r), pace = (m, s) => m > 40 && s ? clock(s / (m / 1609.344)) + ' /mi' : '', len = (m) => m >= 1200 ? (m / 1609.344).toFixed(2) + ' mi' : m + ' m', reps = S.filter(x => x[0] === 1), spots = routesOf(r).map(i => DB.map.routes.find(t => t.id === i).name).concat(wayOf(r) || []); let n = 0;
    const same = {}; reps.forEach(x => (same[x[3]] = same[x[3]] || []).push(x[2])); const avgs = Object.keys(same).filter(k => same[k].length > 1).map(k => `${esc(k)} average ${clock(same[k].reduce((a, b) => a + b, 0) / same[k].length)}`);
    const row = (a, b, c, d) => `<tr class="${d || ''}"><td>${a}</td><td class="num">${b}</td><td class="num">${c}</td></tr>`;
    const seg = S.map(x => x[0] === 1 ? row(`<b>${++n}</b> ${esc(x[3])}${/min$|progression/.test(x[3]) ? ` <small class="dim">${len(x[1])}</small>` : ''}`, clock(x[2]), pace(x[1], x[2]), 'rep') : x[0] === 4 ? row(`${esc(x[3])} <small class="dim">${x[1]} m</small>${x[4] ? `<small class="onoff">100 m fast at ${clock(x[4])}, 100 m easy at ${clock(x[5])} /mi</small>` : ''}`, clock(x[2]), '', 'sc') : x[0] === 2 ? row('Recovery' + (x[1] > 40 ? ` <small>jog ${len(x[1])}</small>` : ''), clock(x[2]), '', 'rest') : row(x[0] ? 'Cool-down' : 'Warm-up', len(x[1]), pace(x[1], x[2]), 'rest'));
    const D = RunDetail.of(r, id), at = again ? sheet.scrollTop : 0; if (view) runPage = view; else if (!again) runPage = 'main';
    openSheet(RunDetail.page({ id: esc(id), r, D, place: placeOf(r), view: runPage, unpack: RunMap.unpack, title: esc(q.name), sub: esc([spots.join(' and ') || r.at || '', q.side, fd(r.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })].filter(Boolean).join(' · ')), note: r.note ? esc(r.note) : '', from: r.log ? (r.src === 'log' ? 'From your practice log, day ' + r.log + '. No watch data.' : 'From your practice log, day ' + r.log + '.') : '', reps: seg.filter((_, i) => S[i][0] === 1 || S[i][0] === 4).slice(0, 6).join(''), all: seg.join(''), avgs }), null, true);
    sheet.classList.add('runpage'); sheet.dataset.run = id; sheet.scrollTop = at; RunDetail.bind(sheet);
    if (!again) { const had = JSON.stringify(D); RunDetail.get(r, id).then(() => { if (sheet.open && sheet.dataset.run === id && JSON.stringify(RunDetail.of(r, id)) !== had) runView(id, true); }); }
  }
  /* moving between the run page and its Show more pages */
  function runGo(v, k) { const id = sheet.dataset.run; if (!id) return; if (runPage === 'main') mainAt = sheet.scrollTop; if (k) RunDetail.paint(k); runView(id, true, v); sheet.scrollTop = v === 'main' ? mainAt : 0; if (k) { const g = sheet.querySelector(`.gr[data-k="${k}"]`), top = sheet.querySelector('.rtop'); if (g) sheet.scrollTop += g.getBoundingClientRect().top - sheet.getBoundingClientRect().top - (top ? top.offsetHeight : 0) - 60; } }
  sheet.addEventListener('cancel', (e) => { if (sheet.dataset.run && runPage !== 'main') { e.preventDefault(); runGo('main'); } });
  /* new runs come without weather, so look up the temperature for that hour: at the route if there is one, else where he is */
  const looked = {};
  async function temps() {
    if (DB.state === 'off') return; const L = runs().filter(r => r.f == null && r.start && !looked[r.id] && (r.auto || r.rt) && Date.now() - Date.parse(r.start) < 80 * 864e5 && Date.now() - Date.parse(r.start) > 0 && !/^h/.test(r.id)).slice(0, 5);
    for (const r of L) {
      looked[r.id] = 1; if (!r.rt && !geo.on && !/^America\/(Ind|New_York|Kentucky|Detroit)/.test(devZone())) continue; const p = r.rt ? RunMap.unpack(r.rt)[0] : geo.on ? [geo.lat, geo.lon] : [INDY.lat, INDY.lon], day = (n) => new Date(Date.parse(r.start) + n * 864e5).toISOString().slice(0, 10);
      try { const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p[0]}&longitude=${p[1]}&hourly=temperature_2m&temperature_unit=fahrenheit&timeformat=unixtime&start_date=${day(0)}&end_date=${day(0)}`)).json(), t = Date.parse(r.start) / 1000 + (r.sec || 0) / 2, H = j.hourly; let n = -1; H.time.forEach((x, i) => { if (H.temperature_2m[i] != null && (n < 0 || Math.abs(x - t) < Math.abs(H.time[n] - t))) n = i; });
        const k = 'run/' + r.id, v = A.get(k); if (n >= 0 && Math.abs(H.time[n] - t) < 5400 && v && v.f == null) A.put({ [k]: Object.assign({}, v, { f: Math.round(H.temperature_2m[n]), fe: 1 }) }); } catch (e) { }
    }
  }
  function runSheet(id, kind) {
    const r = id ? A.get('run/' + id) : { date: today(), mi: '', sec: null, note: '', kind }; if (!r) return; const k = 'run/' + (id || uid()); onDel = () => { A.put({ [k]: null }); pickRun = null; toast('Deleted', () => A.put({ [k]: r })); };
    openSheet(`<form data-form="sheet"><h2>${id ? 'Edit run' : 'Log a run'}</h2>${F('Day', 'date', r.date, 'type="date" required')}<div class="two">${F('Miles', 'mi', r.mi, 'inputmode="decimal"')}${F('Time', 'time', r.sec ? clock(r.sec) : '', 'placeholder="38:20" pattern="\\d{1,3}(:\\d{2}){1,2}" title="Like 38:20 or 1:20:04"')}</div>${F('Workout', 'wt', wtag(r), 'placeholder="6 x 400 m, then 2 x 200 m"')}<label>Label<select name="kind"><option value="">Automatic</option>${Object.keys(KINDS).map(k => `<option value="${k}"${r.kind === k ? ' selected' : ''}>${KINDS[k]}</option>`).join('')}</select></label>${r.rt ? '' : `<label>Place<select name="at"><option value="">Not set</option>${[...new Set(venues().map(p => p.n).concat(r.at || []))].map(n => `<option${r.at === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`}<label>Notes<textarea name="note" rows="3" placeholder="6 x 400, legs felt heavy">${esc(r.note)}</textarea></label>${foot(id)}</form>`, (f) => A.put({ [k]: Object.assign({}, r, { date: f.date, mi: parseFloat(f.mi) || null, sec: f.time ? Parse.secs(f.time) : null, note: f.note.trim(), slow: undefined }, f.at || r.at ? { at: 'at' in f ? f.at || undefined : r.at, course: 'at' in f && (f.at || '') !== (r.at || '') ? undefined : r.course } : {}, f.kind || r.kind ? { kind: f.kind || null } : {}, f.wt.trim() || r.w ? { w: Object.assign({}, r.w, { t: f.wt.trim() }) } : {}) }));
  }
  function settings() {
    const on = PrivateData.hasKey(), d = cfg('day'), S = DB.school;
    openSheet(`<div class="stack"><h2>Settings</h2>${on ? `<p>${DB.state === 'err' ? esc(PrivateData.explain(DB.error)) : 'Connected. Everything personal stays in your private repo.'}</p><p class="dim sm">School data last refreshed ${S.generated ? new Date(S.generated).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never'}.</p><div class="row"><button class="btn" data-act="pull">Sync now</button><button class="btn" data-act="link">Copy setup link</button><button class="btn danger" data-act="off">Disconnect</button></div><p class="dim sm">The setup link connects your other devices. It contains your key, so only send it to yourself.</p>` : keyForm()}
      ${on ? `<div class="stack"><h3>Claude in the text box</h3>${DB.ai.key ? `<p class="dim sm">On. This month: ${plural(asked(), 'request')}, about ${spent() < .01 && spent() > 0 ? 'under $0.01' : '$' + spent().toFixed(2)} of $${DB.ai.cap}. What you type and the matching items go to Anthropic. Grades only go when you ask about them.</p>` : '<p class="dim sm">Off. The box still handles basic adds.</p>'}<form data-form="aikey"><label>${DB.ai.key ? 'Replace the key' : 'Claude API key'}<input name="aikey" id="aikey" type="password" autocomplete="off" placeholder="sk-ant-"></label><div class="two">${F('Monthly limit in dollars', 'cap', DB.ai.cap, 'inputmode="decimal"')}</div><div class="row"><button class="btn">Save</button>${DB.ai.key ? '<button type="button" class="btn danger" data-act="ai-off">Turn off</button>' : ''}</div><p class="sm" id="aimsg" role="status"></p></form></div>` : ''}
      ${on ? `<form data-form="groq" class="stack"><h3>Microphone</h3><p class="dim sm">${DB.ai.groq ? 'On, using Groq like your Dictate app. Your recording, class names and custom words go to Groq.' : 'Using your browser\'s basic dictation. Add your Groq key to use the same speech engine as Dictate.'}</p><label>${DB.ai.groq ? 'Replace the Groq key' : 'Groq API key'}<input name="groq" id="groqkey" type="password" autocomplete="off" placeholder="gsk_"></label><label>Custom words, one per line<textarea name="words" rows="3" autocapitalize="off" spellcheck="false">${esc(DB.ai.words)}</textarea></label><div class="row"><button class="btn">Save</button>${DB.ai.groq ? '<button type="button" class="btn danger" data-act="groq-off">Turn off</button>' : ''}</div><p class="sm" id="groqmsg" role="status"></p></form>` : ''}
      ${on ? Notify.panel() : ''}
      ${on ? '<div class="stack"><h3>Runs from Apple Watch</h3>' + (/iPhone/.test(navigator.userAgent) ? '<p class="dim sm">With the Ascent Sync app installed, tap this once. It hands the app this device\'s key.</p><div class="row"><button type="button" class="btn" data-act="app-link">Connect Ascent Sync</button></div>' : '') + '<p class="dim sm">The Ascent Runs shortcut asks for this device\'s key once. Only paste it there.</p><div class="row"><button type="button" class="btn" data-act="copy-key">Copy key for the shortcut</button></div></div>' : ''}
      <div class="stack"><h3>Weather and time</h3><p class="dim sm">${geo.on ? `Following your location${geo.tz ? ', ' + esc(geo.tz.split('/').pop().replace(/_/g, ' ')) + ' time' : ''}.` : 'Showing Indianapolis weather and this device\'s clock.'} Your rough location goes to Open-Meteo for the forecast, the weather at your nearest airports is looked up by their codes, and your location stays on this device otherwise.</p><div class="row">${geo.on ? '<button type="button" class="btn" data-act="geo-on">Update now</button><button type="button" class="btn" data-act="geo-off">Use Indianapolis</button>' : '<button type="button" class="btn" data-act="geo-on">Use current location</button>'}</div><p class="sm" id="geomsg" role="status"></p></div>
      <form data-form="prefs" class="stack">${F('Your name', 'name', cfg('name'))}<label>What school day is today?<select name="day"><option value="">Not set</option>${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option value="${n}"${d && d.date === today() && d.n === n ? ' selected' : ''}>Day ${n}</option>`).join('')}</select></label><p class="dim sm">${d ? `Last set: Day ${d.n} on ${fd(d.date)}. ` : ''}Set it once and the next few school days are worked out. Reset it after a snow day or break.</p><label>Sky<select name="sky">${[['', 'Real time and weather'], ['dawn', 'Dawn'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night'], ['storm', 'Rain'], ['snow', 'Snow']].map(x => `<option value="${x[0]}"${(localStorage.getItem('asc.sky') || '') === x[0] ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label><div class="row"><button class="btn main">Save</button><button type="button" class="btn" data-act="close">Close</button></div></form></div>`);
  }

  /* ---------- GPX files ---------- */
  function readGpx(text) {
    const x = new DOMParser().parseFromString(text, 'application/xml'); let d = 0, mile = 0, last = null; const pts = [], splits = [];
    const R = (a) => a * Math.PI / 180, dist = (a, b) => { const h = Math.sin(R(b[0] - a[0]) / 2) ** 2 + Math.cos(R(a[0])) * Math.cos(R(b[0])) * Math.sin(R(b[1] - a[1]) / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
    [...x.getElementsByTagNameNS('*', 'trkpt')].forEach(p => { const t = p.getElementsByTagNameNS('*', 'time')[0], q = [+p.getAttribute('lat'), +p.getAttribute('lon'), t ? Date.parse(t.textContent) : null]; if (!isFinite(q[0]) || !isFinite(q[1])) return; if (last) { d += dist(last, q); while (q[2] && d / 1609.34 >= splits.length + 1) { splits.push(Math.round((q[2] - (mile || pts[0][2])) / 1000)); mile = q[2]; } } last = q; pts.push(q); });
    if (pts.length < 2) return null; const n = Math.max(1, Math.ceil(pts.length / 300)), rt = pts.filter((_, i) => i % n === 0 || i === pts.length - 1).map(q => [+q[0].toFixed(5), +q[1].toFixed(5)]), a = pts[0][2], b = last[2];
    return { date: ymd(a ? new Date(a) : new Date()), mi: Math.round(d / 16.0934) / 100, sec: a && b ? Math.round((b - a) / 1000) : null, note: '', rt, splits, start: a };
  }
  $('#gpx').addEventListener('change', async (e) => {
    const put = {}; let bad = 0, first = null; const have = everyRun();
    for (const f of [...e.target.files]) { let r = null; try { r = readGpx(await f.text()); } catch (x) {} if (!r) { bad++; continue; } if (have.some(h => h.start && h.start === r.start)) continue; const twin = have.find(h => !h.rt && h.date === r.date && h.mi && Math.abs(h.mi - r.mi) < .35), id = twin ? twin.id : uid(); if (twin) r.note = twin.note; put['run/' + id] = r; first = first || id; }
    e.target.value = ''; const n = Object.keys(put).length; if (n) { pickRun = first; A.put(put); } toast(n ? plural(n, 'run') + ' imported' : bad ? 'No GPS route found in that file' : 'Already imported');
  });

  /* ---------- clicks ---------- */
  const study = (b) => ({ type: 'event', title: 'Study: ' + b.t, date: studyDay(b.s), time: '19:00', dur: 45, rep: null });
  const ACT = {
    go: (b) => go(b.v), sub: (b) => { sub[b.n] = b.v; render(true); }, settings, close: () => sheet.close(),
    day: (b) => { cursor = b.day; sub.plan = 'week'; go('plan'); }, move: (b) => { const n = +b.n; if (!n) cursor = today(); else if (sub.plan === 'week') cursor = add(cursor, 7 * n); else { const c = at(cursor); cursor = ymd(new Date(c.getFullYear(), c.getMonth() + n, 1)); } render(true); },
    tick(b) { const k = b.k, was = hub.dismissed[k]; if (was) { hub.edit({ op: 'undis', k }); toast('Brought back', () => hub.edit({ op: 'dis', k, v: was })); return; } const i = k.indexOf('|'), cls = k.slice(0, i); hub.edit({ op: 'dis', k, v: { at: new Date().toISOString(), note: null, cls: cls === 'Personal' ? null : cls, title: k.slice(i + 1) } }); toast('Done', () => hub.edit({ op: 'undis', k })); },
    'edit-task': (b) => taskSheet(b.id), 'edit-event': (b) => eventSheet(b.id, b.date), new: (b) => eventSheet(null, b.day), 'edit-run': (b) => runSheet(b.id), 'new-run': () => runSheet(null), pal: () => palSheet(), 'pal-new': () => runSheet(null, 'with'), 'pal-yes': (b) => { const k = 'run/' + b.id; A.put({ [k]: Object.assign({}, A.get(k), { kind: 'with', slow: undefined }) }); palSheet(); }, 'pal-no': (b) => { const k = 'run/' + b.id, r = A.get(k); A.put({ [k]: null }); palSheet(); toast('Left out', () => A.put({ [k]: r })); },
    'sheet-del': () => { sheet.close(); onDel && onDel(); }, skip: (b) => { const k = 'event/' + b.id, e = A.get(k); A.put({ [k]: Object.assign({}, e, { skip: (e.skip || []).concat(b.date) }) }); sheet.close(); toast('Skipped', () => A.put({ [k]: e })); },
    'ai-yes': () => { const r = talk && talk.r; if (r) apply(r); }, 'ai-x': () => { if (talk && talk.ask) AI.remember(talk.r.text, 'He cancelled it. Nothing changed.'); talk = null; guess(); }, 'ai-undo': () => { const u = talk && talk.undo; talk = { said: 'Undone.' }; if (u) u(); render(); },
    'push-on': async () => { const m = $('#pushmsg'); m.textContent = 'Turning on'; try { const r = await Notify.on(); settings(); if (r === 'on') $('#pushmsg').textContent = 'On. Send a test to check.'; } catch (e) { m.textContent = 'That didn\'t work. Check the connection and try again.'; } },
    'push-off': async () => { await Notify.off(); settings(); },
    'push-test': async () => { const m = $('#pushmsg'); m.textContent = 'Sending'; try { m.textContent = (await Notify.test()) ? 'Sent. It should show up in a few seconds.' : 'The test did not go through. Turn notifications off and on again here.'; } catch (e) { m.textContent = 'The sender can\'t be reached right now.'; } },
    'pk-set': (_, b) => { const p = b.closest('.pk'), i = p.querySelector('input'), h = wall(); i.value = i.type === 'date' ? today() : String(Math.min(23, h.getHours() + 1)).padStart(2, '0') + ':00'; p.classList.add('has'); i.focus({ preventScroll: true }); try { i.showPicker(); } catch (e) { } },
    'pk-clear': (_, b) => { const p = b.closest('.pk'); p.querySelector('input').value = ''; p.classList.remove('has'); p.querySelector('.pkset').focus({ preventScroll: true }); },
    'day-today': (b) => setDay(b.id, today()), 'day-none': (b) => setDay(b.id, null),
    'day-pick': (b) => { if (!dayAsk) return; clearTimeout(dayTimer); dayAsk.pick = b.id; dayAsk.val = add(today(), 1); guess(); const i = $('#dayin'); if (i) { i.focus({ preventScroll: true }); try { i.showPicker(); } catch (e) { } } },
    'day-set': (b) => { const i = $('#dayin'), v = (i && i.value) || ''; if (!v) { toast('Choose a date first'); return; } setDay(b.id, v); },
    'app-link': () => { try { localStorage.setItem('asc.app', '1'); } catch (e) { } location.href = 'ascentsync://connect?key=' + encodeURIComponent(PrivateData.key()); },
    'copy-key': async () => { try { await navigator.clipboard.writeText(PrivateData.key()); toast('Copied'); } catch (e) { toast('Couldn\'t copy'); } },
    'geo-on': async () => { const m = $('#geomsg'); m.textContent = 'Finding location'; try { const p = await locate(0); keepGeo(Object.assign({}, geo, p, { on: true })); const ok = await weather(true); settings(); render(true); $('#geomsg').textContent = ok ? 'Updated.' : 'Location found, but the weather didn\'t load. It will try again.'; } catch (e) { m.textContent = e.code === 1 ? 'Location is blocked. Allow it for this site in your browser settings, then try again.' : 'Location not found. Check that location is on for your browser and try again.'; } },
    'geo-off': async () => { keepGeo({}); sky.away = false; sky.temp = sky.code = sky.wet = null; await weather(true); settings(); render(true); },
    'groq-off': async () => { try { await DB.saveAi({ groq: null }); settings(); render(); } catch (e) { $('#groqmsg').textContent = PrivateData.explain(e); } },
    'ai-off': async () => { try { await DB.saveAi({ key: null }); settings(); render(); } catch (e) { $('#aimsg').textContent = PrivateData.explain(e); } },
    fix: (b) => { const k = 'fix/' + b.k, f = A.get(k), t = DB.school.assignments.find(x => K(x) === b.k); if (!f || !t) return; const n = Object.assign({}, f, { base: t.due || null }); if (b.v === 'theirs') { delete n.date; delete n.time; } A.put({ [k]: n }); toast(b.v === 'theirs' ? 'Using your teacher\'s date' : 'Kept the current date', () => A.put({ [k]: f })); },
    study: (b) => commit([study(b)]), hide: (b) => A.put({ ['hide/' + b.id]: true }), run: (b) => { const same = pickRun === b.id; if (tab !== 'train') { go('train'); } pickRun = same ? null : b.id; render(true); scrollTo({ top: 0, behavior: 'smooth' }); }, import: () => $('#gpx').click(), 'see-run': (b) => runView(b.id), rp: (b) => runGo(b.v, b.k), spot: (b) => { const [k, v] = b.v.split(':'), same = spot && spot[k] === v; spot = same ? null : { [k]: v }; pickRun = null; sub.map = 'flat'; render(true); }, 'spot-off': () => { spot = null; render(true); }, 'spot-all': () => { spot.all = true; render(true); }, zoom: (b) => RunMap.zoom(+b.v), onmap: (b) => { sheet.close(); sub.train = 'map'; sub.map = 'flat'; spot = null; pickRun = b.id; tab === 'train' ? render(true) : go('train'); scrollTo({ top: 0 }); },
    del: (b) => { const v = A.get(b.k); A.put({ [b.k]: null }); toast('Deleted', () => A.put({ [b.k]: v })); },
    ans: (b) => { const k = b.day + '/' + b.id; D.put({ [k]: D.get(k) === b.v ? null : b.v }); },
    ansall: (b) => { const v = hres(b.day, ch().group.id) === 'kept' ? null : 'kept'; D.put(Object.fromEntries(ch().group.items.map(f => [b.day + '/' + f[0], v]))); },
    food: (b) => { const k = b.day + '/' + b.id, o = { [k]: D.get(k) === 'slip' ? 'kept' : 'slip' }; ch().group.items.forEach(f => { if (f[0] !== b.id && !hv(b.day, f[0])) o[b.day + '/' + f[0]] = 'kept'; }); D.put(o); },
    hday: (b) => { pickDay = b.day; render(true); },
    goal: (b) => { const g = goals().find(x => x.id === b.id), on = !gdone(g); if (g.shared) D.put({ ['goal/' + g.id]: on }); else A.put({ ['goal/' + g.id]: Object.assign({}, A.get('goal/' + g.id), { done: on }) }); if (on) party(g); },
    'new-goal': () => openSheet(`<form data-form="sheet"><h2>Add a goal</h2>${F('Goal', 'name', '', 'required')}${F('Dollar target, if it is a savings goal', 'target', '', 'inputmode="decimal"')}${foot()}</form>`, (f) => A.put({ ['goal/' + uid()]: { name: f.name, target: parseFloat(f.target.replace(/[$,]/g, '')) || null } })),
    prs: () => { const p = cfg('prs', []); openSheet(`<form data-form="sheet"><h2>PRs</h2>${p.map((x, i) => F(x.name, 'p' + i, clock(x.sec), 'pattern="\\d{1,3}(:\\d{2}){1,2}" required')).join('')}${foot()}</form>`, (f) => A.put({ 'cfg/prs': p.map((x, i) => Object.assign({}, x, { sec: Parse.secs(f['p' + i]) })) })); },
    pull: async () => { await DB.sync(); settings(); }, link: async () => { try { await navigator.clipboard.writeText(PrivateData.setupLink()); toast('Copied. Only send it to yourself.'); } catch (e) { toast('Your browser blocked copying'); } },
    off: () => { if (!confirm('Disconnect this device? This also signs out Study Hub and Dry January here, and clears Ascent\'s saved copy.')) return; PrivateData.disconnect(); DB.wipeLocal(); location.reload(); },
    mic(b, el) { if (DB.ai.groq && Voice.can()) { dictate(); return; } const r = new webkitSpeechRecognition(); r.lang = 'en-US'; r.interimResults = true; el.classList.add('live'); r.onresult = (e) => { draft = [...e.results].map(x => x[0].transcript).join(''); const o = $('#omni'); if (o) o.value = draft; guess(); }; r.onerror = () => toast('Nothing was heard'); r.onend = () => { const m = $('.mic'); if (m) m.classList.remove('live'); }; r.start(); }
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) ACT[b.dataset.act](b.dataset, b); else if (e.target === sheet) sheet.close(); });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'omni') { draft = e.target.value; guess(); }
    const w = e.target.dataset.what; if (w) { what[w] = w === 'cls' ? e.target.value : +e.target.value; if (w === 'cls') { e.target.blur(); render(true); } else { const t = document.createElement('div'); t.innerHTML = whatIf(); ['wv', 'wt', 'wr'].forEach(i => { $('#' + i).innerHTML = $('#' + i, t).innerHTML; }); } }
  });
  document.addEventListener('change', (e) => { if ('journal' in e.target.dataset) { A.put({ ['journal/' + today()]: e.target.value.trim() || null }); toast('Saved'); } });
  sheet.addEventListener('change', (e) => { const f = e.target.closest('form[data-form=notify]'); if (f) Notify.change(f); });
  sheet.addEventListener('input', (e) => { const p = e.target.closest('.pk'); if (p && !e.target.value && !e.target.validity.badInput && e.target !== document.activeElement) p.classList.remove('has'); });
  sheet.addEventListener('focusout', (e) => { const p = e.target.matches('.pk input') && e.target.closest('.pk'); if (p && !e.target.value && !e.target.validity.badInput) p.classList.remove('has'); }); // cleared from the phone's own picker
  document.addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, kind = f.dataset.form, v = Object.fromEntries(new FormData(f));
    if (kind === 'omni' && DB.ai.key) { send(f.getBoundingClientRect()); return; }
    if (kind === 'groq') { const m = $('#groqmsg'), k = v.groq.trim(), o = { words: v.words.trim().slice(0, 2000) }; if (k && !/^gsk_\w{20,}$/.test(k)) { m.textContent = 'That does not look like a Groq key. It starts with gsk_.'; return; } if (k) o.groq = k; m.textContent = 'Saving'; try { await DB.saveAi(o); settings(); render(); toast('Saved'); } catch (x) { m.textContent = PrivateData.explain(x); } return; }
    if (kind === 'aikey') { const m = $('#aimsg'), k = v.aikey.trim(), cap = parseFloat(v.cap), o = {}; if (k && !/^sk-ant-[\w-]{20,}$/.test(k)) { m.textContent = 'That does not look like a Claude key.'; return; } if (!(cap > 0)) { m.textContent = 'The limit needs to be a number above 0.'; return; } if (k) o.key = k; o.cap = cap; m.textContent = 'Saving'; try { await DB.saveAi(o); settings(); render(); toast('Saved'); } catch (x) { m.textContent = PrivateData.explain(x); } return; }
    if (kind === 'notify') { Notify.change(f); return; }
    if (kind === 'omni') { const l = Parse.all(draft, ctx(), wall()); if (!l.length) return; const box = f.getBoundingClientRect(); draft = ''; $('#omni').value = ''; const to = commit(l); fly(describe(l[0])[0], to, box); }
    if (kind === 'sheet') { sheet.close(); onSave && onSave(v); }
    if (kind === 'save') { let n = parseFloat(v.amt.replace(/[$,\s]/g, '')); if (!n) return; if (e.submitter && e.submitter.value === 'out') n = -Math.abs(n); const k = 'save/' + f.dataset.id + '/' + uid(), g = goals().find(x => x.id === f.dataset.id); document.activeElement.blur(); A.put({ [k]: { amt: n, date: today() } }); toast((n > 0 ? 'Added ' : 'Took out ') + cash(Math.abs(n)), () => A.put({ [k]: null })); if (!gdone(g) && saved(g) >= g.target) ACT.goal({ id: g.id }); }
    if (kind === 'prefs') { const o = {}; if ((v.name || '').trim() !== (cfg('name') || '')) o['cfg/name'] = v.name.trim(); if (v.day) o['cfg/day'] = { date: today(), n: +v.day }; if (Object.keys(o).length) A.put(o); localStorage.setItem('asc.sky', v.sky); paint(); sheet.close(); toast('Saved'); }
    if (kind === 'key') { const m = $('#keymsg'); m.textContent = 'Checking'; try { await PrivateData.connect(v.key); m.textContent = 'Connected. Loading your data.'; await DB.sync(); if (sheet.open) sheet.close(); render(true); } catch (x) { m.textContent = PrivateData.explain(x); } }
  });

  /* ---------- celebration ---------- */
  function party(g) {
    $('#party-t').textContent = g.win || 'Summit reached'; $('#party-p').textContent = g.text || g.name + ' is done. Enjoy the view.'; $('#party').hidden = false; $('#party-x').focus();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; const c = $('#confetti'), x = c.getContext('2d'), W = c.width = innerWidth, H = c.height = innerHeight, col = ['#ffb27a', '#ff7a59', '#f7f5f2', '#8a7bd8', '#7fe0b0'];
    const P = [...Array(180)].map((_, i) => { const l = i % 2, a = (l ? -1.05 : -2.09) + (Math.random() - .5) * .8, v = H * (.9 + Math.random() * .75); return { x: l ? 0 : W, y: H * .9, vx: Math.cos(a) * v * .7, vy: Math.sin(a) * v, r: Math.random() * 6, s: (Math.random() - .5) * 12, w: 6 + Math.random() * 7, c: col[i % 5] }; }); let t0 = performance.now(), t1 = t0;
    (function f(t) { const d = Math.max(0, Math.min(.04, (t - t0) / 1000)); t0 = t; x.clearRect(0, 0, W, H); if ($('#party').hidden || t - t1 > 8000) return; for (const p of P) { p.vy += H * 1.1 * d; p.vx *= 1 - .9 * d; p.vy *= 1 - .5 * d; p.x += p.vx * d; p.y += p.vy * d; p.r += p.s * d; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, Math.cos(p.r * 1.7)); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.w * .7, p.w, p.w * 1.4); x.restore(); } requestAnimationFrame(f); })(t0);
  }
  const endParty = () => { $('#party').hidden = true; }; $('#party').addEventListener('click', (e) => { if (e.target.id === 'party' || e.target.id === 'party-x') endParty(); }); document.addEventListener('keydown', (e) => { if (e.key === 'Escape') endParty(); });

  /* ---------- the sky: weather and clock for where he is, or Indianapolis ---------- */
  const sky = { temp: null, code: null, up: 7.6, down: 17.5, at: 0 };
  try { Object.assign(sky, JSON.parse(localStorage.getItem('asc.wx')) || {}); } catch (e) {}
  if (Date.now() - sky.at > 6 * 36e5) { sky.temp = sky.code = sky.wet = null; }
  const INDY = { lat: 39.77, lon: -86.16 }, km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos(a.lat * Math.PI / 180));
  /* rounded to about a kilometer before it is kept or sent */
  const locate = (age) => new Promise((ok, no) => { if (!navigator.geolocation) { no({ code: 2 }); return; } navigator.geolocation.getCurrentPosition(p => ok({ lat: Math.round(p.coords.latitude * 100) / 100, lon: Math.round(p.coords.longitude * 100) / 100 }), no, { timeout: 15000, maximumAge: age }); });
  /* Is it really raining or snowing? A forecast alone gets this wrong a lot, so what was measured wins:
     Checked against 220 airports: false storms fell from 12% to 5%, and the sunlight check never hid real rain.
     1. What the nearest airport reports, if one is within 20 km (airports.txt has them all).
     2. By day, how much sunlight satellites measured at the ground. Bright means dry.
     3. Otherwise most of five forecasts have to agree on more than a trace, or an airport within 40 km has to report it. */
  const ask = async (u, how) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 7000); try { const r = await fetch(u, { signal: c.signal }); return r.ok ? await r[how || 'json']() : null; } catch (e) { return null; } finally { clearTimeout(t); } };
  async function airport(g) {
    const at = g.lat + ',' + g.lon; let near = null; try { const c = JSON.parse(localStorage.getItem('asc.stn')); if (c && c.at === at) near = c.near; } catch (e) {}
    if (!near) { const t = await ask('airports.txt', 'text'); if (!t) return null; near = t.split('\n').map(l => { const x = l.split(','); return [x[0], Math.round(km(g, { lat: +x[1], lon: +x[2] }))]; }).filter(x => x[1] <= 90).sort((a, b) => a[1] - b[1]).slice(0, 4); try { localStorage.setItem('asc.stn', JSON.stringify({ at, near })); } catch (e) {} }
    if (!near.length) return null; const said = (await ask('https://metar.vatsim.net/' + near.map(x => x[0]).join(), 'text') || '').split('\n');
    for (const [id, far] of near) {
      const l = said.find(x => x.includes(id + ' ')), z = l && / (\d\d)(\d\d)(\d\d)Z/.exec(l); if (!z || / \/\/ /.test(l)) continue; // no report, or its weather sensor is out
      const n = new Date(), d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), +z[1], +z[2], +z[3])); if (d - n > 864e5) d.setUTCMonth(d.getUTCMonth() - 1); if (n - d > 100 * 6e4 || n - d < -36e5) continue;
      const w = l.split(/ (?:RMK|TEMPO|BECMG|NOSIG)/)[0].split(/\s+/), is = (r) => w.some(x => r.test(x)), t = w.map(x => /^(M?)(\d\d)\/(M?\d\d)?$/.exec(x)).find(Boolean);
      return { far, wet: is(/^[-+]?(SH|TS|FZ)?(RA|DZ)?(SN|SG|PL)(RA|DZ)?$/) ? 'snow' : is(/^([-+]?(SH|TS|FZ)?(DZ)?RA(DZ)?|\+?(FZ)?DZ|[-+]?(SH|TS)?(GR|GS|UP))$/) ? 'rain' : null, temp: t ? (t[1] ? -1 : 1) * t[2] * 9 / 5 + 32 : null };
    }
    return null;
  }
  async function bright(g) { // true: clearly sunny at the last satellite look
    const j = await ask('https://satellite-api.open-meteo.com/v1/archive?latitude=' + g.lat + '&longitude=' + g.lon + '&hourly=shortwave_radiation,terrestrial_radiation&models=satellite_radiation_seamless&temporal_resolution=native&timeformat=unixtime&past_days=1&forecast_days=1'), H = j && j.hourly; if (!H || !H.time) return false;
    const now = Date.now() / 1000, l = H.time.map((t, i) => [t, H.shortwave_radiation[i], H.terrestrial_radiation[i]]).filter(x => x[1] != null && x[0] <= now).slice(-3); if (!l.length || now - l[l.length - 1][0] > 2.5 * 3600) return false;
    const sun = l.reduce((a, x) => a + x[1], 0), top = l.reduce((a, x) => a + x[2], 0); return top / l.length > 200 && sun / top > .5;
  }
  async function agreed(g) {
    const M = ['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless', 'ukmo_seamless', 'jma_seamless'], j = await ask('https://api.open-meteo.com/v1/forecast?latitude=' + g.lat + '&longitude=' + g.lon + '&hourly=weather_code,precipitation&forecast_hours=2&models=' + M.join()), H = j && j.hourly; if (!H) return null;
    const v = M.map(m => [(H['weather_code_' + m] || [])[1], (H['precipitation_' + m] || [])[1]]).filter(x => x[1] != null), snowy = (c) => (c >= 71 && c <= 77) || c === 85 || c === 86, sn = v.filter(x => snowy(x[0]) && x[1] >= .05).length, ra = v.filter(x => !snowy(x[0]) && x[1] >= .2).length;
    return (sn + ra) * 2 > v.length ? (sn >= ra ? 'snow' : 'rain') : null;
  }
  async function falling(g) { const a = await airport(g); if (a && a.far <= 20) return a; const [b, m] = await Promise.all([bright(g), a && a.wet && a.far <= 40 ? a.wet : agreed(g)]); return { wet: b ? null : m, temp: null }; }
  let asking = 0;
  async function weather(now) {
    if (!now && (asking || Date.now() - sky.at < 15 * 6e4)) return false; const me = asking = Date.now() + Math.random();
    try {
      if (geo.on && !now) { try { const p = await Promise.race([locate(6e5), new Promise((_, no) => setTimeout(no, 8000))]); if (geo.on && asking === me) keepGeo(Object.assign({}, geo, p)); } catch (e) {} } if (asking !== me) return false; // no fix: the last known place still works
      const g = geo.on ? geo : INDY, real = falling(g).catch(() => ({ wet: null, temp: null })), j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&current=temperature_2m,weather_code&daily=sunrise,sunset&temperature_unit=fahrenheit&timezone=${geo.on ? 'auto' : 'America%2FIndiana%2FIndianapolis'}&forecast_days=1`)).json(), h = (s) => +s.slice(11, 13) + s.slice(14, 16) / 60, o = await real;
      if (asking !== me) return false; Object.assign(sky, { temp: o.temp == null ? j.current.temperature_2m : o.temp, code: j.current.weather_code, wet: o.wet, up: h(j.daily.sunrise[0]), down: h(j.daily.sunset[0]), away: km(g, INDY) > 40, at: Date.now() }); localStorage.setItem('asc.wx', JSON.stringify(sky)); if (geo.on) keepGeo(Object.assign({}, geo, { tz: j.timezone, dev: devZone() }));
      paint(); if (shownDay !== today()) { shownDay = today(); cursor = shownDay; render(true); } else if (tab === 'today') render(); return true;
    } catch (e) { return false; } finally { if (asking === me) asking = 0; }
  }
  function scene() {
    const force = localStorage.getItem('asc.sky'); if (force) return { art: force, fall: force === 'snow' ? 'snow' : force === 'storm' ? 'rain' : null };
    const d = wall(), h = d.getHours() + d.getMinutes() / 60, snow = sky.wet === 'snow', rain = sky.wet === 'rain';
    const part = h > sky.up - .8 && h < sky.up + 1.1 ? 'dawn' : h > sky.down - 1.2 && h < sky.down + .7 ? 'dusk' : h >= sky.up && h <= sky.down ? 'day' : 'night';
    if (snow) return { art: part === 'night' ? 'snow' : 'storm', fall: 'snow' }; if (rain) return { art: 'storm', fall: 'rain' }; return { art: part, fall: null };
  }
  let shown = '', layer = 0, fall = null, fxOn = false, art = null;
  /* the Mac app's title bar takes the color of the top edge of the sky, with the same shading style.css puts over it */
  function tint() {
    if (!art) return; const c = document.createElement('canvas'), x = c.getContext('2d'), k = Math.max(innerWidth / art.width, innerHeight / art.height), w = innerWidth / k, y = (art.height - innerHeight / k) / 2 + (document.body.classList.contains('train') ? .23 * innerHeight / k : 0);
    c.width = c.height = 1; x.imageSmoothingQuality = 'high'; x.drawImage(art, (art.width - w) * .62, y, w, Math.max(2, 4 / k), 0, 0, 1, 1); let p = [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); const over = (q, a) => { p = p.map((v, i) => v * (1 - a) + q[i] * a); };
    if (document.body.classList.contains('deep')) over([9, 11, 26], .5); over([8, 10, 26], .34); $('meta[name=theme-color]').content = '#' + p.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  }
  function paint() {
    const s = scene(), src = `art-${innerWidth / innerHeight < .8 ? 'p' : 'a'}-${s.art}.jpg`; fall = s.fall; fx(); if (src === shown) return; shown = src;
    const im = new Image(); im.onload = () => { if (shown !== src) return; art = im; tint(); const L = document.querySelectorAll('.scene'); layer = 1 - layer; L[layer].style.backgroundImage = `url(${src})`; L[layer].classList.add('on'); L[1 - layer].classList.remove('on'); }; im.src = src;
  }
  function fx() {
    if (fxOn || !fall || matchMedia('(prefers-reduced-motion: reduce)').matches) return; fxOn = true; const c = $('#fx'), x = c.getContext('2d'); let W, H, t0 = performance.now();
    const P = [...Array(110)].map(() => ({ x: Math.random(), y: Math.random(), z: .35 + Math.random() * .65, p: Math.random() * 6 }));
    (function f(t) { if (!fall) { x.clearRect(0, 0, c.width, c.height); fxOn = false; return; } requestAnimationFrame(f); if (document.hidden) { t0 = t; return; } if (W !== innerWidth || H !== innerHeight) { W = c.width = innerWidth; H = c.height = innerHeight; } const d = Math.max(0, Math.min(.05, (t - t0) / 1000)); t0 = t; x.clearRect(0, 0, W, H); const rain = fall === 'rain'; x.strokeStyle = 'rgba(200,215,240,.26)'; x.fillStyle = '#fff'; x.lineWidth = 1;
      for (const p of P) { p.y += d * p.z * (rain ? 1.5 : .075); if (!rain) p.x += Math.sin(t / 1900 + p.p) * d * .012; if (p.y > 1.03) { p.y = -.03; p.x = Math.random(); } if (rain) { x.beginPath(); x.moveTo(p.x * W, p.y * H); x.lineTo(p.x * W - 3, p.y * H + 15 * p.z); x.stroke(); } else { x.globalAlpha = p.z * .65; x.beginPath(); x.arc(p.x * W, p.y * H, p.z * 2.3, 0, 7); x.fill(); x.globalAlpha = 1; } } })(t0);
  }

  /* ---------- notifications ---------- */
  Notify.init({ cfg, add, today, dayItems, ft, ch, hdone, esc, dev: DEV, put: (c) => A.put(c), synced: () => DB.state === 'ok', zone: () => (geo.on && geo.tz && geo.dev === devZone() ? geo.tz : devZone()), ymdIn: (t, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t) });
  /* tapping one opens what it was about: #open=event:id:date, #open=task:id, or a screen */
  function arrive(h) { const m = /^open=(event|task):([^:]+)(?::(\d{4}-\d\d-\d\d))?$/.exec(h); if (!m) { if (VIEWS[h]) { sheet.close(); go(h); } return; } sheet.close(); go('today'); if (m[1] === 'event') { if (A.get('event/' + m[2])) eventSheet(m[2], m[3]); } else taskSheet(m[2]); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && typeof e.data.open === 'string') arrive(e.data.open); });

  /* ---------- start ---------- */
  DB.on((why) => { if (why === 'state') { document.querySelectorAll('.sync').forEach(b => { b.outerHTML = syncBtn(); }); if (DB.state === 'ok') { temps(); Notify.soon(); } } else { render(); Notify.soon(); } });
  let shownDay = today(), rz; const wake = () => { if (document.hidden) return; if (shownDay !== today()) { shownDay = today(); cursor = shownDay; render(true); } paint(); weather(); DB.sync(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) DB.sync(); else wake(); }); addEventListener('focus', wake); addEventListener('online', wake); setInterval(wake, 120000);
  addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { paint(); tint(); RunMap.resize(); }, 120); }); sheet.addEventListener('close', () => { if (waiting) render(true); });
  const h0 = location.hash.slice(1); if (VIEWS[h0]) tab = h0; else if (/^open=/.test(h0)) setTimeout(() => arrive(h0), 0);
  render(true); wake(); if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').then(() => Notify.look()).catch(() => {});
})();
