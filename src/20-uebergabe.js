// ======================================================================
// 20-uebergabe.js
// Maschinenübergabe: Übergabe/Übernahme mit Tank, Betriebsstunden, Fotos; als Text teilen.
// ======================================================================

// ----- Maschinenübergabe -----
const TANK = ['voll', '¾', '½', '¼', 'Reserve'],
  AKKU = ['über 80 %', '50–80 %', '20–50 %', 'unter 20 %'],
  ADB = ['ok', 'niedrig', 'leer'],
  HZ = [
    ['sauber', 'Kabine sauber'],
    ['schm', 'Abgeschmiert'],
    ['key', 'Schlüssel übergeben']
  ];
const hands = mid =>
  all('hand')
    .filter(h => h.m === mid)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
function handText(h) {
  const m = S.get(h.m) || {},
    ue = h.typ === 'ueber',
    me_ = zc().name || drv || '';
  const L = [
    `${ue ? 'Maschinenübergabe' : 'Maschinenübernahme'}: ${m.name || ''}${m.model ? ' (' + m.model + ')' : ''}`,
    `${pdate(h.date).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}, ${h.time} Uhr`,
    ue ? `Von: ${me_} → An: ${h.who || '–'}` : `Von: ${h.who || '–'} → An: ${me_}`,
    '',
    h.bst != null ? `${UL(m)}: ${fU(m, h.bst)}` : '',
    `${isE(m) ? 'Akku' : 'Tank'}: ${h.tank}`,
    isE(m) ? '' : `AdBlue: ${h.adb}`,
    h.ort ? `Standort: ${h.ort}` : '',
    h.anb ? `Anbaugerät: ${h.anb}` : '',
    `Abfahrtskontrolle heute: ${h.chk}/${h.chkT || DAILY.length}${h.chk === (h.chkT || DAILY.length) ? ' ✓' : ''}`,
    ...HZ.filter(([k]) => !(isKm(m) && k === 'schm')).map(
      ([k, t]) => `${t}: ${h.z && h.z[k] ? 'ja' : 'nein'}`
    ),
    ''
  ];
  L.push(
    h.dmg && h.dmg.length
      ? 'Offene Schäden:\n' +
          h.dmg
            .map(d => `• ${d.part}${d.sev ? ' (' + d.sev + ')' : ''}${d.note ? ' – ' + d.note : ''}`)
            .join('\n')
      : 'Offene Schäden: keine'
  );
  if (h.due && h.due.length) L.push('Fällige Wartung: ' + h.due.join(', '));
  if (h.note) L.push('', 'Hinweise: ' + h.note);
  return L.filter((x, i, a) => x !== '' || a[i - 1] !== '')
    .join('\n')
    .trim();
}
async function handShare(h) {
  const files = [];
  if (h.pics)
    for (const d of all('dmg').filter(d => (h.dmg || []).some(x => x.id === d.id)))
      for (const p of d.photos || []) {
        try {
          let b = await PDB.get(p);
          if (!b && cloudOn && me) {
            const r = await sb.storage.from('fotos').download(me.id + '/' + p);
            b = r.data;
          }
          if (b) files.push(new File([b], p, { type: 'image/jpeg' }));
        } catch (e) {}
      }
  const data = { title: (h.typ === 'ueber' ? 'Übergabe ' : 'Übernahme ') + mName(h.m), text: handText(h) };
  try {
    if (files.length && navigator.canShare && navigator.canShare({ files }))
      await navigator.share({ ...data, files });
    else if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(data.text);
      toast('Protokoll kopiert');
    }
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Teilen nicht möglich');
  }
}
function handForm(mid, typ) {
  const m = S.get(mid);
  if (!m) return;
  const s = mStats(m),
    last = hands(mid)[0] || {},
    now = new Date(),
    td = dstr(now),
    od = dmgOpen(mid);
  const names = [
    ...new Set(
      all('hand')
        .map(h => h.who)
        .filter(Boolean)
    )
  ];
  typ = typ || 'ueber';
  openSheet(
    `<h2>${esc(m.name)}</h2><form class="f">
  <div class="seg"><label><input type="radio" name="typ" value="ueber"${typ === 'ueber' ? ' checked' : ''}> Ich übergebe</label><label><input type="radio" name="typ" value="unter"${typ === 'unter' ? ' checked' : ''}> Ich übernehme</label></div>
  <label><span id="hWho">${typ === 'ueber' ? 'An Kollegen' : 'Von Kollegen'}</span><input name="who" list="hNames" autocomplete="off" placeholder="Name"><datalist id="hNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
  <div class="g2"><label>Datum<input type="date" name="date" value="${td}" required></label><label>Uhrzeit<input type="time" name="time" value="${tstr(now)}" required></label></div>
  <label>${UL(m)}<input name="bst" inputmode="decimal" value="${isKm(m) && s.b != null ? Math.round(s.b) : inV(s.b)}"></label>
  <div class="g2"><label>${isE(m) ? 'Akku' : 'Tank'}<select name="tank">${(isE(m) ? AKKU : TANK).map(t => `<option>${t}</option>`).join('')}</select></label>
  ${isE(m) ? '<input type="hidden" name="adb" value="ok">' : `<label>AdBlue<select name="adb">${ADB.map(t => `<option>${t}</option>`).join('')}</select></label>`}</div>
  <div class="g2"><label>Standort<input name="ort" value="${esc(last.ort || '')}" placeholder="z. B. Halle 2"></label>${isKm(m) ? '' : `<label>Anbaugerät<input name="anb" value="${esc(last.anb || '')}" placeholder="z. B. Sortiergreifer"></label>`}</div>
  <p class="note">Abfahrtskontrolle heute: <b>${s.n}/${s.nt}</b>${s.n < s.nt ? ' – noch nicht alles abgehakt' : ' ✓'}</p>
  ${HZ.filter(([k]) => !(isKm(m) && k === 'schm'))
    .map(([k, t]) => `<label class="cb"><input type="checkbox" name="z_${k}"> ${t}</label>`)
    .join('')}
  <div class="card list" style="margin:0">${od.length ? od.map(d => `<div class="it"><div><b>${esc(d.part)}</b><div class="s">${esc(sevTxt(d.sev))} · ${fde(d.date)}${d.note ? ' · ' + esc(d.note) : ''}</div></div></div>`).join('') : '<div class="it"><div class="s">Keine offenen Schäden</div></div>'}${s.due.length ? `<div class="it"><div><b class="neg">Wartung fällig</b><div class="s">${esc(s.due.map(x => x.t.name).join(', '))}</div></div></div>` : ''}</div>
  ${od.some(d => (d.photos || []).length) ? '<label class="cb"><input type="checkbox" name="pics" checked> Schadensfotos mitschicken</label>' : ''}
  <label>Hinweise für den Kollegen<textarea name="note" rows="3" placeholder="z. B. Löffel wackelt leicht, Restmüll-Bunker fast voll"></textarea></label>
  <p class="note">Wird in deinem Verlauf gespeichert und danach zum Teilen geöffnet (WhatsApp, Mail …).</p>
  ${btns('Speichern & teilen')}</form>`,
    d => {
      const b = num(d.bst),
        lb = bstOf(mid);
      if (b != null && lb != null && b < lb && !confirmLow(b, lb)) return false;
      const h = {
        id: 'h-' + nid(),
        kind: 'hand',
        m: mid,
        typ: d.typ === 'unter' ? 'unter' : 'ueber',
        who: (d.who || '').trim(),
        date: d.date,
        time: d.time,
        bst: b,
        tank: [...TANK, ...AKKU].includes(d.tank) ? d.tank : '',
        adb: ADB.includes(d.adb) ? d.adb : '',
        ort: (d.ort || '').trim(),
        anb: (d.anb || '').trim(),
        chk: s.n,
        chkT: s.nt,
        z: Object.fromEntries(HZ.map(([k]) => [k, !!d['z_' + k]])),
        dmg: od.map(x => ({ id: x.id, part: x.part, sev: sevTxt(x.sev), note: x.note || '' })),
        due: s.due.map(x => x.t.name),
        pics: !!d.pics,
        note: (d.note || '').trim(),
        ts: Date.now()
      };
      put(h);
      toast('Protokoll gespeichert');
      handShare(h);
    }
  );
  sheet.querySelectorAll('[name=typ]').forEach(r =>
    r.addEventListener('change', () => {
      $('#hWho').textContent = r.value === 'ueber' ? 'An Kollegen' : 'Von Kollegen';
    })
  );
}
function handList(mid) {
  const H = hands(mid);
  openSheet(
    `<h2>Übergaben · ${esc(mName(mid))}</h2><form class="f"><div class="row"><button type="button" class="btn y" data-hnew="ueber">Ich übergebe</button><button type="button" class="btn ghost" data-hnew="unter">Ich übernehme</button></div>
  <div class="card list" style="margin:0">${
    H.length
      ? H.slice(0, 30)
          .map(
            h =>
              `<div class="it"><div><b>${h.typ === 'ueber' ? '→ an' : '← von'} ${esc(h.who || '–')}</b><div class="s">${fde(h.date)} ${esc(h.time)}${h.bst != null ? ' · ' + fU(S.get(mid), h.bst) + ' ' + U(S.get(mid)) : ''} · ${isE(S.get(mid)) ? 'Akku' : 'Tank'} ${esc(h.tank)}${h.dmg && h.dmg.length ? ` · <span class="neg">${h.dmg.length} Schaden</span>` : ''}</div></div><div class="v" style="display:grid;gap:6px"><button type="button" class="btn ghost sm" data-hsh="${esc(h.id)}">Teilen</button><button type="button" class="btn ghost sm" data-hdel="${esc(h.id)}">Löschen</button></div></div>`
          )
          .join('')
      : '<div class="it"><div class="s">Noch keine Übergabe erfasst.</div></div>'
  }</div>
  <div class="row"><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  sheet
    .querySelectorAll('[data-hnew]')
    .forEach(b => b.addEventListener('click', () => handForm(mid, b.dataset.hnew)));
  sheet
    .querySelectorAll('[data-hsh]')
    .forEach(b => b.addEventListener('click', () => handShare(S.get(b.dataset.hsh))));
  sheet.querySelectorAll('[data-hdel]').forEach(b =>
    b.addEventListener('click', () => {
      const h = S.get(b.dataset.hdel);
      if (!h) return;
      del(h.id);
      toast('Gelöscht', () => put(h));
      handList(mid);
    })
  );
}
function dmgDetail(id) {
  const d = S.get(id);
  if (!d) return;
  const m = S.get(d.m) || {};
  openSheet(
    `<h2>${esc(d.part)} · ${esc(m.name || '')}</h2><form class="f">
  <div class="zs"><div><span>Status</span><b class="${d.st === 'offen' ? 'neg' : d.st === 'erledigt' ? 'pos' : ''}" style="font-size:20px">${DST[d.st]}</b></div><div><span>Schwere</span><b style="font-size:20px" class="${d.sev === 'steht' ? 'neg' : ''}">${esc(sevTxt(d.sev))}</b></div><div><span>Datum</span><b style="font-size:20px">${esc(pdate(d.date).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }))}</b><small>${d.bst != null ? f1(d.bst) + ' Bst.' : ''}</small></div></div>
  <div class="card" style="margin:0;white-space:pre-line">${esc(d.note)}</div>
  ${(d.photos || []).length ? `<div class="phg big">${d.photos.map((p, i) => `<button type="button" class="ph" data-big="${esc(p)}"><img data-pid="${esc(p)}" alt="Foto ${i + 1}"></button>`).join('')}</div>` : '<div class="note">Keine Fotos.</div>'}
  ${d.repAt ? `<div class="note">Gemeldet am ${new Date(d.repAt).toLocaleDateString('de-DE')}${d.doneAt ? ' · erledigt am ' + new Date(d.doneAt).toLocaleDateString('de-DE') : ''}</div>` : ''}
  <div class="row"><button type="button" class="btn y" id="dmS">📤 ${d.st === 'offen' ? 'Melden (WhatsApp, Mail …)' : 'Nochmal teilen'}</button></div>
  <div class="row">${d.st === 'offen' ? '<button type="button" class="btn ghost" data-st="gemeldet">Ist gemeldet</button>' : ''}${d.st !== 'erledigt' ? '<button type="button" class="btn ghost" data-st="erledigt">Repariert</button>' : '<button type="button" class="btn ghost" data-st="offen">Wieder offen</button>'}</div>
  <div class="row"><button type="button" class="btn ghost" id="dmE">Bearbeiten</button><button type="button" class="btn ghost" id="dmD">Löschen</button></div>
  <div class="lnks"><button type="button" class="x" id="dmL">‹ Alle Schäden ${esc(m.name || '')}</button></div></form>`,
    () => {}
  );
  fillPhotos(sheet);
  $('#dmS').onclick = () => dmgShare(d);
  $('#dmE').onclick = () => dmgForm(d.id);
  $('#dmL').onclick = () => dmgList(d.m);
  $('#dmD').onclick = () => {
    if (!confirm('Schaden mit allen Fotos löschen?')) return;
    (d.photos || []).forEach(photoDel);
    del(d.id);
    dmgList(d.m);
    toast('Schaden gelöscht');
  };
  sheet.querySelectorAll('[data-st]').forEach(b =>
    b.addEventListener('click', () => {
      const st = b.dataset.st;
      put({
        ...d,
        st,
        repAt: st !== 'offen' ? d.repAt || Date.now() : d.repAt,
        doneAt: st === 'erledigt' ? Date.now() : null
      });
      dmgDetail(d.id);
    })
  );
  sheet.querySelectorAll('[data-big]').forEach(b =>
    b.addEventListener('click', async () => {
      const u = await photoUrl(b.dataset.big);
      if (!u) return;
      const v = document.createElement('div');
      v.className = 'phv';
      v.innerHTML = `<img src="${u}" alt=""><button type="button" class="shx" aria-label="Schließen">✕</button>`;
      v.onclick = () => v.remove();
      document.body.appendChild(v);
    })
  );
}
