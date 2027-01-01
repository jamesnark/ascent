/* Turns a typed or spoken sentence into tasks, events, runs, lifts or savings. Works offline, no AI. */
const Parse = (() => {
  'use strict';
  const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const MO = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const LEAD = /^(please\s+)?(remind me(?: to)?|remember(?: to)?|don'?t forget(?: to)?|i need to|i have to|i gotta|gotta|need to|have to|i have an?|i have|add task|add|todo:?|and|then|also)\s+/i;
  const KIND = [[/\b(test|exam|quiz|prueba|midterm|final)\b/i, 'test'], [/\b(read|annotat\w*|chapter|ch\.|novel)\b/i, 'reading'], [/\b(lab|experiment)\b/i, 'lab'],
    [/\b(cyu|problem set)\b/i, 'cyu'], [/\b(video|watch|khan|edpuzzle)\b/i, 'video'], [/\b(slides?|presentation|project|essay|paper)\b/i, 'project'],
    [/\b(membean|grammar ?flip|lingt|duolingo|lingo|conjuguemos|blooket|gimkit|vocab)\b/i, 'drill']];
  const EVENTY = /\b(practice|meet|game|race|gym|lift|dentist|doctor|appointment|appt|party|dinner|lunch|breakfast|hang ?out|movie|concert|call|meeting|flight|church|mass|run|haircut|work|shift|date|birthday)\b/i;
  const SCHOOLY = /\b(due|turn in|submit|homework|hw|essay|worksheet|study guide|assignment|project|test|quiz|exam|lab|read)\b/i;
  const DAYWORD = '(' + WD.join('|') + '|mon|tues?|wed|thurs?|fri|sat|sun)';
  const dayIndex = (w) => WD.findIndex(x => x.startsWith(w.toLowerCase().slice(0, 3)));

  function clock(h, m, ap, guess) {
    h = +h; m = +(m || 0);
    if (h > 23 || m > 59) return null;
    if (ap) { ap = ap[0].toLowerCase(); if (h > 12) return null; if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0; }
    else if (guess && h >= 1 && h <= 7) h += 12;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  function when(s, now) {
    const o = { date: null, time: null, dur: null, rep: null }; let m;
    const cut = () => { s = s.replace(m[0], ' '); };
    if ((m = s.match(/\bfor (\d+(?:\.\d+)?|an?|half an) ?(hours?|hrs?|h|minutes?|mins?|m)\b/i))) {
      const n = /half/i.test(m[1]) ? .5 : /^an?$/i.test(m[1]) ? 1 : +m[1];
      o.dur = Math.round(/^h/i.test(m[2]) ? n * 60 : n); cut();
    }
    if ((m = s.match(/\b(?:every ?day|daily)\b/i))) { o.rep = [0, 1, 2, 3, 4, 5, 6]; cut(); }
    else if ((m = s.match(/\b(?:every )?weekdays?\b/i))) { o.rep = [1, 2, 3, 4, 5]; cut(); }
    else if ((m = s.match(new RegExp('\\b(?:every|each) ' + DAYWORD + 's?((?:\\s*(?:,|and|&)\\s*' + DAYWORD + 's?)*)\\b', 'i')))) {
      o.rep = [...m[0].matchAll(new RegExp('\\b' + DAYWORD + 's?\\b', 'ig'))].map(x => dayIndex(x[1])).filter((x, i, a) => a.indexOf(x) === i); cut();
    } else if ((m = s.match(new RegExp('\\b(?:on )?(' + WD.join('|') + ')s\\b', 'i')))) { o.rep = [dayIndex(m[1])]; cut(); }
    if (!o.rep && (m = s.match(new RegExp('\\b(?:on )?' + DAYWORD + '(?:\\s*(?:,|and|&)\\s*' + DAYWORD + ')+\\b', 'i')))) {
      o.dates = [...m[0].matchAll(new RegExp('\\b' + DAYWORD + '\\b', 'ig'))].map(x => ymd(plus(now, (dayIndex(x[1]) - now.getDay() + 7) % 7 || 7))); o.date = o.dates[0]; cut();
    }
    if ((m = s.match(/\b(?:at |by |from |@ ?)?(\d{1,2})(?::(\d{2}))? ?([ap])\.?m\.?\b/i))) { o.time = clock(m[1], m[2], m[3]); if (o.time) cut(); }
    else if ((m = s.match(/\b(?:at |by )?(\d{1,2}):(\d{2})\b/)) && !/\b(ran|run|in)\b/i.test(s)) { o.time = clock(m[1], m[2], null, true); if (o.time) cut(); }
    else if ((m = s.match(/\bat (\d{1,2})\b(?!\s*(?:lbs?|pounds|miles?|mi|%|\/))/i))) { o.time = clock(m[1], 0, null, true); if (o.time) cut(); }
    else if ((m = s.match(/\b(?:at )?(noon|midnight)\b/i))) { o.time = /noon/i.test(m[1]) ? '12:00' : '23:59'; cut(); }
    if (o.dates) { /* already have the days */ }
    else if ((m = s.match(/\b(?:due |by |on )?(today|tonight)\b/i))) { o.date = ymd(now); if (/night/i.test(m[1]) && o.time && +o.time.slice(0, 2) < 12) o.time = String(+o.time.slice(0, 2) + 12) + o.time.slice(2); cut(); }
    else if ((m = s.match(/\b(?:due |by |on )?(tomorrow|tmrw|tmr)\b/i))) { o.date = ymd(plus(now, 1)); cut(); }
    else if ((m = s.match(/\byesterday\b/i))) { o.date = ymd(plus(now, -1)); cut(); }
    else if ((m = s.match(/\bin (\d{1,2}|a) (days?|weeks?)\b/i))) { o.date = ymd(plus(now, (m[1] === 'a' ? 1 : +m[1]) * (/^w/i.test(m[2]) ? 7 : 1))); cut(); }
    else if ((m = s.match(new RegExp('\\b(?:due |by |on )?(' + MO.join('|') + ')[a-z]*\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b', 'i')))) {
      let d = new Date(now.getFullYear(), MO.indexOf(m[1].toLowerCase()), +m[2]); if (d < plus(now, -60)) d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()); o.date = ymd(d); cut();
    } else if ((m = s.match(/\b(?:due |by |on )?(\d{1,2})\/(\d{1,2})\b/)) && +m[1] <= 12 && +m[2] <= 31) {
      let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]); if (d < plus(now, -60)) d = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()); o.date = ymd(d); cut();
    } else if ((m = s.match(new RegExp('\\b(?:due |by |on |this )?(next )?' + DAYWORD + '\\b', 'i')))) {
      let a = (dayIndex(m[2]) - now.getDay() + 7) % 7 || 7; if (m[1] && a < 7 && dayIndex(m[2]) > now.getDay()) a += 7; o.date = ymd(plus(now, a)); cut();
    } else if ((m = s.match(/\bnext week\b/i))) { o.date = ymd(plus(now, 7)); cut(); }
    if (o.rep && !o.date) for (let i = 0; i < 7; i++) { const d = plus(now, i); if (o.rep.includes(d.getDay())) { o.date = ymd(d); break; } }
    if (!o.date && /\bthis (morning|afternoon|evening)\b/i.test(s)) o.date = ymd(now);
    if (o.time && !o.date) { o.date = ymd(now); o.noday = true; } // a time but no day: the app asks which day
    return Object.assign(o, { rest: s });
  }
  const secs = (t) => t.split(':').reduce((a, b) => a * 60 + +b, 0);
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };

  function special(s, now) {
    let m;
    const say = s.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/gi, w => NUM[w.toLowerCase()]);
    if ((m = say.match(/^(?:i )?(?:just )?saved (?:up )?\$? ?(\d[\d,]*(?:\.\d{1,2})?)(?: dollars| bucks)?\b/i))) return { type: 'save', amt: +m[1].replace(/,/g, '') };
    if ((m = say.match(/^(?:i )?(?:just )?(?:ran|did a run of|jogged)\b/i))) {
      const w = when(say.replace(/\b(?:in )?\d{1,2}:\d{2}(?::\d{2})?\b/, ' '), now);
      const mi = say.match(/(\d+(?:\.\d+)?)\s*(miles?|mi|k|km|kilometers?)\b/i), t = say.match(/\b(\d{1,3}:\d{2}(?::\d{2})?)\b(?!\s*(?:pace|\/|per))/), p = say.match(/\b(\d{1,2}:\d{2})\s*(?:pace|\/ ?mi|per mile)/i), mins = say.match(/\bin (\d{1,3})\s*(?:min|minutes)\b/i);
      if (mi || t) {
        const dist = mi ? +mi[1] * (/^k/i.test(mi[2]) ? .621371 : 1) : null; let sec = t ? secs(t[1]) : mins ? +mins[1] * 60 : null;
        if (!sec && p && dist) sec = Math.round(secs(p[1]) * dist);
        const note = say.replace(m[0], '').replace(mi ? mi[0] : '', '').replace(t ? new RegExp('(in )?' + t[1]) : '', '').replace(mins ? mins[0] : '', '').replace(p ? p[0] : '', '').replace(/\b(today|yesterday|this morning|tonight)\b/ig, '').replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').replace(/^at$/i, '');
        return { type: 'run', date: w.date && w.date <= ymd(now) ? w.date : ymd(now), mi: dist ? Math.round(dist * 100) / 100 : null, sec, note };
      }
    }
    if ((m = say.match(/\b(\d{1,2})\s*(?:x|by|times)\s*(\d{2,4})\s*(?:m\b|meters?)?/i)) && [100, 150, 200, 300, 400, 500, 600, 800, 1000, 1200, 1600, 2000].includes(+m[2]) && !/\bat \d+ ?(lbs?|pounds)\b/i.test(say)) return { type: 'reps', note: say.replace(/^(that was|did|i did|it was)\s+/i, '').replace(m[0].trim(), m[1] + ' x ' + m[2]).trim() };
    if ((m = say.match(/^(?:i )?(?:did )?([a-z][a-z ]{2,28}?)\s+(\d{1,2})\s*(?:x|by|sets? of)\s*(\d{1,2})\b(?:\s*(?:reps?)?\s*(?:at|@|with)?\s*(\d{1,4}(?:\.5)?)\s*(?:lbs?|pounds)?)?/i))) return { type: 'lift', date: ymd(now), name: m[1].trim().replace(/^./, c => c.toUpperCase()), sets: +m[2], reps: +m[3], wt: m[4] ? +m[4] : null };
    return null;
  }

  function one(raw, ctx, now) {
    const sp = special(raw.trim(), now); if (sp) return sp;
    const ping = /^(?:please\s+)?remind me\b/i.test(raw.trim()); // "remind me at 4" means at 4, not half an hour early
    let s = raw.trim(); for (let i = 0; i < 2; i++) s = s.replace(LEAD, '');
    const orig = s, w = when(s, now); s = w.rest;
    let best = null; const tryWord = (word, name) => { if (word && new RegExp('\\b' + rx(word) + '\\b', 'i').test(orig) && (!best || word.length > best.w.length)) best = { w: word, name }; };
    for (const k in ctx.alias || {}) tryWord(k, ctx.alias[k]);
    (ctx.classes || []).forEach(c => { [...(c.aliases || []), c.name.toLowerCase()].forEach(a => tryWord(a, c.name)); });
    let hint = null; (ctx.classes || []).forEach(c => (c.hints || []).forEach(h => { if (!hint && new RegExp('\\b' + rx(h) + '\\b', 'i').test(orig)) hint = c.name; }));
    const cls = best ? best.name : hint;
    let kind = 'worksheet'; for (const [re, k] of KIND) if (re.test(orig)) { kind = k; break; }
    if (kind === 'test' && /^(study|review|prep)/i.test(orig)) kind = 'worksheet';
    const type = !cls && (w.rep || (!SCHOOLY.test(orig) && (w.time || (w.date && EVENTY.test(orig))))) || (cls && w.rep) ? 'event' : 'task';
    let title = s.replace(/\bdue\b/ig, ' ').replace(/\s+/g, ' ').replace(/\s+(at|on|by|for|every|from)$/i, '').replace(/^[\s,.-]+|[\s,.-]+$/g, '');
    if (title.replace(/[^a-z0-9]/ig, '').length < 2) return { type: 'fragment', w };
    title = title.replace(/^(?:an?|my) (?=\w)/i, ''); title = title.charAt(0).toUpperCase() + title.slice(1);
    return { type, title, cls: cls || null, kind, date: w.date, time: w.time, dur: w.dur, rep: w.rep, dates: w.dates, noday: w.noday || !w.date, rem: ping ? 0 : null };
  }
  /* ctx: {classes, alias}. Returns a list, one entry per thing said. */
  function all(text, ctx, now) {
    now = now || new Date(); const out = [];
    const whole = special(text.trim(), now); if (whole) return [whole];
    text.replace(new RegExp('(' + DAYWORD + '),\\s*(?=' + DAYWORD + ')', 'ig'), '$1 and ').split(/\s*(?:[,;\n]|(?<!\bch)\.\s|\bthen\b|\band also\b|\band (?=(?:i |remind|call |email |text |finish |study |read |do |go |gym|lift|buy |get |clean |write |practice|run ))|\band (?=(?:an? |my )?[a-z ]{0,24}\b(?:test|quiz|exam|essay|project|homework)\b))\s*/i).filter(x => x && x.trim().length > 1).forEach(p => {
      const r = one(p, ctx, now), last = out[out.length - 1];
      if (r.type === 'fragment') { if (last && 'title' in last) ['date', 'time', 'dur', 'rep'].forEach(k => { if (r.w[k] && !(k === 'date' && r.w.noday && !last.noday)) last[k] = r.w[k]; }); if (r.w.date && !r.w.noday) last.noday = false; return; }
      const ds = r.dates; delete r.dates;
      if (ds) ds.forEach(d => out.push(Object.assign({}, r, { date: d }))); else out.push(r);
    });
    return out;
  }
  return { all, ymd, plus, secs };
})();
if (typeof module !== 'undefined') module.exports = Parse;
