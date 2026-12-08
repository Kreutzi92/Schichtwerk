#!/usr/bin/env node
// Baut app.js aus den Modulen in src/.
//
// Die App lädt genau EINE Datei (app.js). Damit die Module sich gegenseitig
// sehen, ohne alles global zu machen, werden sie in einen gemeinsamen Block
// { ... } gesetzt – in der Reihenfolge ihrer Nummern:
//
//   src/00-*.js        läuft VOR dem Block (muss ganz früh laufen)
//   src/01-*.js … 98   der eigentliche App-Code, im Block
//   src/99-*.js        läuft NACH dem Block
//
// Aufruf:  node tools/build.js           -> schreibt app.js
//          node tools/build.js --check   -> prüft nur, ob app.js aktuell ist (für CI)
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'app.js');

function build() {
  const files = fs
    .readdirSync(SRC)
    .filter(f => /^\d\d-.+\.js$/.test(f))
    .sort();
  const read = f => {
    const t = fs.readFileSync(path.join(SRC, f), 'utf8');
    return t.endsWith('\n') ? t : t + '\n';
  };
  const before = files.filter(f => f.startsWith('00-'));
  const after = files.filter(f => f.startsWith('99-'));
  const inner = files.filter(f => !before.includes(f) && !after.includes(f));
  return before.map(read).join('') + '{\n' + inner.map(read).join('') + '}\n' + after.map(read).join('');
}

const out = build();
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (cur !== out) {
    console.error('app.js ist nicht aktuell. Bitte "npm run build" ausführen und app.js mit committen.');
    console.error('(Nie app.js direkt ändern – immer die Dateien in src/.)');
    process.exit(1);
  }
  console.log('app.js ist aktuell.');
} else {
  fs.writeFileSync(OUT, out);
  console.log('app.js gebaut (' + out.length + ' Zeichen).');
}
