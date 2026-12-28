# GymTrack

App web personale per la palestra. Schede e diete sono in `piani.json`, **cifrate**: si aprono solo con il codice. Carichi, note, foto e storico restano sul telefono.

`src/` sorgenti, `node build.js` rigenera `index.html` e `sw.js`, `node --test test/core.test.js` prova la logica.

## Aggiungere un piano (promemoria per Claude)

1. Chiedi il codice al proprietario. Decifra: `CODICE=... node strumenti/cifra.js apri piani.json /tmp/piani.json`.
2. Aggiungi il nuovo piano **in fondo** a `plans`: l'ultimo è quello attuale, gli altri sono l'archivio. Non modificare quelli vecchi.
3. Usa id nuovi (`AAAA-MM-lettera-esercizio-serie`). Se un esercizio è lo stesso, tieni **lo stesso nome**: note, foto, recupero e storico si agganciano al nome.
4. Non inventare dati mancanti e chiedi conferma di quelli ambigui.
5. Cifra: `CODICE=... node strumenti/cifra.js cifra /tmp/piani.json piani.json`. Carica solo il file cifrato.

**Mai nel repository:** il codice, i piani in chiaro, il contenuto di schede o diete nei messaggi di commit.
