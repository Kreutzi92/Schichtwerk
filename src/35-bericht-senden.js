// ======================================================================
// 35-bericht-senden.js
// Wochen- und Monatsbericht per Mail (PDF im Anhang) an die eigene
// Vorgesetzte / den eigenen Vorgesetzten. Der Empfänger steht auf dem
// Server (Tabelle report_boss) – die Funktion "report" schickt nur dorthin.
// Braucht supabase/bericht.sql und die Funktion supabase/functions/report.
// ======================================================================

const BOSS_MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
async function bossGet() {
  const { data, error } = await sb.from('report_boss').select('boss_email,boss_name').maybeSingle();
  if (error) throw error;
  return data;
}
// Formular: Vorgesetzte/n eintragen oder ändern. done(boss) nach dem Speichern.
function bossSheet(cur, done) {
  openSheet(
    `<h2>Vorgesetzte/r</h2><form class="f"><label>Name<input name="n" value="${esc((cur && cur.boss_name) || '')}" maxlength="80" autocomplete="off" placeholder="z. B. Frau Muster"></label><label>E-Mail<input name="e" type="email" value="${esc((cur && cur.boss_email) || '')}" required maxlength="254" autocomplete="off" inputmode="email"></label><p class="note" style="margin:0">An diese Adresse schickt Schichtwerk deine Wochen- und Monatsberichte als PDF – aber nur, wenn du auf <b>An Vorgesetzte/n senden</b> tippst. Antworten gehen direkt an dich.</p>${btns('Speichern')}${cur ? '<button type="button" class="lnk" id="bossDel">Eintrag löschen</button>' : ''}</form>`,
    d => {
      const email = String(d.e || '')
          .trim()
          .toLowerCase(),
        name = String(d.n || '').trim();
      if (!BOSS_MAIL.test(email)) {
        toast('Bitte eine gültige E-Mail-Adresse eingeben');
        return false;
      }
      sb.from('report_boss')
        .upsert({
          user_id: me.id,
          boss_email: email,
          boss_name: name || null,
          updated_at: new Date().toISOString()
        })
        .then(({ error }) => {
          if (error) return toast('Nicht gespeichert: ' + errTxt(error));
          toast('Vorgesetzte/r gespeichert');
          if (done) done({ boss_email: email, boss_name: name || null });
        });
    }
  );
  const del = $('#bossDel');
  if (del)
    del.onclick = async () => {
      const { error } = await sb.from('report_boss').delete().eq('user_id', me.id);
      toast(error ? 'Nicht gelöscht: ' + errTxt(error) : 'Eintrag gelöscht');
      closeSheet();
      alCard();
    };
}
const blobB64 = b =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(new Error('Datei nicht lesbar'));
    r.readAsDataURL(b);
  });
async function reportFn(body) {
  // Funktion heißt "report"; im Dashboard angelegt evtl. "Report" (Adresse unterscheidet Groß/klein)
  let { data, error: e } = await sb.functions.invoke('report', { body });
  if (e && (!e.context || !e.context.status || e.context.status === 404))
    ({ data, error: e } = await sb.functions.invoke('Report', { body }));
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
      t = 'Server lehnt die Anmeldung ab (401). Bei der Funktion „report“ „Verify JWT“ ausschalten.';
    else if (m) t = (st ? '(' + st + ') ' : '') + String(m).slice(0, 200);
  } catch (x) {}
  if (/not found|404|Failed to send/i.test(t))
    t = 'Auf dem Server noch nicht eingerichtet (Funktion „report“).';
  return { fehler: t };
}
const fmtSent = t =>
  new Date(t).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
// Bericht senden: o = { kind:'week'|'month', period, label, name, blob }
async function sendReport(o) {
  if (!cloudOn || !me) return toast('Senden geht nur mit Konto');
  if (me.offline || !online() || !navigator.onLine)
    return toast('Keine Verbindung – Senden braucht Internet');
  let boss, last;
  try {
    boss = await bossGet();
    const r = await sb
      .from('report_sends')
      .select('sent_at,to_email')
      .eq('kind', o.kind)
      .eq('period', o.period)
      .order('sent_at', { ascending: false })
      .limit(1);
    last = r.data && r.data[0];
  } catch (e) {
    const t = errTxt(e);
    return toast(
      /report_boss|report_sends|schema cache|does not exist|Could not find/i.test(t)
        ? 'Senden ist auf dem Server noch nicht eingerichtet (bericht.sql)'
        : 'Fehler: ' + t
    );
  }
  if (!boss) return bossSheet(null, b => sendAsk(o, b, null));
  sendAsk(o, boss, last);
}
function sendAsk(o, boss, last) {
  const an = boss.boss_name
    ? `${esc(boss.boss_name)}<div class="s">${esc(boss.boss_email)}</div>`
    : esc(boss.boss_email);
  openSheet(
    `<h2>Bericht senden</h2><form class="f"><div class="card list" style="margin:0"><div class="it"><div>Bericht</div><div class="v"><b>${esc(o.label)}</b></div></div><div class="it"><div>An</div><div class="v"><b>${an}</b></div></div></div>${last ? `<div class="note warn">Schon gesendet am ${fmtSent(last.sent_at)} an ${esc(last.to_email)}. Nochmal senden?</div>` : ''}<p class="note" style="margin:0">Die PDF geht als Anhang per Mail raus. Antworten kommen an deine Adresse.</p><div class="row"><button type="button" class="btn y" id="rsGo">${last ? 'Nochmal senden' : 'Jetzt senden'}</button><button type="button" class="btn ghost" data-close>Abbrechen</button></div><button type="button" class="lnk" id="rsBoss">Empfänger ändern</button></form>`,
    () => {}
  );
  $('#rsBoss').onclick = () => bossSheet(boss, b => sendAsk(o, b, last));
  const go = $('#rsGo');
  go.onclick = async () => {
    go.disabled = true;
    go.textContent = 'Wird gesendet …';
    try {
      if (o.blob.size > 5 * 1024 * 1024) throw new Error('PDF ist zu groß (über 5 MB)');
      const { data, fehler } = await reportFn({
        kind: o.kind,
        period: o.period,
        label: o.label,
        filename: o.name,
        pdf: await blobB64(o.blob)
      });
      if (fehler) throw new Error(fehler);
      closeSheet();
      toast('Gesendet an ' + ((data && data.to) || boss.boss_email));
    } catch (e) {
      go.disabled = false;
      go.textContent = 'Nochmal versuchen';
      toast('Nicht gesendet: ' + ((e && e.message) || e));
    }
  };
}
// Zeile für die Einstellungen (Konto-Karte)
async function bossRow() {
  let b = null;
  try {
    b = await bossGet();
  } catch (e) {
    return '';
  }
  return `<div class="it"><div>Vorgesetzte/r<div class="s">bekommt deine Berichte, wenn du sie sendest</div></div><div class="v">${b ? esc(b.boss_name || b.boss_email) : '<span class="s">nicht eingetragen</span>'} <button type="button" class="x" id="alBoss">${b ? 'ändern' : 'eintragen'}</button></div></div>`;
}
function bindBoss() {
  const x = $('#alBoss');
  if (x)
    x.onclick = async () => {
      let b = null;
      try {
        b = await bossGet();
      } catch (e) {}
      bossSheet(b, () => alCard());
    };
}
