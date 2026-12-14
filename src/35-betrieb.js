// ======================================================================
// 35-betrieb.js
// Einstellungen → „Betrieb & gemeinsame Geräte“: Betrieb anlegen (Admin), Kollegen hinzufügen,
// eigene Geräte für den Betrieb freigeben. Geteilt wird nur, was am Gerät hängt (FK);
// Arbeitszeit, Gleitzeit, Urlaub und Gehalt bleiben privat. Braucht supabase/betrieb.sql.
// ======================================================================

const FL_ROLE = { admin: 'Betriebs-Admin', fahrer: 'Fahrer/in' };
const flErr = e => {
  const t = errTxt(e);
  return /my_fleets|fleet_|schema cache|does not exist|Could not find/i.test(t)
    ? 'Auf dem Server noch nicht eingerichtet (Admin: betrieb.sql ausführen).'
    : t;
};
// Zwei Tipps zum Bestätigen: erster Tipp ändert die Beschriftung
const twoTap = (b, txt, go) => {
  b.onclick = () => {
    if (!b.dataset.sure) {
      b.dataset.sure = 1;
      b.textContent = txt;
      return;
    }
    b.disabled = true;
    go();
  };
};
// Formular „Betrieb anlegen“ (nur Hauptadmin)
async function newForm(more) {
  const { data: prof } = await sb.rpc('my_profile');
  return `<form class="f" id="flNew" style="margin:0">${more ? '<h3 style="margin:4px 0 6px">Weiteren Betrieb anlegen</h3>' : ''}<label>Name des Betriebs<input name="n" value="${more ? '' : esc((prof && prof.company) || '')}" required minlength="2" maxlength="80" autocomplete="organization"></label><div class="row"><button class="btn ${more ? 'ghost' : 'y'}">Betrieb anlegen</button></div></form>`;
}
function bindNew() {
  const f = $('#flNew');
  if (!f) return;
  f.onsubmit = async ev => {
    ev.preventDefault();
    const n = String(new FormData(ev.target).get('n') || '').trim();
    const { error: e } = await sb.rpc('fleet_create', { p_name: n });
    if (e) return toast('Nicht angelegt: ' + flErr(e));
    toast('Betrieb angelegt');
    await sync();
    flCard();
  };
}
async function flCard() {
  const box = $('#flBox');
  if (!box) return;
  const msg = h => (box.innerHTML = h);
  if (!cloudOn) return msg('<p class="note">Gibt es, sobald die Konten eingerichtet sind.</p>');
  if (!me) return msg('<p class="note">Nach der Anmeldung siehst du hier deinen Betrieb.</p>');
  if (me.offline || !online())
    return msg('<p class="note">Nur mit Internet. Bitte später noch einmal öffnen.</p>');
  const [{ data: F, error }, { data: adm }] = await Promise.all([sb.rpc('my_fleets'), sb.rpc('am_admin')]);
  if (error) return msg(`<p class="note warn">${esc(flErr(error))}</p>`);
  const info =
    '<p class="note" style="margin:0 0 10px">Gemeinsame Geräte sehen alle im Betrieb: Tagesbögen, Betriebsstunden, Tanken, Wartung, Schäden und Übergaben – egal, wer gerade fährt. <b>Deine Arbeitszeit, Gleitzeit, Urlaub und dein Gehalt bleiben privat.</b></p>';
  if (!F || !F.length) {
    if (adm !== true)
      return msg(
        info +
          '<p class="note" style="margin:0">Du gehörst noch zu keinem Betrieb. Der Admin kann dich hinzufügen.</p>'
      );
    msg(info + (await newForm()));
    bindNew();
    return;
  }
  const parts = [
    info +
      (adm === true
        ? '<p class="note" style="margin:0 0 10px">👑 Du bist <b>Hauptadmin</b> der App: Du siehst alle Betriebe und hast überall alle Rechte.</p>'
        : '')
  ];
  const binds = [];
  for (const f of F) {
    const isA = adm === true || f.role === 'admin',
      shared = machines().filter(m => m.fl === f.id),
      own = machines().filter(m => !m.fl);
    const { data: P } = await sb.rpc('fleet_people', { f: f.id });
    const people = P || [],
      self = String(me.email || '').toLowerCase();
    let h = `<h3 style="margin:4px 0 6px">${esc(f.name)}</h3><p class="note" style="margin:0 0 8px">Deine Rolle: <b>${adm === true ? 'Hauptadmin – alle Rechte' : FL_ROLE[f.role] || esc(f.role)}</b>${isA ? ` · <button type="button" class="lnk" data-flren="${esc(f.id)}" data-n="${esc(f.name)}">umbenennen</button>` : ''}${adm === true && !shared.length ? ` · <button type="button" class="lnk" data-fldel="${esc(f.id)}">Betrieb löschen</button>` : ''}</p>`;
    h += `<div class="list">${shared.map(m => `<div class="it"><div>${esc(m.name)}<div class="s">${esc([m.typ, m.model].filter(Boolean).join(' · '))}</div></div><div class="v">👥 gemeinsam</div></div>`).join('') || '<div class="empty">Noch keine gemeinsamen Geräte.</div>'}</div>`;
    if (isA && own.length) {
      h += `<h3 style="margin:14px 0 6px">Eigene Geräte freigeben</h3><p class="note" style="margin-top:0">Das Gerät wandert mit allen Tagesbögen, Betriebsstunden, Wartungen und Schäden in den Betrieb. Danach sehen und bearbeiten es alle Mitglieder. Das lässt sich nicht rückgängig machen.</p><div class="list">${own.map(m => `<div class="it"><div>${esc(m.name)}<div class="s">${esc([m.typ, m.model].filter(Boolean).join(' · '))}</div></div><div class="v"><button type="button" class="x" data-flshare="${esc(m.id)}" data-fl="${esc(f.id)}">freigeben</button></div></div>`).join('')}</div>`;
    }
    h += `<h3 style="margin:14px 0 6px">Mitglieder (${people.length})</h3><div class="list">${people
      .map(
        p =>
          `<div class="it" style="grid-template-columns:1fr"><div>${esc(p.full_name || p.email)}<div class="s">${esc(p.email)} · ${FL_ROLE[p.role] || esc(p.role)}</div></div>${isA && p.email !== self ? `<div class="row" style="margin-top:6px"><button type="button" class="x" data-flrole="${esc(p.email)}" data-to="${p.role === 'admin' ? 'fahrer' : 'admin'}" data-fl="${esc(f.id)}">${p.role === 'admin' ? 'zu Fahrer/in machen' : 'zu Admin machen'}</button><button type="button" class="x neg" data-flrm="${esc(p.email)}" data-fl="${esc(f.id)}">entfernen</button></div>` : ''}</div>`
      )
      .join('')}</div>`;
    if (isA) {
      let cand = [];
      const { data: L } = await sb.rpc('admin_users');
      if (Array.isArray(L)) {
        const inF = new Set(people.map(p => p.email));
        cand = L.filter(x => !inF.has(x.email) && x.status !== 'gesperrt');
      }
      h += cand.length
        ? `<div class="row"><select id="flAdd-${esc(f.id)}" aria-label="Kollege">${cand.map(x => `<option value="${esc(x.email)}">${esc(x.full_name || x.email)}</option>`).join('')}</select><button type="button" class="btn ghost" data-fladd="${esc(f.id)}">Hinzufügen</button></div>`
        : '<p class="note">Alle freigegebenen Kollegen sind schon im Betrieb. Neue Kollegen erst oben einladen.</p>';
    }
    parts.push(h);
    binds.push(f);
  }
  if (adm === true) parts.push(await newForm(true));
  msg(parts.join('<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">'));
  bindNew();
  box.querySelectorAll('[data-flren]').forEach(b => {
    b.onclick = () =>
      openSheet(
        `<h2>Betrieb umbenennen</h2><form class="f"><label>Name<input name="n" value="${esc(b.dataset.n)}" required minlength="2" maxlength="80"></label>${btns('Speichern')}</form>`,
        d => {
          sb.rpc('fleet_rename', { f: b.dataset.flren, p_name: String(d.n || '').trim() }).then(
            ({ error: e }) => {
              if (!e) sync();
              after(e, 'Betrieb umbenannt');
            }
          );
        }
      );
  });
  box.querySelectorAll('[data-fldel]').forEach(b =>
    twoTap(b, 'wirklich löschen?', async () => {
      const { error: e } = await sb.rpc('fleet_delete', { f: b.dataset.fldel });
      if (!e) await sync();
      after(e, 'Betrieb gelöscht');
    })
  );
  const after = async (e, ok) => {
    if (e) return toast('Nicht gespeichert: ' + flErr(e));
    toast(ok);
    flCard();
  };
  box.querySelectorAll('[data-flshare]').forEach(b =>
    twoTap(b, 'wirklich freigeben?', () => {
      const n = shareMachine(b.dataset.flshare, b.dataset.fl);
      toast(n ? `Freigegeben – ${n} Einträge gehen in den Betrieb` : 'Nicht freigegeben');
      flCard();
    })
  );
  box.querySelectorAll('[data-flrole]').forEach(b =>
    twoTap(b, 'Ja, ändern', async () => {
      const { error: e } = await sb.rpc('fleet_set_member', {
        f: b.dataset.fl,
        p_email: b.dataset.flrole,
        p_role: b.dataset.to
      });
      after(e, 'Rolle geändert');
    })
  );
  box.querySelectorAll('[data-flrm]').forEach(b =>
    twoTap(b, 'wirklich entfernen?', async () => {
      const { error: e } = await sb.rpc('fleet_remove_member', { f: b.dataset.fl, p_email: b.dataset.flrm });
      after(e, 'Aus dem Betrieb entfernt');
    })
  );
  box.querySelectorAll('[data-fladd]').forEach(b => {
    b.onclick = async () => {
      const sel = document.getElementById('flAdd-' + b.dataset.fladd);
      if (!sel || !sel.value) return;
      b.disabled = true;
      const { error: e } = await sb.rpc('fleet_set_member', {
        f: b.dataset.fladd,
        p_email: sel.value,
        p_role: 'fahrer'
      });
      after(e, 'Zum Betrieb hinzugefügt');
    };
  });
}
