/* Interfaccia. Ogni schermata è una funzione che restituisce HTML; i pulsanti portano data-a="azione:argomenti". */
(() => {
const C = Core, $ = s => document.querySelector(s), J = o => JSON.parse(JSON.stringify(o));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const embedded = self !== top, standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const RESTS = [30, 45, 60, 90, 120, 150, 180];
const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const ico = { home: I('<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>'), list: I('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'), gym: I('<path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12"/>'), hist: I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'), food: I('<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-3 0-3-11 0-11z"/>'), me: I('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'), ok: I('<path d="M5 12l5 5L19 7"/>'), back: I('<path d="M15 5l-7 7 7 7"/>'), next: I('<path d="M9 5l7 7-7 7"/>'), down: I('<path d="M5 9l7 7 7-7"/>'), plus: I('<path d="M12 5v14M5 12h14"/>'), up: I('<path d="M12 19V5M6 11l6-6 6 6"/>'), dn: I('<path d="M12 5v14M6 13l6 6 6-6"/>'), x: I('<path d="M6 6l12 12M18 6L6 18"/>'), more: I('<path d="M5 12h.01M12 12h.01M19 12h.01"/>'), pause: I('<path d="M9 5v14M15 5v14"/>'), play: I('<path d="M7 4l13 8-13 8z"/>') };

// ---------- Archivio: IndexedDB sul telefono, online ci sono solo schede e diete cifrate
let db = null;
const open = () => new Promise((ok, no) => { const r = indexedDB.open('gymtrack2', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = (mode, f) => new Promise((ok, no) => { if (!db) return no(new Error('archivio non disponibile')); const t = db.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
const get = k => tx('readonly', s => s.get(k)), put = (k, v) => tx('readwrite', s => s.put(v, k)), del = k => tx('readwrite', s => s.delete(k));
const fresh = () => ({ v: 2, code: '', plans: [], logs: [], live: null, anchor: null, ex: {}, w: {}, checks: {}, times: { morning: '08:00', evening: '20:30', gym: '18:00' }, prefs: { step: 2.5, rest: 0, theme: 'dark', wake: true, sound: true }, backup: null, hint: true });
let st = fresh();
const save = () => put('state', J(st)).catch(e => toast('Salvataggio non riuscito: ' + (e?.message ?? 'errore')));
const load = s => { const f = fresh(); return { ...f, ...s, times: { ...f.times, ...s.times }, prefs: { ...f.prefs, ...s.prefs } }; };

// ---------- Schede e diete: arrivano cifrate in piani.json e si aprono con il codice
const norm = s => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''), u8 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function fetchPlans(code) {
  const r = await fetch('piani.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('rete');
  const j = await r.json(), k = await crypto.subtle.importKey('raw', new TextEncoder().encode(norm(code)), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: u8(j.salt), iterations: 200000 }, k, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let t; try { t = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8(j.iv) }, key, u8(j.data)); } catch { throw new Error('codice'); }
  return JSON.parse(new TextDecoder().decode(t)).plans;
}
let lastSync = 0;
async function sync() {
  if (!st.code) return; lastSync = Date.now();
  try {
    const p = await fetchPlans(st.code); if (JSON.stringify(p) === JSON.stringify(st.plans)) return;
    const isNew = p.at(-1).id !== st.plans.at(-1)?.id; st.plans = p; save();
    if (!document.activeElement?.matches('input,textarea,select')) paint();
    toast(isNew ? `Nuovo piano: ${p.at(-1).name}` : 'Scheda e dieta aggiornate');
  } catch (e) { if (e.message === 'codice') toast('Il codice non apre più i dati: reinseriscilo in Altro.'); /* offline: si usa la copia sul telefono */ }
}

const ui = { tab: 'home', stack: [], liveOpen: false, hist: 'log', ex: null, metric: 'top', days: 30, diet: null, done: null };
const top_ = () => ui.stack.at(-1), go = (n, ...a) => { ui.stack.push({ n, a, y: scrollY }); paint(true); }, back = () => { const s = ui.stack.pop(); paint(); scrollTo(0, s?.y ?? 0); };
const plan = () => st.plans.at(-1), sheet = id => st.plans.flatMap(p => p.sheets).find(s => s.id === id);
const exd = name => st.ex[C.key(name)] ??= { note: null, photos: [], rest: null }, note = e => st.ex[C.key(e.name)]?.note ?? e.mine ?? '';
// Carichi attuali di un esercizio: quelli scritti a mano o usati per ultimi
const weights = e => { const r = C.lastRun(st.logs, e.id, e.name); return e.sets.map((s, i) => C.startWeight(s, i, r, st.w)); };
const nowSets = e => { const w = weights(e); return e.sets.map((s, i) => ({ ...s, weight: w[i] })); };
const title = s => s.title || 'Scheda ' + s.code;
const day = d => { const n = Math.round((C.day0(d) - C.day0(Date.now())) / 864e5); return n === 0 ? 'Oggi' : n === 1 ? 'Domani' : n === -1 ? 'Ieri' : new Date(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }); };
const hm = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), mins = l => Math.max(0, Math.round((l.end - l.start) / 6e4));
const pos = (t = Date.now()) => C.cyclePos(plan().cycle, st.anchor, t), kind = (t = Date.now()) => { const p = pos(t); return p === null ? null : plan().cycle[p]; };
const dkey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const on = id => !!st.checks[dkey()]?.[id], doneToday = () => st.logs.some(l => +C.day0(l.start) === +C.day0(Date.now()));
const techLine = (e, sup) => { const t = [sup && 'Superserie', ...e.tech.map(x => C.TECH[x])].filter(Boolean); return t.length ? `<p class="acc sm b">${esc(t.join(', '))}</p>` : ''; };
const badge = (c, xl) => `<span class="badge${xl ? ' xl' : ''}">${esc(c)}</span>`;
const head = (t, right = '', h = 2) => `<div class="top">${ui.stack.length ? `<button class="ic" data-a="back" aria-label="Indietro">${ico.back}</button>` : ''}<h${h}>${esc(t)}</h${h}>${right}</div>`;
const seg = (act, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-a="${act}:${v}" aria-pressed="${v == cur}">${l}</button>`).join('')}</div>`;
const sw = (act, on, l) => `<label class="sw"><span>${l}</span><input type="checkbox" data-c="${act}" ${on ? 'checked' : ''}></label>`;
const photos = (e, act) => e.photos?.length ? `<div class="ph">${e.photos.map(p => `<button data-a="photo:${esc(act)}:${esc(p)}" aria-label="Apri foto"><img data-ph="${esc(p)}" alt="Regolazione del macchinario"></button>`).join('')}</div>` : '';
const addPhoto = act => `<label class="btn">Aggiungi foto<input type="file" accept="image/*" multiple hidden data-f="${esc(act)}"></label>`;

const check = (id, name, sub) => `<button class="row ck" data-a="ck:${esc(id)}" aria-pressed="${on(id)}"><span class="box">${ico.ok}</span><span class="g"><span class="b">${esc(name)}</span>${sub ? `<br><span class="sm dim">${esc(sub)}</span>` : ''}</span></button>`;
const suppToday = k => plan().supp.filter(s => !s.train || k !== 'off' || st.live || doneToday());
const cycleName = i => { const c = plan().cycle; return c[i] === 'off' ? 'OFF' : c.slice(0, i + 1).filter(x => x === 'on').length + '° giorno ON'; };
const cyclePick = () => `<div class="card"><h2>Oggi che giorno è?</h2><p class="dim sm">Da qui l'app conta da sola: 2 giorni ON, 1 OFF, anche se salti l'allenamento.</p>${plan().cycle.map((k, i) => `<button class="btn ${pos() === i ? 'p' : ''}" data-a="anchor:${i}">${cycleName(i)}</button>`).join('')}</div>`;
const groups = m => (m.groups ?? []).map(g => `<div><p class="acc sm b">${esc(g.t)}</p>${g.o.length > 1 ? `<ul>${g.o.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(g.o[0])}</p>`}</div>`).join('');
const mealsOf = (p, k) => p.diet[k].map(m => m.ref ? { ...m, groups: m.ref === 'spu' ? p.snack[k] : p.diet[k].find(x => x.id === m.ref).groups } : m);
const exRow = e => `<div class="row" style="padding:4px 0"><span class="g">${esc(e.name)}</span><span class="dim sm" style="text-align:right;max-width:46%">${esc(C.summary(e.sets).split(' · ')[0])}</span></div>`;

// ---------- Schermate
const V = {
  lock() { return `<div class="top"><h1>GymTrack</h1></div><div class="card"><h2>Inserisci il tuo codice</h2><p class="dim">Serve una volta sola. Senza, scheda e dieta online restano illeggibili.</p><input id="code" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" aria-label="Codice"><p id="cerr" class="bad" role="alert"></p><button class="btn p" data-a="unlock">Apri</button></div>${embedded || standalone ? '' : `<div class="card"><p class="b">Prima mettila nella schermata Home</p><p class="sm dim">In Safari tocca Condividi, poi Aggiungi alla schermata Home. Apri GymTrack da quell'icona e inserisci lì il codice: i dati di Safari e quelli dell'icona sono separati.</p></div>`}<label class="btn">Ripristina una copia<input type="file" accept=".json,application/json" hidden data-f="restore"></label>`; },
  home() {
    const k = kind(), p = plan(), n = C.nextSheet(p.sheets, st.logs), did = doneToday();
    let h = `<div class="top"><h1>Oggi</h1>${k ? `<button class="pill ${k}" data-a="cycle">${esc(cycleName(pos()))}</button>` : ''}</div>`;
    if (embedded) h += `<div class="card"><p class="b">Anteprima</p><p class="sm dim">Qui i dati possono andare persi. Per la palestra usa l'app su GitHub.</p></div>`;
    if (!st.anchor) h += cyclePick();
    if (st.live) h += resume();
    else h += `<div class="card"><div class="row"><div class="g"><p class="acc b">${did ? 'Fatto per oggi. Prossima scheda' : k === 'off' ? 'Oggi riposo. Prossima scheda' : 'Allenamento di oggi'}</p><h2 style="font-size:28px">${esc(title(n))}</h2></div>${badge(n.code, 1)}</div><div>${n.exercises.map(exRow).join('')}</div>${did || k === 'off' ? `<button class="btn" data-a="start:${esc(n.id)}">Allenati comunque</button>` : `<button class="btn p" data-a="start:${esc(n.id)}">Inizia allenamento</button>`}<button class="link" data-a="pick">Scegli un'altra scheda</button></div>`;
    h += `<div class="card"><h3>Integratori</h3>${suppToday(k).map(s => check(s.id, s.name, s.at)).join('')}</div>`;
    if (k) h += `<div class="card"><h3>Pasti, giorno ${k.toUpperCase()}</h3>${mealsOf(p, k).map(m => check('m-' + m.id, m.name)).join('')}<button class="btn" data-a="tab:diet">Cosa mangiare</button></div>`;
    if (!embedded && st.logs.length >= 5 && Date.now() - (st.backup ?? 0) > 30 * 864e5) h += `<div class="card"><p class="b">Fai una copia dei dati</p><p class="sm dim">Carichi e note stanno solo su questo telefono.</p><button class="btn" data-a="export">Salva una copia</button></div>`;
    return h;
  },
  sheets() { const p = plan(), old = st.plans.slice(0, -1).reverse(); return `<div class="top"><h1>Scheda</h1></div><p class="dim">${esc(p.name)}</p>${sheetCards(p)}${old.length ? `<h3 class="dim">Piani precedenti</h3>${old.map(x => `<button class="card" data-a="old:${esc(x.id)}"><div class="row"><span class="g b">${esc(x.name)}</span><span class="dim">${x.sheets.length} schede</span></div></button>`).join('')}` : ''}`; },
  old(id) { const p = st.plans.find(x => x.id === id); return !p ? head('Piano non trovato') : head(p.name) + sheetCards(p) + ['on', 'off'].map(k => `<h2>Dieta, giorno ${k.toUpperCase()}</h2>` + dietCards(p, k)).join(''); },
  sheet(id) {
    const s = sheet(id); if (!s) return head('Scheda non trovata'); const cur = plan().sheets.includes(s);
    return head(`${s.code} · ${title(s)}`) + s.exercises.map(e => { const l = C.lastSets(st.logs, e.id, e.name); return `<button class="card" data-a="exercise:${esc(id)}:${esc(e.id)}"><div><h3>${esc(e.name)}</h3><p class="dim">${esc(C.summary(nowSets(e)))}${e.unit ? ' ' + esc(e.unit) : ''}</p>${techLine(e, e.linked)}${e.cues ? `<p class="sm">${esc(e.cues)}</p>` : ''}${note(e) ? `<p class="sm dim pre">${esc(note(e))}</p>` : ''}${l.length && !e.noload ? `<p class="sm good b">Ultima: ${l.map(r => esc(C.resLabel(r))).join(', ')}</p>` : ''}</div></button>`; }).join('') + (cur ? `<button class="btn p" data-a="start:${esc(id)}">${st.live ? "Torna all'allenamento in corso" : 'Inizia allenamento'}</button>` : '');
  },
  exercise(sid, eid) {
    const e = sheet(sid)?.exercises.find(x => x.id === eid); if (!e) return head('Esercizio non trovato'); const k = C.key(e.name), d = st.ex[k], last = C.lastSets(st.logs, e.id, e.name), W = weights(e), at = `${sid}:${eid}`;
    return head(e.name) + `<div class="card"><h3>${e.noload ? 'Programma' : `Serie e carichi${e.unit ? ', kg ' + esc(e.unit) : ''}`}</h3>${e.sets.map((s, i) => `<div class="row"><span class="dim">${i + 1}</span><span class="g">${esc(C.tLabel(s.target))}${s.target.kind === 'reps' ? ' rip' : ''}${s.note ? `<br><span class="sm dim">${esc(s.note)}</span>` : ''}${s.weight && s.weight !== W[i] ? `<br><span class="sm dim">Scheda: ${C.kg(s.weight)}</span>` : ''}</span>${e.noload ? '' : `<span class="wst"><button data-a="wadd:${at}:${i}:-1" aria-label="Diminuisci serie ${i + 1}">−</button><input data-i="wset:${at}:${i}" inputmode="decimal" value="${W[i] ? C.num(W[i]) : ''}" placeholder="–" aria-label="Carico serie ${i + 1} in kg" autocomplete="off"><button data-a="wadd:${at}:${i}:1" aria-label="Aumenta serie ${i + 1}">+</button></span>`}</div>`).join('')}${e.noload ? '' : `<button class="btn" data-a="wall:${at}">+${C.kg(st.prefs.step)} a tutte le serie</button><p class="sm dim">Il prossimo allenamento parte da questi carichi.</p>`}${techLine(e, e.linked)}${e.cues ? `<p>${esc(e.cues)}</p>` : ''}</div>
      <div class="card"><label class="f">Le mie note<textarea data-i="exnote:${esc(k)}" placeholder="Es. sedile 4, presa larga">${esc(note(e))}</textarea></label></div>
      <div class="card"><h3>Recupero</h3><div class="chips">${[null, ...RESTS].map(r => `<button class="chip" data-a="exrest:${esc(k)}:${r ?? ''}" aria-pressed="${(d?.rest ?? null) === r}">${r ? r + ' s' : 'Non indicato'}</button>`).join('')}</div></div>
      <div class="card"><h3>Regolazioni del macchinario</h3>${photos(d ?? {}, k)}${addPhoto(k)}</div>${last.length ? `<div class="card"><h3>Ultima volta</h3>${last.map(r => `<p>${esc(C.resLabel(r))}${r.note ? `<br><span class="sm dim">${esc(r.note)}</span>` : ''}</p>`).join('')}</div>` : ''}`;
  },
  diet() { const k = ui.diet ?? kind() ?? 'on'; return `<div class="top"><h1>Dieta</h1></div>${seg('diet', k, [['on', 'Giorno ON'], ['off', 'Giorno OFF']])}${kind() ? `<p class="dim">Oggi è un giorno ${kind().toUpperCase()}.</p>` : ''}${dietCards(plan(), k)}<div class="card"><h3>Integratori</h3>${plan().supp.map(s => `<div><p class="b">${esc(s.name)}</p><p class="sm dim">${esc(s.at)}</p></div>`).join('')}<button class="btn" data-a="remind">Promemoria</button></div>`; },
  remind() {
    const t = st.times, f = (k, l) => `<label class="f">${l}<input type="time" data-s="time:${k}" value="${esc(t[k])}"></label>`;
    return head('Promemoria') + `<p class="dim">L'app prepara un file da aprire con il Calendario: gli avvisi arrivano anche a telefono bloccato e con l'app chiusa.</p><div class="card">${f('morning', 'Colazione')}${f('evening', 'Cena')}${f('gym', 'Inizio allenamento')}<p class="sm dim">Per l'allenamento gli avvisi arrivano 30 minuti prima e un'ora e mezza dopo l'inizio, solo nei giorni ON.</p></div>${st.anchor ? '' : cyclePick()}${embedded ? '<p class="dim">Non disponibile in anteprima.</p>' : `<button class="btn p" data-a="ics" ${st.anchor ? '' : 'disabled'}>Crea i promemoria</button>`}<div class="card"><p class="sm dim">Se cambi orari o sequenza, elimina i vecchi eventi dal Calendario prima di aggiungere quelli nuovi, altrimenti ricevi avvisi doppi.</p></div>`;
  },
  cycle() { return head('Sequenza ON e OFF') + cyclePick() + (st.anchor ? `<div class="card"><h3>Prossimi giorni</h3>${[0, 1, 2, 3, 4, 5, 6].map(i => { const d = C.addD(C.day0(Date.now()), i); return `<div class="row"><span class="g">${esc(day(d))}</span><span class="pill ${kind(d)}">${kind(d).toUpperCase()}</span></div>`; }).join('')}</div>` : ''); },
  history() {
    const h = `<div class="top"><h1>Storico</h1></div>${seg('hist', ui.hist, [['log', 'Allenamenti'], ['prog', 'Progressi']])}`;
    if (!st.logs.length) return h + `<div class="card dim">Gli allenamenti conclusi compariranno qui.</div>`;
    if (ui.hist === 'prog') return h + progress();
    let m = ''; return h + [...st.logs].sort((a, b) => b.start - a.start).map(l => { const k = new Date(l.start).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }), t = k === m ? '' : `<h3 class="dim" style="text-transform:capitalize">${k}</h3>`; m = k; return t + `<button class="card" data-a="log:${esc(l.id)}"><div class="row">${badge(l.code)}<div class="g"><h3 class="one">${esc(title(l))}</h3><p class="sm dim">${esc(day(l.start))}, ${hm(l.start)}</p></div><div class="sm" style="text-align:right">${mins(l)} min<br><span class="dim">${C.logSets(l).length} serie</span></div></div></button>`; }).join('');
  },
  log(id) {
    const l = st.logs.find(x => x.id === id); if (!l) return head('Allenamento non trovato');
    return head(title(l)) + `<p class="dim">${esc(new Date(l.start).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}, dalle ${hm(l.start)} alle ${hm(l.end)}</p>` + logBody(l) + `<button class="btn d" data-a="logrm:${esc(id)}">Elimina allenamento</button>`;
  },
  me() {
    const p = st.prefs;
    return `<div class="top"><h1>Altro</h1></div><button class="card" data-a="cycle"><div class="row"><span class="g b">Sequenza ON e OFF</span><span class="dim">${st.anchor ? 'Oggi ' + esc(cycleName(pos())) : 'Da impostare'}</span></div></button><button class="card" data-a="remind"><div class="row"><span class="g b">Promemoria integratori</span></div></button>
      <div class="card"><h3>Durante l'allenamento</h3><label class="f">Incremento del carico<select data-s="step">${[.5, 1, 1.25, 2, 2.5, 5].map(v => `<option value="${v}" ${v === p.step ? 'selected' : ''}>${C.kg(v)}</option>`).join('')}</select></label>
      <label class="f">Se il recupero non è indicato<select data-s="frest"><option value="0">Non avviarlo</option>${RESTS.map(v => `<option value="${v}" ${v === p.rest ? 'selected' : ''}>${v} secondi</option>`).join('')}</select></label>${sw('wake', p.wake, 'Schermo sempre acceso')}${sw('sound', p.sound, 'Suono a fine recupero')}</div>
      <div class="card"><h3>Aspetto</h3>${seg('theme', p.theme, [['dark', 'Scuro'], ['light', 'Chiaro'], ['auto', 'Automatico']])}</div>
      <div class="card"><h3>I tuoi dati</h3><p class="sm dim">Carichi, note, foto e storico stanno solo su questo telefono. Eliminando l'app li perdi: ogni tanto salva una copia.</p>${embedded ? '' : `<button class="btn" data-a="export">Salva una copia</button>`}<label class="btn">Ripristina una copia<input type="file" accept=".json,application/json" hidden data-f="restore"></label>${st.backup ? `<p class="sm dim">Ultima copia: ${esc(day(st.backup).toLowerCase())}</p>` : ''}</div>
      <div class="card"><p class="sm dim">Piano attuale: ${esc(plan().name)}</p><button class="btn" data-a="update">Cerca aggiornamenti</button><button class="btn" data-a="recode">Cambia codice</button></div>`;
  },
  done(id) { const l = st.logs.find(x => x.id === id); return !l ? '' : `<div class="c" style="padding:20px 0"><p class="good b">Allenamento salvato</p><h1>${esc(title(l))}</h1></div>${logBody(l)}<p class="dim c">La prossima volta riparti da questi carichi.</p><button class="btn p" data-a="closeDone">Chiudi</button>`; },
};
const resume = () => { const [a, b] = C.live.count(st.live); return `<button class="card" data-a="live"><div class="row">${badge(st.live.code)}<div class="g"><h3>Allenamento in corso</h3><p class="dim">${a} di ${b} serie</p></div><span class="acc b">Riprendi</span></div></button>`; };
const sheetCards = p => p.sheets.map(s => `<button class="card" data-a="sheet:${esc(s.id)}"><div class="row">${badge(s.code)}<div class="g"><h3>${esc(title(s))}</h3><p class="dim sm">${s.exercises.length} esercizi</p></div></div></button>`).join('');
const dietCards = (p, k) => { const seen = new Map(); for (const m of mealsOf(p, k)) { const g = JSON.stringify(m.groups); seen.has(g) ? seen.get(g).names.push(m.name) : seen.set(g, { names: [m.name], m }); } return [...seen.values()].map(({ names, m }) => `<div class="card"><h2>${esc(names.map((n, i) => i ? n.toLowerCase() : n).join(' e '))}</h2>${groups(m)}</div>`).join(''); };
function logBody(l) {
  const s = C.logSets(l), prev = st.logs.filter(x => x.sheetId === l.sheetId && x.start < l.start).reduce((a, b) => !a || b.start > a.start ? b : a, null), dv = prev ? Math.round(C.volume(s) - C.volume(C.logSets(prev))) : 0;
  return `<div class="card g3"><div class="kv"><b>${mins(l)}</b><span class="dim sm">minuti</span></div><div class="kv"><b>${s.length}</b><span class="dim sm">serie</span></div><div class="kv"><b>${C.num(Math.round(C.volume(s)))}</b><span class="dim sm">kg totali</span></div></div>` +
    (prev && dv ? `<p class="b sm ${dv > 0 ? 'good' : 'bad'}">${dv > 0 ? '+' : '−'}${C.kg(Math.abs(dv))} rispetto alla volta prima (${esc(day(prev.start).toLowerCase())})</p>` : '') +
    `<div class="card"><label class="f">Note sulla sessione<textarea data-i="lnote:${esc(l.id)}" placeholder="Com'è andata?">${esc(l.note)}</textarea></label></div>` +
    l.exercises.map(e => { const b = C.lastSets(st.logs, e.sourceId, e.name, l.start); return `<div class="card"><h3>${esc(e.name)}</h3>${e.sets.map((r, i) => { const c = C.compare(r, b[i]), pl = r.planned, off = pl && pl.target.kind !== 'open' && ((pl.weight ?? null) !== (r.weight ?? null) || r.value < pl.target.low || (pl.target.high && r.value > pl.target.high)); return `<div><div class="row"><span class="dim">${i + 1}</span><span class="g">${esc(C.resLabel(r))}</span>${b.length ? `<span class="sm b ${c.trend === 'better' ? 'good' : c.trend === 'worse' ? 'bad' : 'dim'}">${esc(c.label)}</span>` : ''}</div>${off ? `<p class="sm dim">Programmato: ${pl.weight ? C.kg(pl.weight) + ' × ' : ''}${esc(C.tLabel(pl.target))}</p>` : ''}${r.note ? `<p class="sm dim">${esc(r.note)}</p>` : ''}</div>`; }).join('')}${e.note ? `<p class="sm dim">${esc(e.note)}</p>` : ''}</div>`; }).join('');
}
function progress() {
  const rec = C.records(st.logs), x = rec.find(r => r.key === ui.ex) ?? rec[0], avail = Object.entries(C.METRICS).filter(([, m]) => x.list.some(r => m[2](r.sets) > 0)), mk = avail.some(([k]) => k === ui.metric) ? ui.metric : avail[0]?.[0] ?? 'reps', M = C.METRICS[mk];
  const pts = x.list.map(r => ({ t: r.t, v: M[2](r.sets) })).filter(p => p.v > 0), p = C.period(st.logs, ui.days, Date.now()), b = C.best(x.list), r = (l, a, z, u = '') => `<div class="row"><span class="g">${l}</span><b>${C.num(Math.round(a))}${u}</b><span class="sm ${a > z ? 'good' : 'dim'}">prima ${C.num(Math.round(z))}</span></div>`;
  return `<div class="card">${seg('days', ui.days, [[30, '30 giorni'], [90, '3 mesi'], [365, '1 anno']])}${r('Allenamenti', p.now.n, p.before.n)}${r('Volume', p.now.vol, p.before.vol, ' kg')}${r('Ripetizioni', p.now.reps, p.before.reps)}<p class="sm dim">Confronto con il periodo precedente. In totale: ${st.logs.length} allenamenti.</p></div>
    <div class="card"><select data-s="ex" aria-label="Esercizio">${rec.map(e => `<option value="${esc(e.key)}" ${e === x ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select><div class="chips">${avail.map(([k, m]) => `<button class="chip" data-a="metric:${k}" aria-pressed="${k === mk}">${m[0]}</button>`).join('')}</div>
    ${pts.length ? `<div class="row"><h1 class="g">${C.num(pts.at(-1).v)} ${M[1]}</h1>${pts.length > 1 ? `<span class="dim sm">${pts.at(-1).v >= pts[0].v ? '+' : '−'}${C.num(Math.abs(pts.at(-1).v - pts[0].v))} ${M[1]} dal primo</span>` : ''}</div>` : ''}${pts.length > 1 ? chart(pts, M) : '<p class="sm dim">Il grafico comparirà dal secondo allenamento.</p>'}
    ${b ? `<div class="row"><span class="g acc b">Migliore serie</span><span>${esc(C.resLabel(b.s))}, ${new Date(b.t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>` : ''}</div>`;
}
function chart(p, M) {
  const W = 340, H = 200, L = 40, R = 10, T = 14, B = 26, lo = Math.min(...p.map(x => x.v)), hi = Math.max(...p.map(x => x.v)), pad = (hi - lo || hi || 1) * .15, a = Math.max(0, lo - pad), z = hi + pad, t0 = p[0].t, t1 = p.at(-1).t;
  const X = t => L + (t - t0) / (t1 - t0 || 1) * (W - L - R), Y = v => H - B - (v - a) / (z - a) * (H - T - B), d = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  return `<svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="${M[0]}: da ${C.num(p[0].v)} a ${C.num(p.at(-1).v)} ${M[1]}"><g fill="var(--dim)" font-size="11">${[...new Set([lo, hi])].map(v => `<path d="M${L} ${Y(v)}H${W - R}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${C.num(Math.round(v * 10) / 10)}</text>`).join('')}<text x="${L}" y="${H - 6}">${d(t0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${d(t1)}</text></g><polyline points="${p.map(x => `${X(x.t)},${Y(x.v)}`).join(' ')}" fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linejoin="round"/>${p.map(x => `<circle cx="${X(x.t)}" cy="${Y(x.v)}" r="${p.length > 30 ? 2 : 4}" fill="var(--acc)"><title>${d(x.t)}: ${C.num(x.v)} ${M[1]}</title></circle>`).join('')}</svg>`;
}

const unit = c => c.target.kind === 'time' && c.target.low >= 60 && c.target.low % 60 === 0 ? 60 : 1, orig = id => st.plans.flatMap(p => p.sheets.flatMap(s => s.exercises)).find(e => e.id === id);
function liveView() {
  const w = st.live, { e, s } = w.cur, x = w.exercises[e], c = x.sets[s], [a, b] = C.live.count(w), [ga, gb] = C.live.group(w, e), k = C.key(x.name), prev = x.prev[s], timed = c.target.kind === 'time', U = unit(c), free = c.target.kind === 'open', rpq = c.target.kind === 'rp';
  const known = [...new Set([...x.prev.map(p => p.weight), ...x.sets.map(q => q.planned?.weight)].filter(v => v > 0))].sort((p, q) => p - q), quick = !x.noload && known.length ? [...known, known.at(-1) + st.prefs.step] : [];
  const cmp = prev && C.compare({ kind: timed ? 'time' : 'reps', value: c.value, weight: c.weight }, prev);
  return `<div class="top"><button class="ic" data-a="min" aria-label="Riduci">${ico.down}</button><div class="g c" style="flex:1"><b>Scheda ${esc(w.code)}</b><p class="sm dim"><span id="el">${C.clock((Date.now() - w.start) / 1000)}</span> · ${a}/${b} serie</p></div><button class="link" data-a="end">Fine</button></div>
    <div class="row"><button class="ic" data-a="lgo:${e - 1}" ${e ? '' : 'disabled'} aria-label="Esercizio precedente">${ico.back}</button><h2 class="g c">${esc(x.name)}</h2><button class="ic" data-a="lgo:${e + 1}" ${e < w.exercises.length - 1 ? '' : 'disabled'} aria-label="Esercizio successivo">${ico.next}</button></div>
    <div class="c"><button class="link" data-a="llist">Esercizio ${e + 1} di ${w.exercises.length}</button>${techLine({ tech: x.tech.filter(t => t !== 'restPause') }, gb > ga)}${gb > ga ? `<p class="sm dim">${esc(w.exercises.slice(ga, gb + 1).map(q => q.name).join(' + '))}</p>` : ''}${x.cues ? `<p class="dim">${esc(x.cues)}</p>` : ''}</div>
    ${x.prev.length ? `<div class="card c" style="gap:4px;padding:12px"><p class="acc sm b">Ultimo allenamento</p><p class="b">${x.prev.map(p => esc(C.resLabel(p))).join(', ')}</p></div>` : ''}
    <div class="dots">${x.sets.map((q, i) => `<button class="${q.done ? 'ok' : ''} ${i === s ? 'on' : ''}" data-a="lset:${i}" aria-label="Serie ${i + 1}${q.done ? ', completata' : ''}">${q.done ? '✓' : i + 1}</button>`).join('')}</div>
    <p class="c b">Serie ${s + 1} di ${x.sets.length}${free ? '' : rpq ? ' · rest-pause' : ` · obiettivo ${esc(C.tLabel(c.target))}`}${cmp && !free && cmp.trend !== 'new' ? `<br><span id="cmp" class="sm ${cmp.trend === 'better' ? 'good' : cmp.trend === 'worse' ? 'bad' : 'dim'}">${esc(cmp.label)} sull'ultima volta</span>` : ''}</p>
    ${free ? '' : `<div class="card">${x.noload ? '' : `<div class="c"><p class="dim sm b">Carico, kg ${esc([x.unit, c.hint].filter(Boolean).join(' '))}</p><div class="st"><button data-a="lw:-1" aria-label="Diminuisci carico">−</button><input id="lw" data-i="lw" inputmode="decimal" value="${c.weight ? C.num(c.weight) : ''}" placeholder="0" aria-label="Carico in kg" autocomplete="off"><button data-a="lw:1" aria-label="Aumenta carico">+</button></div></div>`}
    ${quick.length ? `<div class="chips">${quick.map(v => `<button class="chip" data-a="lwq:${v}" aria-pressed="${c.weight === v}">${C.kg(v)}</button>`).join('')}</div>` : ''}
    <div class="c"><p class="dim sm b">${timed ? 'Durata, ' + (U > 1 ? 'minuti' : 'secondi') : rpq ? 'Ripetizioni totali, pause comprese' : 'Ripetizioni'}</p><div class="st"><button data-a="lv:-1" aria-label="Diminuisci">−</button><input id="lv" data-i="lv" inputmode="numeric" value="${c.value ? C.num(c.value / U) : ''}" placeholder="0" aria-label="${timed ? 'Secondi' : 'Ripetizioni'}" autocomplete="off"><button data-a="lv:1" aria-label="Aumenta">+</button></div></div></div>`}
    <button class="btn p" style="min-height:70px" data-a="ldone">${c.done ? 'Aggiorna serie' : free || x.noload ? 'Fatto' : 'Serie completata'}</button>
    <div class="g2">${c.done ? '<button class="btn" data-a="lundo">Annulla serie</button>' : ''}<button class="btn" data-a="ladd">Aggiungi serie</button></div>
    <input data-i="lsnote" value="${esc(c.note)}" placeholder="Nota per questa serie" aria-label="Nota per questa serie" autocomplete="off">
    <div class="card"><table><thead><tr><th></th><th>Programma</th><th>Ultima</th><th>Oggi</th></tr></thead><tbody>${x.sets.map((q, i) => `<tr class="${i === s ? 'on' : ''}"><td class="dim">${i + 1}</td><td>${q.planned ? (q.planned.weight ? C.kg(q.planned.weight) + ' × ' : '') + esc(C.tLabel(q.planned.target)) : '–'}</td><td>${x.prev[i] ? esc(C.resLabel(x.prev[i])) : '–'}</td><td class="${q.done ? 'good' : 'dim'}">${q.done ? esc(C.resLabel({ ...q, kind: q.target.kind })) : '–'}</td></tr>`).join('')}</tbody></table>${x.prev.some(p => p.weight) && x.sets.some(q => !q.done) ? `<button class="btn" data-a="lcopy">Copia i carichi dell'ultima volta</button>` : ''}</div>
    
    <div class="card"><label class="f">Le mie note<textarea data-i="exnote:${esc(k)}" placeholder="Es. sedile 4, presa larga">${esc(st.ex[k]?.note ?? orig(x.id)?.mine ?? '')}</textarea></label><label class="f">Note sulla sessione<textarea data-i="lnotew" placeholder="Come sta andando?">${esc(w.note)}</textarea></label></div><div class="card"><h3>Regolazioni</h3>${photos(st.ex[k] ?? {}, k)}${addPhoto(k)}</div>`;
}
const manual = () => st.live.exercises[st.live.cur.e].rest || 90;
function restBar() {
  const t = st.live.timer, now = Date.now(), stale = t && t.end !== null && now - t.end > 6e4;
  if (!t || stale) return `<div class="rest" id="rb" data-k="none"><div class="g2"><button class="btn" data-a="tstart:${manual()}">Recupero ${C.clock(manual())}</button><button class="btn" data-a="tdur">Altra durata</button></div></div>`;
  const l = C.timer.left(t, now), fin = l <= 0;
  return `<div class="rest ${fin ? 'fin' : ''}" id="rb" data-k="${fin ? 'fin' : t.end === null ? 'pause' : 'run'}"><div>${fin ? '' : `<div class="bar"><i id="tb"></i></div>`}<div class="row"><div class="g"><p class="sm dim b">${fin ? 'Recupero finito' : t.end === null ? 'In pausa' : 'Recupero'}</p><p class="big" id="tm" role="timer">${fin ? 'Vai!' : C.clock(Math.ceil(l))}</p></div>${fin ? '' : `<button class="ic" style="width:60px;height:60px" data-a="tpause" aria-label="${t.end === null ? 'Riprendi' : 'Pausa'}">${t.end === null ? ico.play : ico.pause}</button>`}<button class="ic" style="width:60px;height:60px;${fin ? 'background:#0002' : ''}" data-a="tstop" aria-label="Interrompi recupero">${ico.x}</button></div>${fin ? '' : `<div class="g3"><button class="btn" data-a="tadd:-15">−15 s</button><button class="btn" data-a="tadd:15">+15 s</button><button class="btn" data-a="tdur">Durata</button></div>`}</div></div>`;
}

// ---------- Disegno
function paint(topScroll) {
  document.documentElement.dataset.t = st.prefs.theme;
  $('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  if (!st.plans.length) { $('#app').innerHTML = `<main>${V.lock()}</main>`; return; }
  const L = ui.liveOpen && st.live, s = top_();
  $('#app').innerHTML = L ? `<main class="livep">${liveView()}</main>${restBar()}` : ui.done ? `<main>${V.done(ui.done)}</main>` :
    `<main>${s ? V[s.n](...s.a) : V[ui.tab]()}</main><nav class="tabs" aria-label="Sezioni">${[['home', 'Oggi', 'home'], ['sheets', 'Scheda', 'gym'], ['diet', 'Dieta', 'food'], ['history', 'Storico', 'hist'], ['me', 'Altro', 'me']].map(([k, l, i]) => `<button data-a="tab:${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${ico[i]}<span>${l}</span></button>`).join('')}</nav>`;
  if (topScroll) scrollTo(0, 0);
  hydrate(); tick(); wake();
}
const cache = new Map();
async function hydrate(root = document) { for (const i of root.querySelectorAll('img[data-ph]')) { const k = i.dataset.ph; try { if (!cache.has(k)) cache.set(k, await get('p:' + k)); const v = cache.get(k); if (/^data:image\/jpeg;base64,/.test(v ?? '')) i.src = v; } catch { /* senza archivio non ci sono foto */ } } }
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3500); }
/** Finestra con pulsanti. Restituisce il valore scelto, o null se chiusa. */
function ask(t, text, btns, extra = '') {
  return new Promise(ok => {
    const d = $('#dlg'); let v = null;
    d.innerHTML = `<div><h2>${esc(t)}</h2>${text ? `<p class="dim">${esc(text)}</p>` : ''}${extra}${btns.map(([l, , c], i) => `<button class="btn ${c ?? ''}" data-b="${i}">${esc(l)}</button>`).join('')}<button class="btn" data-b="x">Annulla</button></div>`;
    d.onclick = e => { const b = e.target.closest('[data-b]'); if (b) { v = btns[b.dataset.b]?.[1] ?? null; d.close(); } else if (e.target === d) d.close(); };
    d.onclose = () => ok(v); d.showModal(); hydrate(d);
  });
}

// ---------- Timer: il tempo si ricava dall'orologio, quindi resta giusto anche dopo una sospensione
let rung = null, ac = null, lock = null;
function tick() {
  const w = st.live; if (!w) return;
  const t = w.timer, now = Date.now();
  if (t?.end && t.end <= now && rung !== t.end) { rung = t.end; if (now - t.end < 3000) ring(); }
  if (!ui.liveOpen) return;
  const el = $('#el'); if (el) el.textContent = C.clock((now - w.start) / 1000);
  const rb = $('#rb'); if (!rb) return;
  const l = t ? C.timer.left(t, now) : 0, k = !t || (t.end !== null && now - t.end > 6e4) ? 'none' : l <= 0 ? 'fin' : t.end === null ? 'pause' : 'run';
  if (rb.dataset.k !== k) { rb.outerHTML = restBar(); return; }
  if (k === 'run' || k === 'pause') { $('#tm').textContent = C.clock(Math.ceil(l)); $('#tb').style.width = Math.min(100, 100 - l / t.dur * 100) + '%'; }
}
setInterval(tick, 250);
function ring() {
  navigator.vibrate?.([300, 150, 300]);
  if (!st.prefs.sound || !ac) return;
  ac.resume?.();
  [0, .28, .56].forEach((d, i) => { const o = ac.createOscillator(), g = ac.createGain(), a = ac.currentTime + d; o.frequency.value = i === 2 ? 1175 : 880; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(.5, a + .02); g.gain.exponentialRampToValueAtTime(.001, a + .24); o.connect(g).connect(ac.destination); o.start(a); o.stop(a + .26); });
}
// iOS permette il suono solo dopo un tocco
addEventListener('pointerup', () => { try { ac ??= new (self.AudioContext ?? self.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch { /* niente audio */ } });
async function wake() {
  const want = ui.liveOpen && st.live && st.prefs.wake && document.visibilityState === 'visible';
  try { if (want && !lock) { lock = 'wait'; lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!want && lock?.release) { await lock.release(); lock = null; } } catch { lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (Date.now() - lastSync > 6e5) sync(); if (!document.activeElement?.matches('input,textarea,select')) paint(); wake(); } });

// ---------- Azioni
const exOf = (a, b) => sheet(a)?.exercises.find(e => e.id === b), lset = () => st.live.exercises[st.live.cur.e].sets[st.live.cur.s], upd = () => { save(); paint(); };
const A = {
  tab(t) { ui.tab = t; ui.stack = []; ui.diet = null; paint(true); }, back() { back(); }, sheet(id) { ui.tab = 'sheets'; go('sheet', id); }, exercise(a, b) { go('exercise', a, b); }, old(id) { go('old', id); }, log(id) { ui.tab = 'history'; go('log', id); }, remind() { go('remind'); }, cycle() { go('cycle'); },
  hist(v) { ui.hist = v; paint(); }, days(v) { ui.days = +v; paint(); }, metric(v) { ui.metric = v; paint(); }, diet(v) { ui.diet = v; paint(); }, theme(v) { st.prefs.theme = v; upd(); },
  async unlock() {
    const c = $('#code').value, er = $('#cerr'); if (norm(c).length < 20) { er.textContent = 'Il codice ha 20 caratteri.'; return; } er.textContent = 'Un momento…';
    try { st.plans = await fetchPlans(c); st.code = norm(c); lastSync = Date.now(); await save(); paint(true); } catch (e) { er.textContent = e.message === 'codice' ? 'Codice non valido. Controlla e riprova.' : 'Non riesco a scaricare i dati. Serve la connessione.'; }
  },
  async recode() { if (await ask('Inserire un altro codice?', 'Carichi, note e storico restano.', [['Continua', 1]])) { st.plans = []; st.code = ''; ui.stack = []; ui.tab = 'home'; upd(); } },
  async update() { const b = JSON.stringify(st.plans); try { await fetchPlans(st.code); await sync(); if (JSON.stringify(st.plans) === b) toast('Hai già la versione più recente.'); } catch { toast('Non riesco a controllare: serve la connessione.'); } },
  anchor(i) { st.anchor = { day: +C.day0(Date.now()), i: +i }; upd(); toast(`Impostato: oggi ${cycleName(+i)}`); },
  ck(id) { const k = dkey(), d = st.checks[k] ??= {}; if (d[id]) delete d[id]; else d[id] = Date.now(); upd(); },
  wadd(a, b, i, d) { const e = exOf(a, b), s = e.sets[i]; st.w[s.id] = { v: Math.max(0, Math.round(((weights(e)[i] ?? 0) + d * st.prefs.step) * 100) / 100) || null, t: Date.now() }; upd(); },
  wall(a, b) { const e = exOf(a, b), w = weights(e); e.sets.forEach((s, i) => { if (w[i]) st.w[s.id] = { v: Math.round((w[i] + st.prefs.step) * 100) / 100, t: Date.now() }; }); upd(); },
  exrest(k, v) { (st.ex[k] ??= { note: null, photos: [], rest: null }).rest = v ? +v : null; upd(); },
  async pick() { const v = await ask('Quale scheda?', '', plan().sheets.map(s => [`${s.code} · ${title(s)}`, s.id])); if (v) A.start(v); },
  start(id) {
    if (!st.live) { const s = sheet(id); st.live = C.live.make(J(s), e => J(C.lastRun(st.logs, e.id, e.name)), e => e.noload ? 0 : st.ex[C.key(e.name)]?.rest ?? st.prefs.rest, Date.now(), st.w); save(); const pre = plan().supp.find(x => x.when === 'pre'); if (pre && !on(pre.id)) setTimeout(() => toast(`Ricorda: ${pre.name}`), 400); }
    A.live();
  },
  live() { ui.liveOpen = true; paint(true); }, min() { ui.liveOpen = false; paint(true); },
  lgo(e) { const x = st.live.exercises[+e]; if (!x) return; const o = x.sets.findIndex(s => !s.done); st.live.cur = { e: +e, s: o < 0 ? x.sets.length - 1 : o }; save(); paint(true); }, lset(i) { st.live.cur.s = +i; upd(); },
  lw(d) { C.live.setWeight(st.live, Math.max(0, Math.round(((lset().weight ?? 0) + d * st.prefs.step) * 100) / 100)); upd(); }, lwq(v) { C.live.setWeight(st.live, +v); upd(); }, lv(d) { const s = lset(); s.value = Math.max(0, s.value + d * (s.target.kind === 'time' ? (unit(s) > 1 ? 60 : 5) : 1)); upd(); },
  ldone() { if (!(lset().value > 0) && lset().target.kind !== 'open') return toast('Inserisci le ripetizioni.'); const e = st.live.cur.e; C.live.complete(st.live, Date.now()); save(); paint(e !== st.live.cur.e); const [a, b] = C.live.count(st.live); if (a === b) toast('Hai finito tutte le serie. Tocca Fine per salvare.'); },
  lundo() { C.live.undo(st.live); upd(); }, ladd() { C.live.addSet(st.live); upd(); }, lcopy() { C.live.copyPrev(st.live); upd(); },
  async llist() { const v = await ask('Esercizi', '', st.live.exercises.map((x, i) => [`${x.sets.every(s => s.done) ? '✓ ' : ''}${x.name} (${x.sets.filter(s => s.done).length}/${x.sets.length})`, [i]])); if (v) A.lgo(v[0]); },
  tstart(s) { st.live.timer = C.timer.start(+s, Date.now()); upd(); }, tstop() { st.live.timer = null; upd(); }, tadd(s) { st.live.timer = C.timer.add(st.live.timer, +s, Date.now()); upd(); },
  tpause() { const t = st.live.timer; st.live.timer = t.end === null ? C.timer.resume(t, Date.now()) : C.timer.pause(t, Date.now()); upd(); },
  async tdur() { const p = ask('Durata del recupero', '', RESTS.map(s => [`${s} secondi`, s]), `<label class="f">Secondi a scelta<input id="tsec" inputmode="numeric" autocomplete="off"></label><button class="btn p" id="tsok">Avvia</button>`); let c = 0; $('#tsok').onclick = () => { c = Math.min(3600, parseInt($('#tsec').value, 10) || 0); if (c > 0) $('#dlg').close(); }; const v = await p; const r = c || v; if (!r || !st.live) return;
    // La durata scelta vale da ora in poi per questo esercizio
    const x = st.live.exercises[st.live.cur.e]; x.rest = r; exd(x.name).rest = r; A.tstart(r); toast(`Recupero di ${r} s salvato per ${x.name}`); },
  async end() {
    const [a, b] = C.live.count(st.live), v = await ask(a === b ? 'Hai finito tutte le serie' : "Terminare l'allenamento?", `${a} di ${b} serie completate.`, [...(a ? [['Termina e salva', 's', 'p']] : []), ["Elimina questo allenamento", 'x', 'd']]);
    if (v === 'x' && a && !(await ask('Eliminare le serie registrate?', '', [['Elimina', 1, 'd']]))) return;
    if (!v) return;
    $('#toast').classList.remove('on');
    if (v === 's') { const l = C.live.toLog(st.live, Date.now()); st.logs.push(l); ui.done = l.id; const po = plan().supp.find(x => x.when === 'post'); if (po && !on(po.id)) setTimeout(() => toast(`Ricorda: ${po.name}`), 400); }
    st.live = null; ui.liveOpen = false; ui.stack = []; ui.tab = 'home'; save(); paint(true);
  },
  closeDone() { ui.done = null; paint(true); },
  async logrm(id) { if (await ask('Eliminare questo allenamento?', 'Sparirà anche dai progressi.', [['Elimina', 1, 'd']])) { st.logs = st.logs.filter(l => l.id !== id); save(); back(); } },
  async photo(k, p) { const v = await ask('Regolazioni', '', [['Elimina foto', 'x', 'd']], `<img data-ph="${esc(p)}" alt="Regolazione del macchinario">`), e = st.ex[k]; if (v && e && await ask('Eliminare questa foto?', '', [['Elimina', 1, 'd']])) { e.photos = e.photos.filter(x => x !== p); upd(); } },
  async ics() { await give(new File([C.ics(plan(), st.anchor, st.times, Date.now())], 'Promemoria integratori.ics', { type: 'text/calendar' })); },
  async export() {
    const ph = {}; for (const e of Object.values(st.ex)) for (const p of e.photos) ph[p] = await get('p:' + p).catch(() => null);
    if (await give(new File([JSON.stringify({ app: 'gymtrack', state: { ...st, code: '' }, photos: ph })], `GymTrack ${dkey()}.json`, { type: 'application/json' }))) { st.backup = Date.now(); upd(); }
  },
};
/** Condivide il file, oppure lo scarica dove la condivisione non c'è. */
async function give(f) { try { if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); } return true; } catch (e) { if (e.name !== 'AbortError') toast('Non riuscito: ' + e.message); return false; } }
// Campi di testo: aggiornano i dati senza ridisegnare, così la tastiera resta aperta
const IN = {
  wset(v, a, b, i, el) { const n = v.trim() ? C.dec(v) : 0; el.classList.toggle('err', n === null); if (n === null) return; st.w[exOf(a, b).sets[i].id] = { v: n || null, t: Date.now() }; return 1; },
  exnote(v, k) { (st.ex[k] ??= { note: null, photos: [], rest: null }).note = v; return 1; },
  lw(v) { const n = v.trim() ? C.dec(v) : 0; if (n !== null) { C.live.setWeight(st.live, n || null); return 1; } }, lv(v) { const s = lset(); s.value = Math.min(9999, Math.round((C.dec(v) ?? 0) * unit(s))); return 1; },
  lsnote(v) { lset().note = v; return 1; }, lnotew(v) { st.live.note = v; return 1; }, lnote(v, id) { st.logs.find(l => l.id === id).note = v; return 1; },
};
const CK = { wake(o) { st.prefs.wake = o; save(); }, sound(o) { st.prefs.sound = o; save(); } };
const SE = { step(v) { st.prefs.step = +v; save(); }, frest(v) { st.prefs.rest = +v; save(); }, ex(v) { ui.ex = v; paint(); }, time(v, k) { if (/^\d\d:\d\d$/.test(v)) { st.times[k] = v; save(); } } };
async function shrink(file) {
  const u = URL.createObjectURL(file);
  try { const i = new Image(); i.src = u; await i.decode(); const k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .8); } finally { URL.revokeObjectURL(u); }
}
async function files(act, list) {
  if (act === 'restore') {
    let d; try { d = JSON.parse(await list[0].text()); } catch { d = null; }
    const s = d?.state; if (d?.app !== 'gymtrack' || !Array.isArray(s?.logs)) return toast('Questo file non è una copia di GymTrack.');
    if (!(await ask('Ripristinare questa copia?', `Contiene ${s.logs.length} allenamenti. Sostituisce carichi, note e storico di questo telefono.`, [['Ripristina', 1, 'd']]))) return;
    for (const [k, v] of Object.entries(d.photos ?? {})) if (typeof v === 'string') await put('p:' + k, v);
    // Dalla prima versione dell'app si recupera lo storico
    const code = st.code, plans = st.plans; st = s.v === 2 ? load(s) : { ...fresh(), logs: s.logs }; st.code = code; if (plans.length) st.plans = plans; else if (!code) st.plans = [];
    ui.stack = []; ui.tab = 'home'; await save(); paint(true); return toast('Copia ripristinata');
  }
  const e = st.ex[act] ??= { note: null, photos: [], rest: null };
  for (const f of list) try { const id = C.uid(); await put('p:' + id, await shrink(f)); e.photos.push(id); } catch { toast('Una foto non è stata salvata.'); }
  upd();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const [n, ...a] = b.dataset.a.split(':'); A[n]?.(...a); });
document.addEventListener('input', e => { const d = e.target.dataset?.i; if (!d) return; const [n, ...a] = d.split(':'); if (IN[n](e.target.value, ...a, e.target)) save(); });
document.addEventListener('change', e => { const t = e.target, d = t.dataset; if (d.c) { const [n, ...a] = d.c.split(':'); CK[n](t.checked, ...a); } else if (d.s) { const [n, ...a] = d.s.split(':'); SE[n](t.value, ...a); } else if (d.f && t.files.length) { files(d.f, [...t.files]); t.value = ''; } });

document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'code') A.unlock(); });

(async () => {
  try {
    db = await open(); const s = await get('state'); if (s?.v === 2) st = load(s);
    navigator.storage?.persist?.();
    // Foto non più collegate a nessun esercizio
    const used = new Set(Object.values(st.ex).flatMap(e => e.photos)); for (const k of await tx('readonly', q => q.getAllKeys())) if (k.startsWith('p:') && !used.has(k.slice(2))) await del(k);
  } catch { setTimeout(() => toast('Archivio non disponibile: i dati non verranno salvati.'), 300); }
  if (st.live) ui.liveOpen = true;
  paint(); sync();
  if (!embedded && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
