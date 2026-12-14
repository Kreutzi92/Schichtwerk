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
  flCard();
  const box = $('#alBox');
  if (!box) return;
  const msg = h => (box.innerHTML = h);
  if (!cloudOn) return msg('<p class="note">Gibt es, sobald die Konten eingerichtet sind.</p>');
  if (!me)
    return msg('<p class="note">Nach der Anmeldung siehst du hier deinen Namen für den Monatsbericht.</p>');
  if (me.offline || !online())
    return msg('<p class="note">Nur mit Internet. Bitte später noch einmal öffnen.</p>');
  const [{ data: adm }, { data: prof }] = await Promise.all([sb.rpc('am_admin'), sb.rpc('my_profile')]);
  const firma = prof && prof.company;
  const mine = `<div class="list"><div class="it"><div>Dein Name im Monatsbericht<div class="s">vom Admin hinterlegt · nicht änderbar</div></div><div class="v">${prof && prof.name ? esc(prof.name) : '<span class="neg">fehlt</span>'}</div></div>${prof && prof.pnr ? `<div class="it"><div>Personal-Nr.</div><div class="v">${esc(prof.pnr)}</div></div>` : ''}<div class="it"><div>Dein Betrieb<div class="s">sieht nur der Admin</div></div><div class="v">${firma ? esc(firma) : '<span class="neg">fehlt</span>'} <button type="button" class="x" id="alFirma">ändern</button></div></div>${await bossRow()}<div class="it"><div>Rolle</div><div class="v">${adm === true ? 'Admin ✓' : 'Nutzer'}</div></div></div>`;
  const bindFirma = () => {
    bindBoss();
    const b = $('#alFirma');
    if (b)
      b.onclick = () =>
        openSheet(
          `<h2>Wo arbeitest du?</h2><form class="f"><label>Betrieb / Arbeitgeber<input name="c" value="${esc(firma || '')}" required minlength="2" maxlength="80" autocomplete="organization"></label><p class="note" style="margin:0">Sieht nur der Admin der App, zusammen mit deinem Namen. Deine Zeiten und Einträge sieht er nicht.</p>${btns('Speichern')}</form>`,
          d =>
            sb.rpc('set_my_company', { p: (d.c || '').trim() }).then(({ error: e }) => {
              toast(e ? 'Nicht gespeichert: ' + errTxt(e) : 'Betrieb gespeichert');
              alCard();
            })
        );
  };
  if (adm !== true) {
    msg(
      mine +
        '<p class="note" style="margin:10px 0 0">Kollegen einladen und Namen eintragen kann nur der Admin. Admin wird man einmalig auf dem Server (Datei <b>supabase/admin.sql</b>), nicht in der App – damit sich niemand selbst zum Admin machen kann.</p>'
    );
    bindFirma();
    return;
  }
  // Admin: Liste mit Name, Betrieb und Status (braucht supabase/invite.sql; sonst einfache Liste)
  let neu = true,
    { data: L, error } = await sb.rpc('admin_users');
  if (error) {
    neu = false;
    ({ data: L, error } = await sb
      .from('signup_allow')
      .select('email,added_at,full_name,pnr')
      .order('added_at'));
  }
  if (error) {
    msg(mine + '<p class="note warn">Liste konnte nicht geladen werden: ' + esc(errTxt(error)) + '</p>');
    bindFirma();
    return;
  }
  const self = String(me.email || '').toLowerCase(),
    ST = {
      aktiv: 'aktiv ✓',
      eingeladen: 'eingeladen – wartet',
      freigegeben: 'freigegeben, nicht eingeladen',
      gesperrt: '⛔ gesperrt – kein Zugang'
    };
  msg(`${mine}<h3 style="margin:14px 0 6px">Kollegen einladen</h3><p class="note" style="margin-top:0">E-Mail und Namen eintragen, dann <b>Einladen</b>: Der Kollege bekommt eine Mail mit Link. Darüber legt er Passwort und Betrieb fest. Den <b>Namen</b> kann er nicht ändern – er steht so im Monatsbericht. Seine Zeiten und Einträge siehst du nicht.</p>
  <div class="list">${(L || [])
    .map(
      x =>
        `<div class="it" style="grid-template-columns:1fr"><div>${esc(x.full_name || '')}${x.full_name ? '' : '<b class="neg">Name fehlt</b>'}<div class="s">${esc(x.email)}${x.company ? '\n' + esc(x.company) : neu && x.email !== self ? '\nBetrieb: noch nicht angegeben' : ''}${x.pnr ? ' · Nr. ' + esc(x.pnr) : ''}${neu ? '\n' + esc(x.email === self ? 'du · Admin' : ST[x.status] || x.status) : ''}</div><div class="row" style="margin:6px 0 0;gap:14px;justify-content:flex-start"><button type="button" class="x" data-alnm="${esc(x.email)}">Name</button>${x.email === self ? '' : `${neu && !x.blocked && x.status !== 'aktiv' ? ` <button type="button" class="x" data-alinv="${esc(x.email)}">Einladung neu</button>` : ''}${x.blocked ? ` <button type="button" class="x" data-alun="${esc(x.email)}">entsperren</button>` : ` <button type="button" class="x" data-alrm="${esc(x.email)}">sperren</button>`} <button type="button" class="x neg" data-aldel="${esc(x.email)}">löschen</button>`}</div></div>`
    )
    .join('')}</div>
  <div class="row"><input id="alIn" type="email" placeholder="E-Mail des Kollegen" autocomplete="off" style="flex:1 1 180px"><input id="alNm" placeholder="Nachname, Vorname" autocomplete="off" style="flex:1 1 180px"><button type="button" class="btn y" id="alAdd">Einladen</button></div>`);
  bindFirma();
  // Server-Funktion "invite" (einladen/löschen). Gibt { data } oder { fehler: Text } zurück.
  const callFn = async body => {
    // Funktion heißt "invite"; im Dashboard angelegt manchmal "Invite" (Adresse unterscheidet Groß/klein)
    let { data, error: e } = await sb.functions.invoke('invite', { body });
    if (e && (!e.context || !e.context.status || e.context.status === 404))
      ({ data, error: e } = await sb.functions.invoke('Invite', { body }));
    if (!e) return { data };
    let t = errTxt(e);
    try {
      const r = e.context,
        st = r && r.status,
        raw = r && typeof r.text === 'function' ? await r.text() : '';
      let j = {};
      try {
        j = JSON.parse(raw);
      } catch (x) {}
      const m = j.error || j.message || j.msg || raw;
      if (st === 401)
        t =
          'Server lehnt die Anmeldung ab (401). In Supabase bei der Funktion „invite“ „Verify JWT“ ausschalten.';
      else if (m) t = (st ? '(' + st + ') ' : '') + String(m).slice(0, 200);
    } catch (x) {}
    if (/not found|404|Failed to send/i.test(t))
      t = 'Auf dem Server noch nicht eingerichtet (Funktion „invite“).';
    return { fehler: t };
  };
  const invite = async (email, name, btn) => {
    if (btn) btn.disabled = true;
    try {
      const { data, fehler } = await callFn({ email, name });
      if (fehler) {
        toast('Nicht eingeladen: ' + fehler);
        return;
      }
      toast(
        data && data.existing
          ? email + ' hat schon ein Konto – ist freigegeben'
          : 'Einladung an ' + email + ' verschickt'
      );
      alCard();
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  };
  $('#alAdd').onclick = () => {
    const v = ($('#alIn').value || '').trim().toLowerCase(),
      n = ($('#alNm').value || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
      toast('Bitte gültige E-Mail');
      return;
    }
    if (n.length < 2) {
      toast('Bitte den Namen eintragen');
      return;
    }
    invite(v, n, $('#alAdd'));
  };
  box.querySelectorAll('[data-alinv]').forEach(b =>
    b.addEventListener('click', () => {
      const x = (L || []).find(z => z.email === b.dataset.alinv) || {};
      if (!x.full_name) {
        toast('Erst den Namen eintragen');
        return;
      }
      invite(x.email, x.full_name, b);
    })
  );
  box.querySelectorAll('[data-alrm]').forEach(b =>
    b.addEventListener('click', async () => {
      if (b.dataset.sure !== '1') {
        b.dataset.sure = '1';
        b.textContent = 'wirklich sperren?';
        setTimeout(() => {
          if (b.isConnected) {
            b.dataset.sure = '';
            b.textContent = 'sperren';
          }
        }, 4000);
        return;
      }
      const x = (L || []).find(z => z.email === b.dataset.alrm) || {};
      // Mit kollegen.sql: sperren = markieren (umkehrbar). Ohne: aus der Freigabeliste nehmen.
      const { error: e } =
        'blocked' in x
          ? await sb.from('signup_allow').update({ blocked: true }).eq('email', x.email)
          : await sb.from('signup_allow').delete().eq('email', b.dataset.alrm);
      toast(e ? 'Nicht gesperrt: ' + errTxt(e) : 'Gesperrt – kein Zugang mehr');
      alCard();
    })
  );
  box.querySelectorAll('[data-alun]').forEach(b =>
    b.addEventListener('click', async () => {
      const { error: e } = await sb
        .from('signup_allow')
        .update({ blocked: false })
        .eq('email', b.dataset.alun);
      toast(e ? 'Nicht entsperrt: ' + errTxt(e) : 'Entsperrt – Zugang wieder frei');
      alCard();
    })
  );
  box.querySelectorAll('[data-aldel]').forEach(b =>
    b.addEventListener('click', () => {
      const x = (L || []).find(z => z.email === b.dataset.aldel) || {};
      openSheet(
        `<h2>Endgültig löschen?</h2><form class="f"><p style="margin:0"><b>${esc(x.full_name || x.email)}</b><br><span class="note">${esc(x.email)}</span></p>
    <div class="warn">Das löscht <b>für immer</b>: das Konto, alle Einträge (Zeiten, Geräte, Berichte), alle Fotos und abgeschlossene Monatsberichte. Das lässt sich nicht rückgängig machen.<br><br>Soll der Kollege nur nicht mehr rein, nimm lieber <b>sperren</b> – das kannst du wieder aufheben.</div>
    <div class="row"><button class="btn neg" id="alDelGo">Endgültig löschen</button><button type="button" class="btn ghost" data-close>Abbrechen</button></div></form>`,
        async () => {
          const { fehler } = await callFn({ action: 'delete', email: x.email });
          toast(fehler ? 'Nicht gelöscht: ' + fehler : (x.full_name || x.email) + ' wurde gelöscht');
          alCard();
        }
      );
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
