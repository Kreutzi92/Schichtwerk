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
// ----- Betrieb (gemeinsame Geräte) -----
// fleets: meine Betriebe [{id,name,role}] (zwischengespeichert). tomb: Betrieb gelöschter Einträge bis zum Upload.
// Ein Outbox-Schlüssel "~p~<id>" heißt: die private Kopie in entries löschen (Gerät wurde für den Betrieb freigegeben).
const FLK = LS + '-fleets',
  TBK = LS + '-tomb',
  PRV = '~p~';
let fleets = [],
  tomb = {};
try {
  fleets = JSON.parse(lsg(FLK) || '[]');
  tomb = JSON.parse(lsg(TBK) || '{}');
} catch (e) {}
const saveTomb = () => lss(TBK, JSON.stringify(tomb));
onGone = (id, o) => {
  if (o && o.fl) {
    tomb[id] = o.fl;
    saveTomb();
  }
};
const flOf = id => {
  const e = S.get(id);
  return e ? e.fl || null : tomb[id] || null;
};
// Tagesbogen zweier Fahrer zusammenführen: Haken aus beiden, Namen aus beiden, sonst gilt der eigene Stand
function mergeDay(mine, theirs) {
  if (!theirs || theirs.kind !== 'day' || !mine || mine.kind !== 'day') return mine || theirs;
  const or = (a, b) => {
    const r = { ...(b || {}) };
    for (const [k, v] of Object.entries(a || {})) if (v) r[k] = v;
    return r;
  };
  const names = [mine.drv, theirs.drv]
    .flatMap(x => String(x || '').split(/\s*,\s*/))
    .filter((x, i, A) => x && A.indexOf(x) === i);
  return {
    ...theirs,
    ...mine,
    chk: or(mine.chk, theirs.chk),
    wk: or(mine.wk, theirs.wk),
    end: or(mine.end, theirs.end),
    bst: mine.bst ?? theirs.bst,
    note: mine.note || theirs.note,
    drv: names.join(', ') || undefined
  };
}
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
      const part = ids.slice(i, i + 200),
        own = [],
        byF = {};
      for (const id of part) {
        if (id.startsWith(PRV)) {
          own.push({ user_id: me.id, id: id.slice(PRV.length), data: null, deleted: true });
          continue;
        }
        const e = S.get(id),
          f = flOf(id);
        if (f) (byF[f] = byF[f] || []).push({ fleet_id: f, id, data: e || null, deleted: !e });
        else own.push({ user_id: me.id, id, data: e || null, deleted: !e });
      }
      if (own.length) {
        const { error } = await sb.from('entries').upsert(own);
        if (error) throw error;
      }
      for (const rows of Object.values(byF)) {
        const { error } = await sb.from('fleet_entries').upsert(rows);
        if (error) throw error;
      }
    }
    for (const id of ids)
      if (outbox[id] === snap[id]) {
        delete outbox[id];
        if (!S.get(id)) delete tomb[id];
      }
    saveOb();
    saveTomb();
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
  if (await fleetPull()) ch = true;
  if (ch) {
    saveLocal();
    render();
  }
}
// Betriebe laden und deren gemeinsame Einträge abgleichen. true = etwas hat sich geändert.
async function fleetPull() {
  let ch = false;
  try {
    const { data: F, error } = await sb.rpc('my_fleets');
    if (error) return false; // betrieb.sql noch nicht ausgeführt
    const ids = new Set((F || []).map(f => f.id));
    // Aus einem Betrieb entfernt: dessen Einträge vom Handy nehmen
    for (const f of fleets)
      if (!ids.has(f.id)) {
        for (const [k, e] of [...S]) if (e && e.fl === f.id && !outbox[k]) S.delete(k) && (ch = true);
        lss(LP + '-' + f.id, null);
      }
    fleets = F || [];
    lss(FLK, JSON.stringify(fleets));
    for (const f of fleets) {
      let since = lsg(LP + '-' + f.id);
      for (let n = 0; n < 50; n++) {
        let qq = sb
          .from('fleet_entries')
          .select('id,data,deleted,updated_at')
          .eq('fleet_id', f.id)
          .order('updated_at')
          .limit(1000);
        if (since) qq = qq.gt('updated_at', since);
        const { data, error: e2 } = await qq;
        if (e2) {
          console.warn(e2);
          break;
        }
        for (const r of data) {
          since = r.updated_at;
          if (outbox[r.id]) {
            // Eigene, noch nicht hochgeladene Änderung: Tagesbogen zusammenführen, sonst gilt die eigene
            const l = S.get(r.id);
            if (l && r.data && !r.deleted && l.kind === 'day') {
              S.set(r.id, mergeDay(l, r.data));
              ch = true;
            }
            continue;
          }
          if (r.deleted) {
            if (S.delete(r.id)) ch = true;
          } else {
            S.set(r.id, { ...r.data, fl: f.id });
            ch = true;
          }
        }
        if (data.length < 1000) break;
      }
      if (since) lss(LP + '-' + f.id, since);
    }
  } catch (e) {
    console.warn(e);
  }
  return ch;
}
// Gerät mit allem, was daran hängt, für einen Betrieb freigeben (verschiebt es aus dem eigenen Konto)
function shareMachine(mid, fid) {
  const m = S.get(mid);
  if (!m || m.kind !== 'mach' || m.fl) return 0;
  let n = 0;
  for (const [id, e] of [...S]) {
    if (!e || e.fl) continue;
    if (id === mid || (FK.includes(e.kind) && mOf(e) === mid)) {
      S.set(id, e.kind === 'mach' ? { ...e, fl: fid } : { ...e, m: mid, fl: fid });
      outbox[id] = Date.now();
      outbox[PRV + id] = Date.now();
      n++;
    }
  }
  saveOb();
  saveLocal();
  render();
  clearTimeout(flushT);
  flushT = setTimeout(flush, 300);
  return n;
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
