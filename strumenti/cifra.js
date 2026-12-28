// Uso: CODICE=... node strumenti/cifra.js cifra piani.json dati.json   |   CODICE=... node strumenti/cifra.js apri dati.json piani.json
// Il codice e il file in chiaro non vanno mai caricati su GitHub.
const fs = require('fs'), { webcrypto: w } = require('crypto'), [, , op, from, to] = process.argv;
const norm = s => s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''), b = u => Buffer.from(u).toString('base64');
const key = async (c, salt) => w.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, await w.subtle.importKey('raw', new TextEncoder().encode(norm(c)), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
(async () => {
  const c = process.env.CODICE; if (!c || !['cifra', 'apri'].includes(op)) throw new Error('Manca CODICE o operazione');
  if (op === 'cifra') { const salt = w.getRandomValues(new Uint8Array(16)), iv = w.getRandomValues(new Uint8Array(12)), t = JSON.stringify(JSON.parse(fs.readFileSync(from, 'utf8'))); fs.writeFileSync(to, JSON.stringify({ v: 1, salt: b(salt), iv: b(iv), data: b(await w.subtle.encrypt({ name: 'AES-GCM', iv }, await key(c, salt), new TextEncoder().encode(t))) })); }
  else { const j = JSON.parse(fs.readFileSync(from, 'utf8')), u = s => Buffer.from(s, 'base64'); fs.writeFileSync(to, JSON.stringify(JSON.parse(new TextDecoder().decode(await w.subtle.decrypt({ name: 'AES-GCM', iv: u(j.iv) }, await key(c, u(j.salt)), u(j.data)))), null, 1)); }
})().catch(e => { console.error('Errore:', e.message); process.exit(1); });
