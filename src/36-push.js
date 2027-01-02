// ======================================================================
// 36-push.js
// Push-Mitteilungen vor Beginn, Pause und Feierabend.
// ======================================================================

// --- Push-Mitteilungen ---
const PUSH_B = {
  start: 'In 5 Minuten geht’s los: Abfahrtskontrolle machen und Betriebsstunden eintragen.',
  pause: 'In 5 Minuten ist Pause.',
  end: 'In 5 Minuten ist Feierabend: Maschine absenken und aus, Kabine abschließen, Schlüssel & Wochenbericht in den Container.'
};
const PUSH_END3 = 'In 5 Minuten ist Feierabend: runterfahren, Endkontrolle, Schicht beenden.';
const PUSH_OLD = {
  start: 'Abfahrtskontrolle machen und Betriebsstunden eintragen.',
  pause: 'Zeit für deine Pause.',
  end: 'Runterfahren, Endkontrolle machen und Schicht beenden.'
};
const pushT = () => {
  const c = zc();
  return {
    start: addMin(c.sb || '07:45', -5),
    pause: addMin(c.ps || '12:30', -5),
    end: addMin(c.se || '17:15', -5),
    free: '20:00',
    frost: addMin(c.se || '17:15', -15)
  };
};
const PUSH_DEF = [
  { id: 'start', on: true, title: 'Arbeitsbeginn', body: PUSH_B.start },
  { id: 'pause', on: true, title: 'Pause', body: PUSH_B.pause },
  { id: 'end', on: true, title: 'Feierabend', body: PUSH_B.end },
  {
    id: 'free',
    on: true,
    title: 'Freier Tag morgen',
    body: 'Abends vorher, wenn du laut Dienstplan frei hast, Urlaub beginnt oder Feiertag ist.'
  },
  {
    id: 'frost',
    on: true,
    title: 'Frostwarnung',
    body: 'Nur wenn heute Nacht Frost angesagt ist: Schläuche und Staubbindemaschine entleeren.'
  }
];
// Samstag hat eigenes Arbeitsende: Feierabend-Push Mo–Fr aus „end“, samstags aus „end-sa“ (unsichtbar, folgt „end“)
function pushSa(items, c = zc()) {
  const L = items.filter(x => x.id !== 'end-sa'),
    e = L.find(x => x.id === 'end');
  if (!e || !c.sse || !(e.days || []).includes(6) || c.sse === c.se) return L;
  const d5 = e.days.filter(x => x !== 6);
  return L.map(x => (x === e ? { ...e, days: d5 } : x)).concat({
    ...e,
    id: 'end-sa',
    t: addMin(c.sse, -5),
    days: [6]
  });
}
const pushCfg = () => {
  const s = S.get('push'),
    T = pushT();
  return PUSH_DEF.map(x => ({
    ...x,
    t: T[x.id],
    days: zc().days,
    ...(((s && s.items) || []).find(y => y.id === x.id) || {})
  }));
};
const pushOk = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function pushSub() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg && (await reg.pushManager.getSubscription());
  } catch (e) {
    return null;
  }
}
async function pushUI() {
  const el = $('#pushCard');
  if (!el) return;
  if (!cloudOn || !me) {
    el.innerHTML = `<p class="note">${cloudOn ? 'Push gibt es nach der Anmeldung.' : 'Push kommt, sobald die Konten eingerichtet sind.'}</p>`;
    return;
  }
  if (!pushOk()) {
    el.innerHTML =
      '<p class="note">Push geht nur in der App vom Home-Bildschirm (iPhone: iOS 16.4 oder neuer). Öffne die Seite in Safari → Teilen → „Zum Home-Bildschirm“.</p>';
    return;
  }
  const sub = await pushSub(),
    on = sub && Notification.permission === 'granted' && lsg(LS + '-pst') !== 'err',
    P = pushCfg(),
    sa = ((S.get('push') || {}).items || []).find(x => x.id === 'end-sa' && x.on),
    WDN = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  el.innerHTML = `${pushErr ? `<div class="warn">⚠ Handy konnte nicht beim Server angemeldet werden: ${esc(pushErr)}</div>` : ''}<p class="note">${on ? 'Push ist an auf diesem Handy ✓ An Urlaubs-, Krank- und Gleittagen sowie Feiertagen in NRW kommt nichts.' : 'Mitteilungen aufs Handy zu festen Zeiten, auch wenn die App zu ist.'}</p>
  <div class="list">${P.map(p => `<div class="it"><div><b>${esc(p.title)}</b><div class="s">${esc(p.body)}</div></div><div class="v">${p.on ? esc(p.t) : 'aus'}<div class="s">${p.id === 'free' ? 'vor freien Tagen' : p.id === 'frost' ? (S.get('push') && S.get('push').lat != null ? 'nur bei Frost' : 'Ort fehlt') : p.days.map(d => WDN[d]).join(' ') + (p.id === 'end' && sa ? ' · Sa ' + esc(sa.t) : '')}</div></div></div>`).join('')}</div>
  <div class="row">${on ? '<button class="btn ghost" id="puTest">Test-Mitteilung</button>' : '<button class="btn y" id="puOn">Push einschalten</button>'}<button class="btn ghost" id="puEdit">Zeiten ändern</button></div>`;
}
async function pushOn() {
  if (!CL.vapid) throw new Error('Push ist auf dem Server noch nicht eingerichtet.');
  const p = await Notification.requestPermission();
  if (p !== 'granted') {
    toast('Nicht erlaubt – iPhone-Einstellungen › Mitteilungen › Schichtwerk');
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  let s = await reg.pushManager.getSubscription();
  if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(CL.vapid) });
  await saveSub(s);
  if (!S.get('push')) put({ id: 'push', kind: 'pcfg', v: 4, items: pushSa(pushCfg()), ts: Date.now() }, true);
  lss(LS + '-pst', 'ok');
  await flush();
  toast('Push ist an');
  pushUI();
  render();
}
async function saveSub(s) {
  const j = s.toJSON();
  const { error } = await sb.from('push_subs').upsert({
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    ua: navigator.userAgent.slice(0, 200),
    user_id: me.id
  });
  if (error) throw error;
}
let pushChk = 0,
  pushErr = '';
