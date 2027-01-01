/* Notifications. Ascent works out what should be sent over the next three weeks and hands that list (words and times only)
   to a small sender, which pushes each one on time. The sender's address and key live in private data as cfg/push: { url, key, pub }.
   Choices are in cfg/notify. Whether this device gets them is the browser's own subscription. */
const Notify = (() => {
  'use strict';
  let env = null, sub = null, looked = false, timer = 0; const init = (e) => { env = e; };
  const START = { events: { on: true, min: 30 }, work: { on: true, at: '20:00', days: [1] }, morning: { on: true, at: '07:00' }, habits: { on: true, at: '20:00' }, quiet: { on: true, from: '22:00', to: '06:00' } };
  const choices = () => { const c = env.cfg('notify') || {}, o = {}; for (const k in START) o[k] = Object.assign({}, START[k], c[k]); return o; };
  const LEAD = [[0, 'At the time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']];
  const lead = (m) => { const x = LEAD.find(l => l[0] === m); return x ? x[1] : m < 60 ? m + ' minutes before' : m % 1440 === 0 ? m / 1440 + ' days before' : m % 60 === 0 ? m / 60 + ' hours before' : m + ' minutes before'; };
  const server = () => env.cfg('push'), can = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const zone = () => env.cfg('zone') || env.zone(); // the phone decides the time zone, so a Mac left at home does not

  /* a local date and time to a real moment, clock changes included */
  function moment(date, time, tz) {
    const want = Date.parse(date + 'T' + time + ':00Z'), f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    let t = want; for (let i = 0; i < 3; i++) { const p = {}; f.formatToParts(t).forEach(x => { p[x.type] = x.value; }); const off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - want; if (!off) break; t -= off; } return t;
  }
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5), hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const quietAt = (q, m) => { if (!q.on || q.from === q.to) return false; const a = mins(q.from), b = mins(q.to); return a < b ? m >= a && m < b : m >= a || m < b; };

  function plan(now) {
    const { add, dayItems, ft, ch, hdone } = env, C = choices(), tz = zone(), out = [], t0 = env.ymdIn(now, tz), put = (id, at, title, body, url) => { if (at > now + 4000) out.push({ id: id + '@' + at, at, title, body: body || '', url: './#' + url }); };
    const names = (l, n) => l.slice(0, n).join(', ') + (l.length > n ? ' and ' + (l.length - n) + ' more' : ''), things = (n) => n + (n === 1 ? ' thing' : ' things');
    for (let i = 0; i < 22; i++) {
      const d = add(t0, i), it = dayItems(d).filter(x => !x.done);
      for (const x of it) { // something at a time
        if (!x.time || (x.type === 'task' && x.src !== 'mine')) continue; const own = x.rem != null, min = own ? x.rem : C.events.min; if (min < 0 || (!own && !C.events.on)) continue;
        const go = mins(x.time), at = moment(d, x.time, tz), url = x.type === 'event' ? 'open=event:' + x.id + ':' + d : 'open=task:' + x.id, id = x.type[0] + ':' + x.id + ':' + d; let when = at - min * 6e4, m = ((go - min) % 1440 + 1440) % 1440, title = min === 0 ? x.title : min === 1440 ? x.title + ' tomorrow' : min % 60 === 0 ? x.title + ' in ' + (min === 60 ? '1 hour' : min / 60 + ' hours') : x.title + ' in ' + min + ' minutes', body = [ft(x.time), x.cls, x.note].filter(Boolean).join(' · ');
        if (quietAt(C.quiet, m)) { // wait for quiet hours to end if that is still in time, otherwise say it before they start
          const day = add(d, -Math.ceil(Math.max(0, min - go) / 1440)), ends = add(day, mins(C.quiet.from) > mins(C.quiet.to) && m >= mins(C.quiet.from) ? 1 : 0), a = moment(ends, C.quiet.to, tz), b = moment(mins(C.quiet.from) > mins(C.quiet.to) && m < mins(C.quiet.to) ? add(day, -1) : day, C.quiet.from, tz);
          if (a < at) { when = a; title = x.title + ' at ' + ft(x.time); } else { when = b; title = x.title + (env.ymdIn(b, tz) === d ? '' : ' tomorrow') + ' at ' + ft(x.time); } body = [x.cls, x.note].filter(Boolean).join(' · ');
        }
        put(id, when, title, body, url);
      }
      if (C.work.on) { // schoolwork due that day
        const w = it.filter(x => x.type === 'task' && x.cls), tests = w.filter(x => x.kind === 'test'), one = (x) => (x.cls && !x.title.toLowerCase().includes(x.cls.toLowerCase()) ? x.title + ' (' + x.cls + ')' : x.title);
        if (w.length) for (const n of C.work.days) { const say = n === 1 ? 'tomorrow' : 'in ' + n + ' days', rest = w.filter(x => x !== tests[0]); put('due:' + d + ':' + n, moment(add(d, -n), C.work.at, tz), tests.length === 1 ? 'Test ' + say + ': ' + tests[0].title : tests.length ? tests.length + ' tests ' + say : w.length === 1 ? 'Due ' + say + ': ' + w[0].title : things(w.length) + ' due ' + say, tests.length === 1 ? [tests[0].cls, rest.length ? 'Also due: ' + names(rest.map(one), 3) : ''].filter(Boolean).join('. ') : w.length === 1 ? w[0].cls : names(w.map(one), 4), 'school'); }
      }
      if (C.morning.on && it.length) put('am:' + d, moment(d, C.morning.at, tz), 'Today: ' + things(it.length), names(it.map(x => x.title + (x.time ? ' ' + ft(x.time) : '')), 5), 'today');
      const c = ch(); if (C.habits.on && c && d >= c.start && d < add(c.start, c.days) && !hdone(d)) put('habit:' + d, moment(d, C.habits.at, tz), 'Habit check-in', 'Today is not answered yet.', 'habits');
    }
    return out.sort((a, b) => a.at - b.at).slice(0, 250);
  }

  /* ---------- talking to the sender ---------- */
  async function call(body) { const s = server(); if (!s) throw new Error('off'); const r = await fetch(s.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ascent-key': s.key }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'failed'); return j; }
  const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } }, read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  /* only after a sync, and only when the list is different or an hour old, since another device may have sent its own */
  function soon() { if (!server()) return; clearTimeout(timer); timer = setTimeout(send, 2500); }
  async function send() {
    if (!server() || !env.synced()) return; const items = plan(Date.now()), key = JSON.stringify(items.filter(x => x.at > Date.now() + 6e4)), was = read('asc.planned'), at = +read('asc.plannedAt') || 0;
    if (was === key && Date.now() - at < 36e5) return;
    try { await call({ op: 'plan', items }); save('asc.planned', key); save('asc.plannedAt', Date.now()); } catch (e) { }
  }
  const devId = () => 'd-' + env.dev, devName = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Browser');
  async function look() { // what this device is set to; also renews its address, which the phone can change on its own
    if (!can() || !server()) { looked = true; return; }
    try { const r = await navigator.serviceWorker.getRegistration(); sub = r ? await r.pushManager.getSubscription() : null; if (sub && Notification.permission !== 'granted') sub = null;
      if (sub) { const e = sub.endpoint; if (read('asc.pushAt') !== e || Date.now() - (+read('asc.pushDay') || 0) > 864e5) { await call({ op: 'sub', id: devId(), name: devName(), sub: sub.toJSON() }); save('asc.pushAt', e); save('asc.pushDay', Date.now()); } own(); } } catch (e) { } looked = true;
  }
  const own = () => { if (sub && /iPhone|iPad/.test(navigator.userAgent) && env.cfg('zone') !== env.zone()) env.put({ 'cfg/zone': env.zone() }); else if (sub && !env.cfg('zone')) env.put({ 'cfg/zone': env.zone() }); };
  async function on() {
    if ((await Notification.requestPermission()) !== 'granted') return 'denied'; const r = await navigator.serviceWorker.ready, s = server(), pub = Uint8Array.from(atob(s.pub.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    sub = await r.pushManager.getSubscription(); if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pub });
    await call({ op: 'sub', id: devId(), name: devName(), sub: sub.toJSON() }); save('asc.pushAt', sub.endpoint); save('asc.pushDay', Date.now()); own(); save('asc.planned', ''); soon(); return 'on';
  }
  async function off() { const s = sub; sub = null; try { if (s) await s.unsubscribe(); } catch (e) { } await call({ op: 'unsub', id: devId() }).catch(() => { }); }
  async function test() { const r = await call({ op: 'test', id: devId() }); return (r.sent || []).some(x => x.status >= 200 && x.status < 300); }
  const status = () => { if (!server()) return 'none'; if (!can()) return /iPhone|iPad/.test(navigator.userAgent) ? 'home' : 'never'; if (Notification.permission === 'denied') return 'denied'; return sub ? 'on' : 'off'; };

  /* ---------- the Settings section ---------- */
  function panel() {
    const s = status(), C = choices(), { esc } = env; if (s === 'none') return '';
    const head = { home: '<p class="dim sm">Add Ascent to your Home Screen and open it from there to turn these on. In Safari: Share, then Add to Home Screen.</p>', never: '<p class="dim sm">This browser can\'t show notifications.</p>', denied: '<p class="dim sm">Notifications are blocked for Ascent. Turn them on in this device\'s Settings, under Notifications, then Ascent.</p>', off: '<p class="dim sm">Off on this device.</p><div class="row"><button type="button" class="btn main" data-act="push-on">Turn on notifications</button></div>', on: '<p class="dim sm">On for this device.</p><div class="row"><button type="button" class="btn" data-act="push-test">Send a test</button><button type="button" class="btn" data-act="push-off">Turn off here</button></div>' }[s];
    const sw = (k, t, more) => `<div class="nrow${C[k].on ? ' on' : ''}"><label class="nsw"><span>${t}</span><input type="checkbox" role="switch" name="${k}" ${C[k].on ? 'checked' : ''}></label><div class="nopt">${more}</div></div>`, time = (n, v, l) => `<input type="time" name="${n}" value="${esc(v)}" aria-label="${l}" required>`, pick = (n, l, o, v) => `<select name="${n}" aria-label="${l}">${o.map(x => `<option value="${x[0]}"${String(x[0]) === String(v) ? ' selected' : ''}>${x[1]}</option>`).join('')}</select>`;
    return `<div class="stack" id="notify"><h3>Notifications</h3>${head}<p class="sm" id="pushmsg" role="status"></p><form data-form="notify">${
      sw('events', 'Events and anything with a time', pick('eventsMin', 'How early', LEAD, C.events.min))}${
      sw('work', 'Tests and homework', pick('workDays', 'Which day', [['1', 'The day before'], ['2', '2 days before'], ['2,1', 'Both days']], C.work.days.join()) + time('workAt', C.work.at, 'Time'))}${
      sw('morning', 'Morning summary', time('morningAt', C.morning.at, 'Time'))}${
      sw('habits', 'Habit check-in, if not answered', time('habitsAt', C.habits.at, 'Time'))}${
      sw('quiet', 'Quiet hours', time('quietFrom', C.quiet.from, 'From') + '<span class="dim">to</span>' + time('quietTo', C.quiet.to, 'To'))}</form><p class="dim sm">These choices apply to every device. Event reminders that land in quiet hours move to just outside them. To change one item, tap it and use Remind me.</p></div>`;
  }
  function change(form) {
    const f = Object.fromEntries(new FormData(form)), t = (v, d) => (/^\d\d:\d\d$/.test(v || '') ? v : d), C = choices();
    env.put({ 'cfg/notify': { events: { on: 'events' in f, min: +f.eventsMin }, work: { on: 'work' in f, days: f.workDays.split(',').map(Number), at: t(f.workAt, C.work.at) }, morning: { on: 'morning' in f, at: t(f.morningAt, C.morning.at) }, habits: { on: 'habits' in f, at: t(f.habitsAt, C.habits.at) }, quiet: { on: 'quiet' in f, from: t(f.quietFrom, C.quiet.from), to: t(f.quietTo, C.quiet.to) } } });
    form.querySelectorAll('.nrow').forEach(r => r.classList.toggle('on', r.querySelector('[role=switch]').checked)); soon();
  }
  /* "Remind me" in the edit forms */
  const field = (v) => { if (!server()) return ''; const C = choices(), o = [['', C.events.on ? 'Same as usual (' + lead(C.events.min).toLowerCase() + ')' : 'Same as usual (off)'], [-1, 'No reminder']].concat(LEAD); if (v != null && !o.some(x => x[0] === v)) o.push([v, lead(v)]); return `<label>Remind me<select name="rem">${o.map(x => `<option value="${x[0]}"${(v == null ? '' : v) === x[0] ? ' selected' : ''}>${x[1]}</option>`).join('')}</select></label>`; };
  const given = (f, old) => ('rem' in f ? (f.rem === '' ? null : +f.rem) : old == null ? null : old);
  return { init, plan, panel, change, field, given, lead, look, on, off, test, soon, status, moment };
})();
