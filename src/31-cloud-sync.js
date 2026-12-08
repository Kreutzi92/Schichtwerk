// ======================================================================
// 31-cloud-sync.js
// Konto & Cloud (Supabase): Warteschlange (outbox), hochladen (flush), herunterladen (pull),
// Monats-Sperren laden (locksPull), Abgleich (sync).
// ======================================================================

// ----- Konto & Cloud (Supabase): Anmeldung, 2-Faktor, Abgleich, Push -----
const CL = window.CLOUD || {},
  cloudOn = !!(CL.url && CL.key && window.supabase);
let sb = null,
  flushT = 0,
  busy = false;
const OB = LS + '-outbox',
  LP = LS + '-pull',
  OWN = LS + '-owner',
  lsg = k => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  lss = (k, v) => {
    try {
      v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch (e) {}
  };
let outbox = {};
try {
  outbox = JSON.parse(lsg(OB) || '{}');
} catch (e) {}
const saveOb = () => lss(OB, JSON.stringify(outbox));
const online = () => me && !me.offline;
onChange = id => {
  if (!cloudOn) return;
  outbox[id] = Date.now();
  saveOb();
  clearTimeout(flushT);
  flushT = setTimeout(flush, 700);
  syncInfo();
};
async function flush() {
  if (!online() || busy || !navigator.onLine) return;
  const snap = { ...outbox },
    ids = Object.keys(snap);
  if (!ids.length) return;
  busy = true;
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const rows = ids.slice(i, i + 200).map(id => {
        const e = S.get(id);
        return { user_id: me.id, id, data: e || null, deleted: !e };
      });
      const { error } = await sb.from('entries').upsert(rows);
      if (error) throw error;
    }
    for (const id of ids) if (outbox[id] === snap[id]) delete outbox[id];
    saveOb();
  } catch (e) {
    console.warn(e);
  } finally {
    busy = false;
    syncInfo();
  }
}
async function pull() {
  if (!online() || !navigator.onLine) return;
  let since = lsg(LP),
    ch = false;
  for (let n = 0; n < 50; n++) {
    let qq = sb.from('entries').select('id,data,deleted,updated_at').order('updated_at').limit(1000);
    if (since) qq = qq.gt('updated_at', since);
    const { data, error } = await qq;
    if (error) {
      console.warn(error);
      break;
    }
    for (const r of data) {
      since = r.updated_at;
      if (outbox[r.id]) continue;
      if (r.deleted) {
        if (S.delete(r.id)) ch = true;
      } else {
        S.set(r.id, r.data);
        ch = true;
      }
    }
    if (data.length < 1000) break;
  }
  if (since) lss(LP, since);
  if (ch) {
    saveLocal();
    render();
  }
}
async function locksPull() {
  if (!online() || !navigator.onLine) return;
  try {
    const { data, error } = await sb.from('month_reports').select('ym,closed_at,hash');
    if (error) return;
    const L = {};
    for (const r of data || []) L[r.ym] = { at: r.closed_at, h: r.hash };
    const ch = JSON.stringify(L) !== JSON.stringify(locks());
    lss(LOCKK, JSON.stringify(L));
    if (ch) render();
  } catch (e) {}
}
async function sync() {
  await flush();
  await pull();
  await locksPull();
  syncInfo();
  photoFlush();
}
function syncInfo() {
  const el = $('#sync');
  if (!el) return;
  if (!cloudOn || !me) return;
  const n = Object.keys(outbox).length;
  el.textContent =
    me.offline || !navigator.onLine
      ? `Offline · ${n ? n + ' Änderung(en) warten auf Upload' : 'alles auf dem Handy gespeichert'}`
      : n
        ? `${n} Änderung(en) werden hochgeladen …`
        : 'In deinem Konto gesichert · funktioniert auch ohne Netz';
}