async function pushRefresh(force) {
  if (!online() || !pushOk() || !CL.vapid) return;
  if (!force && Date.now() - pushChk < 36e5) return;
  pushChk = Date.now();
  let st = 'off';
  pushErr = '';
  try {
    if (Notification.permission === 'granted') {
      let s = await pushSub();
      if (!s) {
        try {
          const reg = await navigator.serviceWorker.ready;
          s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(CL.vapid) });
        } catch (e) {}
      }
      if (s) {
        const { data, error } = await sb
          .from('push_subs')
          .select('endpoint')
          .eq('endpoint', s.endpoint)
          .maybeSingle();
        if (error) throw error;
        if (!data) await saveSub(s);
        st = 'ok';
      }
    }
  } catch (x) {
    st = 'err';
    pushErr = errTxt(x);
  }
  const was = lsg(LS + '-pst');
  lss(LS + '-pst', st);
  pushUI();
  if (was !== st) render();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && me) pushRefresh();
});
function pushForm() {
  const P = pushCfg();
  openSheet(
    `<h2>Push-Zeiten</h2><form class="f"><p class="note">Kommen an deinen Arbeitstagen (${esc(
      zc()
        .days.map(d => ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d])
        .join(', ')
    )} – änderbar unter „Meine Zeit“). Nicht an Urlaub, Krank, Gleittag und Feiertagen.</p>
  ${P.map((p, i) => `<div class="card" style="margin:0"><label class="cb" style="margin-top:0"><input type="checkbox" name="on${i}"${p.on ? ' checked' : ''}> <b>${esc(p.title)}</b></label>${timeIn('t' + i, 'Uhrzeit', p.t)}${p.id === 'free' ? '<p class="note" style="margin:0">Text kommt automatisch: freier Tag, Urlaubsbeginn oder Feiertag.</p>' : p.id === 'frost' ? `<p class="note" style="margin:0">Kommt nur, wenn für die Nacht 1 °C oder kälter angesagt ist (Wetterdienst Open-Meteo). Dafür braucht die App den Ort deiner Arbeit – auf ca. 1 km gerundet, nur in deinem Konto.</p><input type="hidden" name="lat" value="${esc(S.get('push') && S.get('push').lat != null ? S.get('push').lat : '')}"><input type="hidden" name="lon" value="${esc(S.get('push') && S.get('push').lon != null ? S.get('push').lon : '')}"><button type="button" class="btn ghost" id="frLoc">${S.get('push') && S.get('push').lat != null ? '📍 Ort gespeichert – neu übernehmen' : '📍 Jetzigen Standort als Arbeitsort übernehmen'}</button>` : `<label>Text<input name="b${i}" value="${esc(p.body)}" maxlength="120"></label>`}</div>`).join('')}
  ${btns('Speichern')}</form>`,
    d => {
      const la = num(d.lat),
        lo = num(d.lon);
      put({
        ...(S.get('push') || {}),
        id: 'push',
        kind: 'pcfg',
        v: 4,
        lat: la != null ? la : null,
        lon: lo != null ? lo : null,
        ts: Date.now(),
        items: pushSa(
          P.map((p, i) => ({
            id: p.id,
            title: p.title,
            on: !!d['on' + i],
            t: d['t' + i] || p.t,
            body: (d['b' + i] || p.body).trim(),
            days: zc().days
          }))
        )
      });
      toast('Push-Zeiten gespeichert');
      pushUI();
    }
  );
  const fl = $('#frLoc');
  if (fl)
    fl.onclick = () => {
      if (!navigator.geolocation) {
        toast('Standort wird nicht unterstützt');
        return;
      }
      fl.textContent = 'Standort wird ermittelt …';
      navigator.geolocation.getCurrentPosition(
        p => {
          const f = sheet.querySelector('form');
          f.lat.value = (Math.round(p.coords.latitude * 100) / 100).toFixed(2);
          f.lon.value = (Math.round(p.coords.longitude * 100) / 100).toFixed(2);
          fl.textContent = '📍 Ort übernommen – bitte speichern';
        },
        () => {
          fl.textContent = '📍 Standort nicht erlaubt – iPhone-Einstellungen › Datenschutz › Ortungsdienste';
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 6e5 }
      );
    };
}
