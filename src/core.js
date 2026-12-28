/* Logica di GymTrack senza interfaccia: timer, sequenza dei giorni, allenamento, promemoria, statistiche. */
const Core = (() => {
  const uid = () => (globalThis.crypto?.randomUUID?.() ?? 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ---------- Formati
  const num = v => String(Math.round(v * 100) / 100).replace('.', ',');
  const kg = v => num(v) + ' kg';
  const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`; };
  const dec = t => { const s = String(t).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
  const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const key = s => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');

  // ---------- Obiettivi: kind = reps | time | amrap | open (non indicato)
  const T = (kind, low = 0, high = low) => ({ kind, low, high: Math.max(low, high) });
  const tLabel = t => t.kind === 'amrap' ? 'Max' : t.kind === 'open' ? 'Libero' : t.kind === 'rp' ? 'Rest-pause' : t.kind === 'time' ? (t.low >= 60 && t.low % 60 === 0 ? `${t.low / 60} min` : `${t.low} s`) : t.low === t.high ? `${t.low}` : `${t.low}-${t.high}`;
  /** "2×Rest-pause + 2×10 · 15-20 kg" */
  function summary(sets) {
    if (!sets.length) return 'Da definire';
    const g = []; for (const x of sets) { const l = tLabel(x.target); if (g.at(-1)?.l === l) g.at(-1).n++; else g.push({ l, n: 1 }); }
    const w = sets.map(x => x.weight).filter(x => x > 0), a = Math.min(...w), b = Math.max(...w);
    const reps = g.length === 1 && g[0].n === 1 ? g[0].l : g.length > 1 && g.some(x => x.n === 1) && sets.every(x => x.target.kind === 'reps') ? sets.map(x => tLabel(x.target)).join('-') : g.map(x => `${x.n}×${x.l}`).join(' + ');
    return w.length ? `${reps} · ${a === b ? kg(a) : num(a) + '-' + kg(b)}` : reps;
  }
  const secL = v => v >= 60 ? (v % 60 ? clock(v) : `${v / 60} min`) : `${v} s`;
  const resLabel = r => { if (r.kind === 'open' && !r.value) return 'Fatto'; const a = r.kind === 'time' ? secL(r.value) : `${r.value}`; return r.weight > 0 ? `${kg(r.weight)} × ${a}` : r.kind === 'time' ? a : `${a} rip`; };

  const TECH = { dropSet: 'Drop set', restPause: 'Rest-pause', toFailure: 'Cedimento' };

  // ---------- Timer: si salva l'istante di fine, mai i secondi rimasti
  const timer = {
    start: (s, now) => ({ dur: s, end: now + s * 1000, left: null }),
    left: (t, now) => t.end === null ? t.left : Math.max(0, (t.end - now) / 1000),
    pause: (t, now) => t.end === null || t.end <= now ? t : { ...t, left: (t.end - now) / 1000, end: null },
    resume: (t, now) => t.end !== null ? t : { ...t, end: now + t.left * 1000, left: null },
    add: (t, s, now) => { const l = Math.max(0, timer.left(t, now) + s), dur = Math.max(1, t.dur + s, l); return t.end === null ? { dur, end: null, left: l } : { dur, end: now + l * 1000, left: null }; },
  };

  // ---------- Carichi di partenza
  /** Serie dell'ultima volta corrispondente a `s`, solo se fatta nella stessa scheda. */
  const lastOf = (run, s, i) => !run?.same || !s ? null : run.sets.find(x => x.planned?.id === s.id) ?? (run.sets.some(x => x.planned) ? null : run.sets[i] ?? null);
  /** Vale la scelta più recente tra il carico scritto a mano e quello usato in allenamento; altrimenti il programma. */
  function startWeight(s, i, run, manual) {
    const m = manual?.[s?.id], l = lastOf(run, s, i);
    if (m && (!l || m.t > (run.t ?? 0))) return m.v;
    return l ? l.weight ?? null : s?.weight ?? null;
  }

  // ---------- Allenamento in corso
  const live = {
    make: (sheet, prev, rest, now, manual) => ({
      id: uid(), sheetId: sheet.id, code: sheet.code, title: sheet.title, start: now, note: '', cur: { e: 0, s: 0 }, timer: null,
      exercises: sheet.exercises.map(e => {
        const run = prev(e), p = run.sets;
        return { id: e.id, name: e.name, rest: rest(e), cues: e.cues, unit: e.unit ?? '', noload: !!e.noload, tech: e.tech, linked: e.linked, prev: p,
          sets: (e.sets.length ? e.sets : [null]).map((s, i) => ({ id: uid(), planned: s && { ...s }, target: s?.target ?? T('open'), hint: s?.note ?? '', weight: startWeight(s, i, run, manual), value: s?.target.high || lastOf(run, s, i)?.value || 0, done: false, note: '' })) };
      }),
    }),
    group: (w, e) => { let a = e, b = e; while (a > 0 && w.exercises[a - 1].linked) a--; while (b < w.exercises.length - 1 && w.exercises[b].linked) b++; return [a, b]; },
    next(w, e, s) {
      const X = w.exercises, open = i => X[i].sets.findIndex(x => !x.done), [a, b] = live.group(w, e);
      if (b > a) {
        for (let i = e + 1; i <= b; i++) if (X[i].sets[s] && !X[i].sets[s].done) return { e: i, s };
        const o = []; for (let i = a; i <= b; i++) if (open(i) >= 0) o.push({ e: i, s: open(i) });
        if (o.length) return o.sort((x, y) => x.s - y.s || x.e - y.e)[0];
      }
      const after = X[e].sets.findIndex((x, i) => i > s && !x.done), here = after >= 0 ? after : open(e);
      if (here >= 0) return { e, s: here };
      for (let k = 1; k < X.length; k++) { const i = (e + k) % X.length; if (open(i) >= 0) return { e: i, s: open(i) }; }
      return null;
    },
    complete(w, now) {
      const { e, s } = w.cur, set = w.exercises[e].sets[s], was = set.done;
      set.done = true;
      if (was) return;   // correzione: niente nuovo recupero
      const n = live.next(w, e, s);
      if (!n) { w.timer = null; return; }
      const [a, b] = live.group(w, e), rest = Math.max(...w.exercises.slice(a, b + 1).map(x => x.rest || 0));
      w.timer = n.e > e && n.e <= b && n.s === s ? null : rest > 0 ? timer.start(rest, now) : w.timer;   // dentro la superserie non si recupera
      w.cur = n;
    },
    undo(w) { w.exercises[w.cur.e].sets[w.cur.s].done = false; w.timer = null; },
    /** Il nuovo carico vale anche per le serie subito dopo, finché avevano lo stesso peso. */
    setWeight(w, v) {
      const { e, s } = w.cur, sets = w.exercises[e].sets, old = sets[s].weight;
      sets[s].weight = v;
      for (let i = s + 1; i < sets.length && (sets[i].done || sets[i].weight === old); i++) if (!sets[i].done) sets[i].weight = v;
    },
    copyPrev(w) { const x = w.exercises[w.cur.e]; x.sets.forEach((s, i) => { if (!s.done && x.prev[i]) s.weight = x.prev[i].weight; }); },
    addSet(w) { const x = w.exercises[w.cur.e], l = x.sets.at(-1); x.sets.push({ id: uid(), planned: null, target: l.target, weight: l.weight, value: l.value, done: false, note: '' }); },
    count: w => w.exercises.reduce((n, x) => [n[0] + x.sets.filter(s => s.done).length, n[1] + x.sets.length], [0, 0]),
    toLog: (w, now) => ({
      id: w.id, sheetId: w.sheetId, code: w.code, title: w.title, start: w.start, end: now, note: w.note,
      exercises: w.exercises.map(x => ({ sourceId: x.id, name: x.name, sets: x.sets.filter(s => s.done).map(s => ({ kind: s.target.kind === 'time' || s.target.kind === 'open' ? s.target.kind : 'reps', value: s.value, weight: s.weight, note: s.note, planned: s.planned })) })).filter(x => x.sets.length),
    }),
  };

  // ---------- Sequenza a calendario: avanza ogni giorno, che ci si alleni o no
  const day0 = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
  const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const daysBetween = (a, b) => Math.round((day0(b) - day0(a)) / 864e5);
  /** Posizione nella sequenza: `anchor` dice quale posto occupava un certo giorno. */
  const cyclePos = (cycle, anchor, t) => anchor ? (((anchor.i + daysBetween(anchor.day, t)) % cycle.length) + cycle.length) % cycle.length : null;
  /** La scheda da fare è quella dopo l'ultima eseguita del piano. */
  function nextSheet(sheets, logs) {
    let last = null; for (const l of logs) if (sheets.some(s => s.id === l.sheetId) && (!last || l.start > last.start)) last = l;
    return last ? sheets[(sheets.findIndex(s => s.id === last.sheetId) + 1) % sheets.length] : sheets[0];
  }

  // ---------- Promemoria per il Calendario (.ics)
  const p2 = n => String(n).padStart(2, '0');
  const minus = (hm, m) => { const [h, x] = hm.split(':').map(Number), t = (h * 60 + x - m + 1440) % 1440; return `${p2(Math.floor(t / 60))}:${p2(t % 60)}`; };
  function ics(plan, anchor, times, now) {
    const at = (d, hm) => `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}T${hm.replace(':', '')}00`, out = [], today = day0(now);
    const x = s => s.replace(/[\\;,]/g, c => '\\' + c);
    const ev = (id, d, hm, title, every) => out.push('BEGIN:VEVENT', `UID:gymtrack-${id}@promemoria`, `DTSTAMP:${new Date(now).toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${at(d, hm)}`, 'DURATION:PT5M', `RRULE:FREQ=DAILY;INTERVAL=${every}`, `SUMMARY:${x(title)}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${x(title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT');
    for (const s of plan.supp) {
      if (s.when === 'morning' || s.when === 'evening') { ev(s.id, today, times[s.when], s.name, 1); continue; }
      if (s.when === 'intra' || !times.gym || !anchor) continue;
      const hm = s.when === 'pre' ? minus(times.gym, 30) : minus(times.gym, -90);
      for (let i = 0; i < plan.cycle.length; i++) { const d = addD(today, i); if (plan.cycle[cyclePos(plan.cycle, anchor, d)] === 'on') ev(`${s.id}-${i}`, d, hm, s.name, plan.cycle.length); }
    }
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GymTrack//IT', 'CALSCALE:GREGORIAN', ...out, 'END:VCALENDAR', ''].join('\r\n');
  }

  // ---------- Storico e progressi
  const volume = sets => sets.reduce((n, s) => n + (s.kind === 'time' ? 0 : (s.weight || 0) * s.value), 0);
  const reps = sets => sets.reduce((n, s) => n + (s.kind === 'time' ? 0 : s.value), 0);
  const logSets = l => l.exercises.flatMap(e => e.sets);
  /** Ultima esecuzione prima di `before`, riconosciuta per origine o per nome. */
  function lastRun(logs, id, name, before = Infinity) {
    const k = key(name); let best = null;
    for (const l of logs) if (l.start < before && (!best || l.start > best.t)) { const e = l.exercises.find(x => (id && x.sourceId === id) || key(x.name) === k); if (e) best = { t: l.start, sets: e.sets, same: !!id && e.sourceId === id }; }
    return best ?? { sets: [], same: false };
  }
  const lastSets = (...a) => lastRun(...a).sets;
  function compare(a, b) {
    if (!b || (a.kind === 'time') !== (b.kind === 'time')) return { trend: 'new', label: 'Nuova' };
    const w = (a.weight || 0) - (b.weight || 0), v = a.value - b.value, sg = x => x > 0 ? '+' : '−';
    const trend = !w && !v ? 'equal' : w >= 0 && v >= 0 ? 'better' : w <= 0 && v <= 0 ? 'worse' : 'mixed';
    return { trend, label: trend === 'equal' ? 'Uguale' : [w && sg(w) + kg(Math.abs(w)), v && `${sg(v)}${Math.abs(v)} ${a.kind === 'time' ? 's' : 'rip'}`].filter(Boolean).join(', ') };
  }
  function period(logs, days, now) {
    const end = +addD(day0(now), 1), a = +addD(new Date(end), -days), b = +addD(new Date(a), -days);
    const tot = (x, y) => logs.filter(l => l.start >= x && l.start < y).reduce((t, l) => { const s = logSets(l); return { n: t.n + 1, vol: t.vol + volume(s), reps: t.reps + reps(s) }; }, { n: 0, vol: 0, reps: 0 });
    return { now: tot(a, end), before: tot(b, a) };
  }
  const METRICS = {
    top: ['Carico massimo', 'kg', s => Math.max(0, ...s.map(x => x.weight || 0))],
    vol: ['Volume', 'kg', volume],
    reps: ['Ripetizioni', 'rip', reps],
    time: ['Tempo', 's', s => s.reduce((n, x) => n + (x.kind === 'time' ? x.value : 0), 0)],
  };
  /** Esercizi dello storico con le loro sedute in ordine di data. */
  function records(logs) {
    const m = new Map();
    for (const l of [...logs].sort((a, b) => a.start - b.start)) for (const e of l.exercises) { const k = key(e.name); if (!m.has(k)) m.set(k, { key: k, name: e.name, list: [] }); const x = m.get(k); x.name = e.name; x.list.push({ t: l.start, sets: e.sets }); }
    return [...m.values()].sort((a, b) => b.list.length - a.list.length || a.name.localeCompare(b.name));
  }
  const best = list => list.flatMap(r => r.sets.map(s => ({ s, t: r.t }))).reduce((a, b) => !a || (b.s.weight || 0) > (a.s.weight || 0) || ((b.s.weight || 0) === (a.s.weight || 0) && b.s.value > a.s.value) ? b : a, null);

  return { uid, num, kg, clock, dec, key, T, tLabel, summary, resLabel, secL, TECH, timer, live, startWeight, day0, addD, daysBetween, cyclePos, nextSheet, ics, minus, volume, reps, logSets, lastRun, lastSets, compare, period, METRICS, records, best };
})();
if (typeof module !== 'undefined') module.exports = Core;
