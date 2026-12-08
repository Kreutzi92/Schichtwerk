#!/usr/bin/env node
// App-Version an allen drei Stellen gleich halten:
//   index.html   <script src="app.js?v=N">
//   sw.js        const VERSION='vN'   und   './app.js?v=N'
// Nur wenn die Version steigt, laden die Handys die neue app.js (Service Worker).
//
// Aufruf:  node tools/version.js          -> zeigt die Version und prüft, ob alle Stellen gleich sind
//          node tools/version.js --bump   -> zählt die Version um 1 hoch
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const write = (f, t) => fs.writeFileSync(path.join(ROOT, f), t);

function versions() {
  const html = read('index.html');
  const sw = read('sw.js');
  return {
    html: [...html.matchAll(/app\.js\?v=(\d+)/g)].map(m => +m[1]),
    swApp: [...sw.matchAll(/app\.js\?v=(\d+)/g)].map(m => +m[1]),
    swVersion: [...sw.matchAll(/VERSION\s*=\s*'v(\d+)'/g)].map(m => +m[1])
  };
}

const v = versions();
const all = [...v.html, ...v.swApp, ...v.swVersion];
const same = all.length >= 3 && all.every(x => x === all[0]);

if (process.argv.includes('--bump')) {
  if (!same) {
    console.error('Versionen sind nicht einheitlich:', v);
    process.exit(1);
  }
  const n = all[0] + 1;
  write('index.html', read('index.html').replace(/app\.js\?v=\d+/g, 'app.js?v=' + n));
  write(
    'sw.js',
    read('sw.js')
      .replace(/app\.js\?v=\d+/g, 'app.js?v=' + n)
      .replace(/VERSION\s*=\s*'v\d+'/, `VERSION='v${n}'`)
  );
  console.log('Version jetzt v' + n);
} else if (!same) {
  console.error('Versionen sind nicht einheitlich:', v, '\nBitte "npm run version:bump" benutzen.');
  process.exit(1);
} else {
  console.log('Version v' + all[0] + ' (index.html und sw.js einheitlich).');
}
