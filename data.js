/* Data and sync.
   Everything personal lives in the private repo (see store.js). Nothing personal belongs in this public code.
   - ascent/state.json         Ascent's own data: key -> [value, time changed]. Newest change wins.
   - dry-january/2027.json     Same format, shared with the Dry January site.
   - study-hub/state.json      Tasks and cleared items, shared with Study Hub.
   - study-hub/data.json       Classroom and PowerSchool, read only.
   - ascent/map.json           Street map for the Train tab, read only.
   - ascent/inbox/             Workout times and distance from the iPhone shortcut (see inbox.js).
   - ascent/inbox/x-*.json     Whole watch workouts from the Ascent Sync iPhone app (see watch.js). Each becomes a run plus ascent/runs/<id>.json, then is removed.
   - ascent/ai.json            Claude key and monthly cap for the text box, Groq key and custom words for the mic. */
const DB = (() => {
  'use strict';
  const load = (k, d) => { try { const x = JSON.parse(localStorage.getItem(k)); return x == null ? d : x; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const listeners = []; let state = 'off', error = null;
  const emit = (why) => listeners.forEach(f => f(why));
  const setState = (s, e) => { state = s; error = e || null; emit('state'); };

  /* newest-wins documents */
  const newest = (a, b) => { const o = Object.assign({}, a); for (const k in b || {}) if (!o[k] || b[k][1] > o[k][1]) o[k] = b[k]; return o; };
  const same = (a, b) => { const x = Object.keys(a), y = Object.keys(b || {}); return x.length === y.length && x.every(k => b[k] && a[k][1] === b[k][1]); };
  function Doc(file, cache, message) {
    let V = load(cache, {});
    return {
      get: (k) => (V[k] ? V[k][0] : null), has: (k) => k in V,
      list: (prefix) => Object.keys(V).filter(k => k.startsWith(prefix) && V[k][0] !== null).map(k => Object.assign({ id: k.slice(prefix.length) }, V[k][0])),
      put(changes) {
        for (const k in changes) V[k] = [changes[k], Math.max(Date.now(), V[k] ? V[k][1] + 1 : 0)];
        keep(cache, V); emit('data'); queue(900);
      },
      async sync() {
        const saved = await PrivateData.update(file, (r) => { const m = newest(V, r && r.v); return same(m, r && r.v) ? null : { v: m }; }, message);
        const before = JSON.stringify(V); V = newest(V, saved && saved.v); keep(cache, V);
        return JSON.stringify(V) !== before;
      }
    };
  }
  const A = Doc('ascent/state.json', 'asc.a', 'Ascent update');
  const D = Doc('dry-january/2027.json', 'asc.d', 'Dry January update');

  /* Study Hub's file: replay small edits on top of whatever is newest, so neither site erases the other's work */
  const norm = (r) => ({ dismissed: Object.assign({}, r && r.dismissed), alias: Object.assign({}, r && r.alias), tasks: ((r && r.tasks) || []).slice() });
  function apply(s, list) {
    s = norm(s);
    for (const o of list) {
      if (o.op === 'add' && !s.tasks.some(t => t.id === o.t.id)) s.tasks.push(o.t);
      if (o.op === 'del') s.tasks = s.tasks.filter(t => t.id !== o.id);
      if (o.op === 'upd') s.tasks = s.tasks.map(t => t.id === o.t.id ? Object.assign({}, t, o.t) : t);
      if (o.op === 'dis') s.dismissed[o.k] = o.v;
      if (o.op === 'undis') delete s.dismissed[o.k];
      if (o.op === 'alias') s.alias[o.w] = o.cls;
    }
    return s;
  }
  let base = load('asc.h', norm(null)), ops = load('asc.ops', []), H = apply(base, ops);
  const hub = {
    get dismissed() { return H.dismissed; }, get tasks() { return H.tasks; }, get alias() { return H.alias; },
    edit(...list) { ops = ops.concat(list); keep('asc.ops', ops); H = apply(base, ops); emit('data'); queue(900); },
    async sync() {
      const sending = ops.length, before = JSON.stringify(H);
      if (sending) base = norm(await PrivateData.update('study-hub/state.json', (r) => apply(r, ops.slice(0, sending)), 'Ascent task update'));
      else base = norm((await PrivateData.read('study-hub/state.json')).data);
      ops = ops.slice(sending); keep('asc.h', base); keep('asc.ops', ops); H = apply(base, ops);
      return JSON.stringify(H) !== before;
    }
  };

  let school = load('asc.school', { classes: [], assignments: [], powerschool: [], grades: [], trainers: [], generated: null });
  let map = load('asc.map', null), mapAt = load('asc.mapAt4', 0);
  let ai = load('asc.ai', { key: null, cap: 5 }), aiAt = 0;
  const setAi = (v) => { ai = { key: (v && v.key) || null, cap: v && v.cap > 0 ? v.cap : 5, groq: (v && v.groq) || null, words: (v && v.words) || '' }; aiAt = Date.now(); keep('asc.ai', ai); };

  /* runs from the iPhone shortcut. Files are kept three days so a late watch sync can still complete a run. */
  let box = load('asc.box', {}), boxInfo = null;
  async function inbox() {
    const every = await PrivateData.folder('ascent/inbox'), full = await watch(every.filter(f => /^x-.*\.json$/.test(f.name))), files = every.filter(f => !/^x-/.test(f.name)), next = {}; let fresh = false;
    for (const f of files) { if (box[f.name] == null) { box[f.name] = await PrivateData.text('ascent/inbox/' + f.name); fresh = true; } next[f.name] = box[f.name]; }
    box = next; keep('asc.box', box); if (!fresh) return full; const c = Inbox.changes(Object.values(box), A); boxInfo = c.info; if (Object.keys(c.put).length) A.put(c.put);
    for (const f of files) { const p = Inbox.parse(box[f.name]); if (p && Date.now() - p.at > 3 * 864e5) await PrivateData.remove('ascent/inbox/' + f.name, f.sha); } return full || Object.keys(c.put).length > 0;
  }
  /* the raw file is only removed once both the run and its page are safely saved, so a dropped connection just means it is done again */
  const stuck = {};
  async function watch(files) {
    let any = false;
    for (const f of files.sort((a, b) => a.name < b.name ? -1 : 1)) {
      if (stuck[f.sha]) continue; let x; const text = await PrivateData.text('ascent/inbox/' + f.name); try { x = Watch.convert(JSON.parse(text)); } catch (e) { stuck[f.sha] = 1; continue; }
      const m = x && Watch.merge(x, A); if (m) { await PrivateData.update('ascent/runs/' + m.id + '.json', () => x.d, 'Ascent run'); RunDetail.keep(m.id, x.d); if (Object.keys(m.put).length) { A.put(m.put); any = true; } }
      const at = +(/-(\d+)\.json$/.exec(f.name) || [])[1] * 1000 || Date.now(), c = A.get('cfg/watch'); if (!c || at > c.at) A.put({ 'cfg/watch': { at } });
      await A.sync(); await PrivateData.remove('ascent/inbox/' + f.name, f.sha);
    }
    return any;
  }
  let timer = null, running = null, again = false;
  function queue(ms) { clearTimeout(timer); timer = setTimeout(sync, ms); }
  function sync() {
    if (!PrivateData.hasKey()) { setState('off'); return Promise.resolve(); }
    if (running) { again = true; return running; }
    clearTimeout(timer); setState('busy');
    running = (async () => {
      let changed = false, err = null;
      const step = async (f) => { try { if (await f()) changed = true; } catch (e) { err = err || e; } };
      await Promise.all([
        step(async () => { if (Date.now() - aiAt < 36e5) return false; const was = JSON.stringify(ai), r = await PrivateData.read('ascent/ai.json'); setAi(r.data); return JSON.stringify(ai) !== was; }),
        step(async () => { const c = await A.sync(); return (await inbox()) || c; }), step(() => D.sync()), step(() => hub.sync()),
        step(async () => { const r = await PrivateData.read('study-hub/data.json'); if (!r.data || r.data.generated === school.generated) return false; school = r.data; keep('asc.school', school); return true; }),
        step(async () => { if (map && Date.now() - mapAt < 6048e5) return false; const r = await PrivateData.read('ascent/map.json'); if (!r.data) return false; map = r.data; mapAt = Date.now(); keep('asc.map', map); keep('asc.mapAt4', mapAt); return true; })
      ]);
      running = null; setState(err ? 'err' : 'ok', err);
      if (changed) emit('data');
      if (again) { again = false; return sync(); }
    })();
    return running;
  }
  return {
    A, D, hub, sync, get inbox() { return boxInfo; }, on: (f) => listeners.push(f), apply, newest,
    get ai() { return ai; }, async saveAi(change) { setAi(await PrivateData.update('ascent/ai.json', (r) => Object.assign({ key: null, cap: 5 }, r, change), 'Ascent text box settings')); emit('data'); },
    get school() { return school; }, get map() { return map; }, get state() { return state; }, get error() { return error; },
    wipeLocal() { Object.keys(localStorage).filter(k => k.startsWith('asc.')).forEach(k => localStorage.removeItem(k)); }
  };
})();
