// ======================================================================
// 21-anleitungen.js
// Arbeitsanleitungen/Betriebsanweisungen als Fotos (nur im eigenen Konto) und Schadensliste je Gerät.
// ======================================================================

// ----- Arbeitsanleitungen / Betriebsanweisungen (Fotos, nur im eigenen Konto) -----
const docs = mid =>
  all('doc')
    .filter(d => !d.m || d.m === mid)
    .sort(
      (a, b) =>
        String(a.nr || '').localeCompare(String(b.nr || ''), 'de', { numeric: true }) ||
        String(a.title).localeCompare(b.title)
    );
async function docPhotoAdd(file) {
  const cv = await loadImg(file, 2000);
  let q = 0.78,
    b;
  for (let i = 0; i < 4; i++) {
    b = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
    if (b.size < 9e5) break;
    q -= 0.1;
  }
  const pid = 'p' + nid() + '.jpg';
  await PDB.put(pid, b);
  await PDB.qAdd(pid);
  return pid;
}
function docList(mid) {
  const m = S.get(mid);
  if (!m) return;
  const L = docs(mid);
  openSheet(
    `<h2>Anweisungen · ${esc(m.name)}</h2><form class="f"><p class="note">Fotos der Aushänge (Arbeits- und Betriebsanweisungen). Sie liegen nur in deinem Konto und sind nicht öffentlich.</p>
  <div class="card list" style="margin:0">${L.length ? L.map(d => `<div class="it"><div><b>${d.nr ? 'Nr. ' + esc(d.nr) + ' · ' : ''}${esc(d.title)}</b><div class="s">${d.stand ? 'Stand ' + esc(pdate(d.stand).toLocaleDateString('de-DE')) + ' · ' : ''}${d.m ? 'nur dieses Gerät' : 'alle Geräte'} · ${(d.photos || []).length} Foto${(d.photos || []).length === 1 ? '' : 's'}</div></div><div class="v"><button type="button" class="btn ghost sm" data-dov="${esc(d.id)}">Öffnen</button></div></div>`).join('') : '<div class="it"><div class="s">Noch keine Anweisung gespeichert.</div></div>'}</div>
  <div class="row"><button type="button" class="btn y" id="docNew">+ Anweisung fotografieren</button><button type="button" class="btn ghost" data-close>Schließen</button></div></form>`,
    () => {}
  );
  $('#docNew').onclick = () => docForm(mid);
  sheet
    .querySelectorAll('[data-dov]')
    .forEach(b => b.addEventListener('click', () => docView(b.dataset.dov, mid)));
}
function docForm(mid, id) {
  const o = id ? S.get(id) : null,
    ph = [...((o && o.photos) || [])],
    added = [];
  openSheet(
    `<h2>${o ? 'Anweisung bearbeiten' : 'Neue Anweisung'}</h2><form class="f">
  <label class="btn ghost" style="text-align:center;cursor:pointer">📷 Foto(s) aufnehmen<input type="file" accept="image/*" capture="environment" multiple id="docIn" hidden></label>
  <div id="docPh" class="phg"></div><div class="note" id="docMsg"></div>
  <div class="g2"><label>Nr.<input name="nr" inputmode="numeric" value="${esc((o && o.nr) || '')}" placeholder="z. B. 102"></label><label>Stand<input type="date" name="stand" value="${esc((o && o.stand) || '')}"></label></div>
  <label>Titel<input name="title" required value="${esc((o && o.title) || '')}" placeholder="z. B. Umgang mit dem Umschlagbagger"></label>
  <label>Gilt für<select name="m"><option value="${esc(mid)}"${!o || o.m ? ' selected' : ''}>nur ${esc(mName(mid))}</option><option value=""${o && !o.m ? ' selected' : ''}>alle Geräte</option></select></label>
  <p class="note">Tipp: gerade von vorne fotografieren, ohne Spiegelung in der Scheibe. Mehrere Seiten = mehrere Fotos.</p>
  ${btns('Speichern')}</form>`,
    d => {
      if (!ph.length) {
        toast('Bitte mindestens ein Foto aufnehmen');
        return false;
      }
      const t = (d.title || '').trim();
      if (!t) {
        toast('Bitte Titel angeben');
        return false;
      }
      put({
        ...(o || {}),
        id: o ? o.id : 'doc-' + nid(),
        kind: 'doc',
        m: d.m || null,
        nr: (d.nr || '').trim().slice(0, 10),
        title: t.slice(0, 80),
        stand: d.stand || '',
        photos: ph,
        ts: Date.now()
      });
      photoFlush();
      toast('Anweisung gespeichert');
      setTimeout(() => docList(mid), 50);
    }
  );
  const draw = async () => {
    const el = $('#docPh');
    if (!el) return;
    el.innerHTML = ph
      .map(
        (p, i) =>
          `<div class="ph"><img alt="Seite ${i + 1}" data-pi="${i}"><button type="button" class="phx" data-prm="${i}" aria-label="Foto entfernen">✕</button></div>`
      )
      .join('');
    for (const im of el.querySelectorAll('img')) {
      const u = await photoUrl(ph[+im.dataset.pi]);
      if (u) im.src = u;
    }
    el.querySelectorAll('[data-prm]').forEach(b =>
      b.addEventListener('click', () => {
        const p = ph.splice(+b.dataset.prm, 1)[0];
        if (added.includes(p)) photoDel(p);
        draw();
      })
    );
  };
  $('#docIn').addEventListener('change', async e => {
    const fs = [...e.target.files];
    e.target.value = '';
    const msg = $('#docMsg');
    msg.textContent = `${fs.length} Foto(s) werden gespeichert …`;
    for (const f of fs) {
      try {
        const p = await docPhotoAdd(f);
        ph.push(p);
        added.push(p);
      } catch (x) {
        msg.textContent = 'Foto konnte nicht gelesen werden.';
      }
    }
    if (msg.textContent.endsWith('…')) msg.textContent = '';
    draw();
  });
  draw();
}
async function docView(id, mid) {
  const d = S.get(id);
  if (!d) return;
  openSheet(
    `<h2>${d.nr ? 'Nr. ' + esc(d.nr) + ' · ' : ''}${esc(d.title)}</h2><form class="f"><p class="note">${d.stand ? 'Stand ' + esc(pdate(d.stand).toLocaleDateString('de-DE')) + ' · ' : ''}Bild antippen zum Vergrößern</p>
  <div id="docImgs" style="display:grid;gap:10px">${(d.photos || []).map((p, i) => `<div class="docz"><img alt="Seite ${i + 1}" data-pi="${i}" style="width:100%;border-radius:14px;display:block"></div>`).join('')}</div>
  <div class="row"><button type="button" class="btn ghost" id="docEd">Bearbeiten</button><button type="button" class="btn ghost" id="docDel">Löschen</button></div>
  <div class="row"><button type="button" class="btn ghost" id="docBack">Zurück</button></div></form>`,
    () => {}
  );
  for (const im of sheet.querySelectorAll('#docImgs img')) {
    const u = await photoUrl(d.photos[+im.dataset.pi]);
    if (u) im.src = u;
    else im.alt = 'Foto nicht verfügbar (offline?)';
  }
  sheet.querySelectorAll('.docz img').forEach(im =>
    im.addEventListener('click', () => {
      if (!im.src) return;
      const v = document.createElement('div');
      v.className = 'docv';
      v.innerHTML = `<img src="${im.src}" alt=""><div class="docb"><button type="button" class="btn y sm" data-zz="1">Größer</button><button type="button" class="btn ghost sm" data-zx="1">Schließen</button></div>`;
      const ii = v.querySelector('img');
      let z = 1;
      v.querySelector('[data-zz]').onclick = e => {
        z = z === 1 ? 2.2 : z === 2.2 ? 3.5 : 1;
        ii.style.width = z * 100 + '%';
        e.target.textContent = z === 3.5 ? 'Kleiner' : 'Größer';
      };
      v.querySelector('[data-zx]').onclick = () => v.remove();
      document.body.appendChild(v);
    })
  );
  $('#docEd').onclick = () => docForm(mid, id);
  $('#docBack').onclick = () => docList(mid);
  const del_ = $('#docDel');
  del_.onclick = () => {
    if (!del_.dataset.arm) {
      del_.dataset.arm = 1;
      del_.textContent = 'Wirklich löschen?';
      return;
    }
    for (const p of d.photos || []) photoDel(p);
    del(d.id);
    toast('Anweisung gelöscht');
    docList(mid);
  };
}
function dmgList(mid) {
  const m = mid ? S.get(mid) : curM();
  if (!m) return machForm();
  const L = dmgs(m.id),
    leg = all('day').filter(x => mOf(x) === m.id && x.dmgFlag && !x.rep);
  const row = d =>
    `<button type="button" class="it dmr" data-dm="${esc(d.id)}"><div class="dth">${(d.photos || []).length ? `<img data-pid="${esc(d.photos[0])}" alt="">` : '⚠'}</div><div style="flex:1;min-width:0"><b>${esc(d.part)}</b> <span class="pill ${d.st}">${DST[d.st]}</span><div class="s">${esc(fde(d.date))}${d.sev === 'steht' ? ' · <b class="neg">Stillstand</b>' : ''} · ${esc(d.note.slice(0, 70))}</div></div></button>`;
  openSheet(
    `<h2>Schäden · ${esc(m.name)}</h2><form class="f"><div class="zs"><div><span>Offen</span><b class="${L.some(d => d.st === 'offen') || leg.length ? 'neg' : ''}">${L.filter(d => d.st === 'offen').length + leg.length}</b></div><div><span>Gemeldet</span><b>${L.filter(d => d.st === 'gemeldet').length}</b><small>noch nicht repariert</small></div><div><span>Erledigt</span><b class="pos">${L.filter(d => d.st === 'erledigt').length}</b></div></div>
  <div class="card list" style="margin:0">${
    L.filter(d => d.st !== 'erledigt')
      .map(row)
      .join('') || '<div class="empty">Keine offenen Schäden.</div>'
  }</div>
  ${leg.length ? `<h3>Aus dem Tagesbericht, noch nicht gemeldet</h3><div class="card list" style="margin:0">${leg.map(x => `<div class="it"><div>${esc(fde(x.date))}<div class="s">${esc(x.note || '')}</div></div><div class="v"><button type="button" class="btn ghost sm" data-todo="rep" data-id="${esc(x.id)}">Gemeldet</button></div></div>`).join('')}</div>` : ''}
  ${
    L.some(d => d.st === 'erledigt')
      ? `<h3>Erledigt</h3><div class="card list" style="margin:0">${L.filter(d => d.st === 'erledigt')
          .slice(0, 20)
          .map(row)
          .join('')}</div>`
      : ''
  }
  <div class="row"><button type="button" class="btn y" id="dlA">＋ Schaden erfassen</button>${machines().length > 1 ? '<button type="button" class="btn ghost" id="dlM">Anderes Gerät</button>' : ''}</div></form>`,
    () => {}
  );
  fillPhotos(sheet);
  $('#dlA').onclick = () => dmgForm(null, m.id);
  const o = $('#dlM');
  if (o)
    o.onclick = () => {
      openSheet(
        `<h2>Welches Gerät?</h2><form class="f"><div class="card list" style="margin:0">${machines()
          .map(
            x =>
              `<button type="button" class="it dmr" data-dlm="${esc(x.id)}"><div style="flex:1">${esc(x.name)}</div><div class="v">${dmgOpen(x.id).length ? '<span class="neg">' + dmgOpen(x.id).length + ' offen</span>' : '›'}</div></button>`
          )
          .join('')}</div></form>`,
        () => {}
      );
      sheet
        .querySelectorAll('[data-dlm]')
        .forEach(b => b.addEventListener('click', () => dmgList(b.dataset.dlm)));
    };
  sheet
    .querySelectorAll('[data-dm]')
    .forEach(b => b.addEventListener('click', () => dmgDetail(b.dataset.dm)));
  sheet
    .querySelectorAll('[data-todo=rep]')
    .forEach(b => b.addEventListener('click', () => setTimeout(() => dmgList(m.id), 60)));
}
