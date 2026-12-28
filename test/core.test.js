const C = require('../src/core.js'), test = require('node:test'), A = require('node:assert/strict');
const D = (d, h = 0, m = 11) => +new Date(2026, m, d, h), cyc = ['on', 'on', 'off'], set = (k, l, w) => ({ id: `${k}${l}${w}`, target: C.T(k, l), weight: w });
test('sequenza a calendario', () => {
  const a = { day: D(28), i: 0 }; A.deepEqual([28, 29, 30, 31].map(d => C.cyclePos(cyc, a, D(d, 23))), [0, 1, 2, 0]); A.equal(C.cyclePos(cyc, a, D(27)), 2); A.equal(C.cyclePos(cyc, a, D(20)), 1);
  A.equal(C.cyclePos(cyc, { day: D(20, 0, 2), i: 0 }, D(10, 0, 3)), 0, 'ora legale'); A.equal(C.cyclePos(cyc, null, 0), null);
});
test('scheda successiva', () => { const s = ['a', 'b', 'c'].map(id => ({ id })), l = (i, t) => ({ sheetId: i, start: t }); A.equal(C.nextSheet(s, []).id, 'a'); A.equal(C.nextSheet(s, [l('b', 2), l('a', 1)]).id, 'c'); A.equal(C.nextSheet(s, [l('c', 2), l('vecchia', 9)]).id, 'a'); });
test('etichette', () => {
  A.equal(C.summary([set('rp', 0, 15), set('rp', 0, 15), set('reps', 10, 20), set('reps', 10, 20)]), '2×Rest-pause + 2×10 · 15-20 kg'); A.equal(C.summary([set('reps', 12, 1.5), set('reps', 10, 2)]), '12-10 · 1,5-2 kg'); A.equal(C.summary([set('time', 600)]), '10 min');
  A.equal(C.resLabel({ kind: 'time', value: 600 }), '10 min'); A.equal(C.resLabel({ kind: 'time', value: 90 }), '1:30'); A.equal(C.resLabel({ kind: 'open', value: 0 }), 'Fatto'); A.equal(C.resLabel({ kind: 'reps', value: 8, weight: 22.5 }), '22,5 kg × 8');
});
const sh = () => ({ id: 'S', code: 'A', title: '', exercises: [{ id: 'p', name: 'Panca', sets: [set('rp', 0, 40), set('reps', 10, 50)], cues: '', tech: [], linked: false }] });
test('riparte dai carichi usati, ma solo nella stessa scheda', () => {
  const prev = [{ weight: 42.5, value: 14 }, { weight: 55, value: 8 }], mk = same => C.live.make(sh(), () => ({ sets: prev, same }), () => 90, 0).exercises[0].sets;
  A.deepEqual(mk(true).map(s => [s.weight, s.value, s.planned.weight]), [[42.5, 14, 40], [55, 10, 50]]); A.deepEqual(mk(false).map(s => [s.weight, s.value]), [[40, 0], [50, 10]]);
});
test('serie, recupero e registro', () => { const w = C.live.make(sh(), () => ({ sets: [], same: false }), () => 90, 0); w.exercises[0].sets[0].value = 15; C.live.complete(w, 1000); A.equal(w.timer.end, 91000); A.deepEqual(w.cur, { e: 0, s: 1 }); const l = C.live.toLog(w, 9); A.equal(l.exercises[0].sets.length, 1); A.equal(l.exercises[0].sets[0].planned.weight, 40); const r = C.lastRun([l], 'p', 'x'); A.ok(r.same); A.equal(C.lastRun([l], 'altro', 'PANCA').same, false); });
test('superserie', () => { const s = sh(); s.exercises = ['x', 'y'].map((id, i) => ({ ...s.exercises[0], id, linked: !i })); const w = C.live.make(s, () => ({ sets: [] }), () => 60, 0), p = []; for (let i = 0; i < 4; i++) { p.push(`${w.cur.e}.${w.cur.s}`); C.live.complete(w, i); p.push(w.timer ? 'R' : '-'); } A.deepEqual(p, ['0.0', '-', '1.0', 'R', '0.1', '-', '1.1', '-']); });
test('promemoria', () => {
  A.equal(C.minus('18:00', 30), '17:30'); A.equal(C.minus('00:10', 30), '23:40'); A.equal(C.minus('23:00', -90), '00:30');
  const plan = { cycle: cyc, supp: [{ id: 'm', when: 'morning', name: 'Pillola, 1' }, { id: 'pre', when: 'pre', name: 'Prima' }, { id: 'i', when: 'intra', name: 'Durante' }] }, i = C.ics(plan, { day: D(28), i: 1 }, { morning: '08:00', evening: '20:30', gym: '18:00' }, D(28, 15));
  A.equal(i.match(/BEGIN:VEVENT/g).length, 3); A.match(i, /DTSTART:20261228T080000/); A.match(i, /SUMMARY:Pillola\\, 1\r\n/); A.match(i, /DTSTART:20261228T173000[\s\S]*INTERVAL=3/); A.match(i, /DTSTART:20261230T173000/); A.ok(!/20261229T1730/.test(i)); A.ok(!/Durante/.test(i)); A.match(i, /DTSTAMP:\d{8}T\d{6}Z/);
});
test('timer e storico', () => { let t = C.timer.start(60, 0); t = C.timer.pause(t, 2e4); A.equal(C.timer.left(t, 9e9), 40); const l = (d, kg) => ({ start: D(d, 18), exercises: [{ name: 'Panca', sets: [{ kind: 'reps', value: 10, weight: kg }] }] }); A.deepEqual(C.period([l(10, 40), l(20, 50)], 8, D(24)).now, { n: 1, vol: 500, reps: 10 }); });
test('carichi: vince la scelta più recente', () => {
  const s = set('reps', 10, 50), r = (t, ...x) => ({ t, same: true, sets: x }), did = { planned: { id: s.id }, weight: 55 };
  A.equal(C.startWeight(s, 0, { sets: [], same: false }, {}), 50); A.equal(C.startWeight(s, 1, r(5, did), {}), 55); A.equal(C.startWeight(s, 0, r(5, did), { [s.id]: { v: 60, t: 9 } }), 60); A.equal(C.startWeight(s, 0, r(20, did), { [s.id]: { v: 60, t: 9 } }), 55);
  A.equal(C.startWeight(s, 0, r(5, { planned: { id: 'altra' }, weight: 99 }), {}), 50, 'serie saltata: non prende il carico di un\'altra'); A.equal(C.startWeight(s, 0, { sets: [], same: false }, { [s.id]: { v: null, t: 9 } }), null);
});
