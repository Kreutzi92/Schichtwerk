// ======================================================================
// 35-konto.js
// Konto-Bereich in der App (Einstellungen, Admin-Freigaben inkl. Name/Personal-Nr.).
// ======================================================================

// --- Konto-Bereich in der App ---
function acctUI() {
  const el = $('#acct');
  if (!el) return;
  if (!cloudOn) {
    el.innerHTML =
      '<p class="note">Konten sind noch nicht eingerichtet. Deine Daten liegen nur auf diesem Handy.</p>';
    pushUI();
    wgUI();
    alCard();
    return;
  }
  if (!me) {
    el.innerHTML = '<p class="note">Nicht angemeldet.</p>';
    pushUI();
    wgUI();
    alCard();
    return;
  }
  el.innerHTML = `<p class="note">Angemeldet als <b>${esc(me.email || '')}</b>${me.offline ? ' (offline)' : ''} · ${meVia === 'passkey' ? 'per Face ID' : 'Zwei-Faktor aktiv'} ✓<br>Deine Einträge werden in deinem Konto gesichert und auf allen deinen Geräten abgeglichen.</p>
  <div class="row"><button class="btn ghost" id="acSync">Jetzt abgleichen</button><button class="btn ghost" id="acPw">Passwort ändern</button></div>
  <div id="pkBox"></div>
  <div class="row"><button class="btn ghost" id="acOut">Abmelden</button><button class="x" id="acDel">Konto löschen</button></div>`;
  pushUI();
  wgUI();
  if (!me.offline) pkCard();
  alCard();
}
// Kollegen, Namen & Admin: immer sichtbar. Wer kein Admin ist, sieht seinen Namen und warum er nichts ändern kann.
async function alCard() {
  const box = $('#alBox');
  if (!box) return;
  const msg = h => (box.innerHTML = h);
  if (!cloudOn) return msg('<p class="note">Gibt es, sobald die Konten eingerichtet sind.</p>');
  if (!me)
    return msg('<p class="note">Nach der Anmeldung siehst du hier deinen Namen für den Monatsbericht.</p>');
  if (me.offline || !online())
    return msg('<p class="note">Nur mit Internet. Bitte später noch einmal öffnen.</p>');
  const [{ data: adm }, { data: prof }] = await Promise.all([sb.rpc('am_admin'), sb.rpc('my_profile')]);
  const mine = `<div class="list"><div class="it"><div>Dein Name im Monatsbericht<div class="s">vom Admin hinterlegt · nicht änderbar</div></div><div class="v">${prof && prof.name ? esc(prof.name) : '<span class="neg">fehlt</span>'}</div></div>${prof && prof.pnr ? `<div class="it"><div>Personal-Nr.</div><div class="v">${esc(prof.pnr)}</div></div>` : ''}<div class="it"><div>Rolle</div><div class="v">${adm === true ? 'Admin ✓' : 'Nutzer'}</div></div></div>`;
  if (adm !== true) {
    msg(
      mine +
        '<p class="note" style="margin:10px 0 0">Kollegen freigeben und Namen eintragen kann nur der Admin. Admin wird man einmalig auf dem Server (Datei <b>supabase/admin.sql</b>), nicht in der App – damit sich niemand selbst zum Admin machen kann.</p>'
    );
    return;
  }
  let nm = true,
    { data: L, error } = await sb
      .from('signup_allow')
      .select('email,added_at,full_name,pnr')
      .order('added_at');
  if (error) {
    nm = false;
    ({ data: L, error } = await sb.from('signup_allow').select('email,added_at').order('added_at'));
  }
  if (error) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = `${mine}<h3 style="margin:14px 0 6px">Zugang für Kollegen</h3><p class="note" style="margin-top:0">Registrieren kann sich nur, wessen E-Mail hier steht. ${nm ? 'Den <b>Namen</b> trägst du hier ein – er steht fest im Monatsbericht und der Kollege kann ihn nicht ändern.' : '<b>Für Namen im Monatsbericht muss erst monthly.sql auf dem Server laufen.</b>'}</p>
  <div class="list">${(L || []).map(x => `<div class="it"><div>${esc(x.email)}${nm ? `<div class="s">${x.full_name ? esc(x.full_name) : '<b class="neg">Name fehlt</b>'}${x.pnr ? ' · Nr. ' + esc(x.pnr) : ''}</div>` : ''}</div><div class="v">${nm ? `<button type="button" class="x" data-alnm="${esc(x.email)}">Name</button> ` : ''}${x.email === String(me.email || '').toLowerCase() ? 'du' : `<button type="button" class="x" data-alrm="${esc(x.email)}">entfernen</button>`}</div></div>`).join('')}</div>
  <div class="row"><input id="alIn" type="email" placeholder="E-Mail freigeben" autocomplete="off" style="flex:1 1 180px">${nm ? '<input id="alNm" placeholder="Nachname, Vorname" autocomplete="off" style="flex:1 1 180px">' : ''}<button type="button" class="btn ghost" id="alAdd">Freigeben</button></div>`;
  $('#alAdd').onclick = async () => {
    const v = ($('#alIn').value || '').trim().toLowerCase(),
      n = nm ? ($('#alNm').value || '').trim() : '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      toast('Bitte gültige E-Mail');
      return;
    }
    if (nm && n.length < 2) {
      toast('Bitte den Namen eintragen');
      return;
    }
    const { error: e } = await sb.from('signup_allow').insert(nm ? { email: v, full_name: n } : { email: v });
    toast(e ? 'Nicht gespeichert: ' + errTxt(e) : v + ' freigegeben');
    alCard();
  };
  box.querySelectorAll('[data-alrm]').forEach(b =>
    b.addEventListener('click', async () => {
      const { error: e } = await sb.from('signup_allow').delete().eq('email', b.dataset.alrm);
      toast(e ? 'Nicht entfernt' : 'Freigabe entfernt');
      alCard();
    })
  );
  box.querySelectorAll('[data-alnm]').forEach(b =>
    b.addEventListener('click', () => {
      const x = (L || []).find(z => z.email === b.dataset.alnm) || {};
      openSheet(
        `<h2>Name für den Monatsbericht</h2><form class="f"><p class="note" style="margin:0">${esc(x.email || '')}</p><label>Name<input name="n" value="${esc(x.full_name || '')}" placeholder="Nachname, Vorname" required minlength="2" maxlength="80"></label><label>Personal-Nr. (freiwillig)<input name="p" value="${esc(x.pnr || '')}" maxlength="30"></label>
    <p class="note" style="margin:0">Schon abgeschlossene Monatsberichte behalten den Namen, der beim Abschluss galt.</p><div class="row"><button class="btn y">Speichern</button><button type="button" class="btn ghost" data-close>Abbrechen</button></div></form>`,
        d => {
          sb.from('signup_allow')
            .update({ full_name: (d.n || '').trim(), pnr: (d.p || '').trim() || null })
            .eq('email', x.email)
            .then(({ error: e }) => {
              toast(e ? 'Nicht gespeichert: ' + errTxt(e) : 'Name gespeichert');
              alCard();
            });
        }
      );
    })
  );
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-pushon]')) pushOn().catch(x => toast('Push nicht eingeschaltet: ' + errTxt(x)));
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t || !cloudOn) return;
  if (t.id === 'acSync') {
    if (!online()) {
      toast('Gerade offline');
      return;
    }
    await sync();
    toast('Abgeglichen');
  } else if (t.id === 'acOut') logout();
  else if (t.id === 'acPw') authShow('newpw');
  else if (t.id === 'acDel' && meVia === 'passkey')
    toast('Zum Löschen bitte einmal mit Passwort und Code anmelden');
  else if (t.id === 'acDel')
    openSheet(
      `<h2>Konto löschen?</h2><form class="f"><p>Dein Konto und <b>alle</b> Einträge auf dem Server werden endgültig gelöscht. Speicher vorher eine Sicherung, wenn du die Daten behalten willst.</p><label>Zum Bestätigen LÖSCHEN eintippen<input name="ok" autocomplete="off"></label>${btns('Konto endgültig löschen')}</form>`,
      d => {
        if (d.ok.trim().toUpperCase() !== 'LÖSCHEN') {
          toast('Bitte LÖSCHEN eintippen');
          return false;
        }
        sb.rpc('delete_my_account').then(({ error }) => {
          if (error) {
            toast('Nicht gelöscht: ' + errTxt(error));
            return;
          }
          outbox = {};
          saveOb();
          logout(true);
          toast('Konto gelöscht');
        });
      }
    );
  else if (t.id === 'puOn') pushOn().catch(x => toast('Push nicht eingeschaltet: ' + errTxt(x)));
  else if (t.id === 'puEdit') pushForm();
  else if (t.id === 'puTest') {
    t.disabled = true;
    try {
      const { data, error } = await sb.functions.invoke('push', { body: { test: true } });
      if (error) throw error;
      toast(data && data.sent ? 'Test-Mitteilung verschickt' : 'Kein Gerät für Push eingetragen');
    } catch (x) {
      toast('Test fehlgeschlagen: ' + errTxt(x));
    } finally {
      t.disabled = false;
    }
  }
});
