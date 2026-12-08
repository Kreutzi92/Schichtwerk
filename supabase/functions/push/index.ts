// Schichtwerk: verschickt die Push-Mitteilungen.
// Aufruf 1: jede Minute per pg_cron (Header x-cron-secret) -> alle fälligen Mitteilungen.
// Aufruf 2: aus der App mit Anmeldung, Body {test:true} -> Test-Mitteilung an den eigenen Account.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
// Dienst-Schlüssel: alte Projekte haben SUPABASE_SERVICE_ROLE_KEY, neue SUPABASE_SECRET_KEYS (JSON)
function secretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const m = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return m.default ?? Object.values(m)[0] as string; } catch { return ""; }
}
const SRK = secretKey();
const CRON = Deno.env.get("CRON_SECRET") ?? "";
function pubKey(): string {
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) return legacy;
  try { const m = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}"); return m.default ?? Object.values(m)[0] as string; } catch { return ""; }
}
// Vergleich in konstanter Zeit (kein Erraten des Cron-Geheimnisses über Antwortzeiten)
function same(a: string, b: string) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") ?? "https://kreutzi92.github.io/Schichtwerk/",
  Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);
const admin = createClient(URL_, SRK, { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// Ortszeit Deutschland
function berlin(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
// Gesetzliche Feiertage NRW
function holidaysNRW(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mon = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const ost = Date.UTC(y, mon - 1, day), f2 = (n: number) => new Date(ost + n * 864e5).toISOString().slice(0, 10);
  return new Set([`${y}-01-01`, f2(-2), f2(1), `${y}-05-01`, f2(39), f2(50), f2(60), `${y}-10-03`, `${y}-11-01`, `${y}-12-24`, `${y}-12-25`, `${y}-12-26`, `${y}-12-31`]); // 24./31.12. frei (TVöD § 6 Abs. 3)
}

async function send(userId: string, msg: { title: string; body: string; tag?: string }) {
  const { data: subs } = await admin.from("push_subs").select("*").eq("user_id", userId);
  let ok = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 1800, urgency: "high" });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await admin.from("push_subs").delete().eq("endpoint", s.endpoint);
      else console.error("push failed", code, (e as Error).message);
    }
  }
  return ok;
}

// Abends vorher (Standard 20:00): „Schönen freien Tag morgen“ – nur wenn laut Dienstplan wirklich frei
// (Eintrag Frei/Sonntag), am ersten Urlaubstag oder an einem Feiertag in NRW.
const FREI = new Set(["Frei", "Sonntag"]);
async function freeEve(now: { ymd: string; hm: string }, cfgs: { user_id: string; data: { items?: { id: string; on: boolean; t: string }[] } }[]) {
  const users = cfgs.filter((r) => { const it = (r.data?.items ?? []).find((x) => x.id === "free") ?? { on: true, t: "20:00" }; return it.on && it.t === now.hm; }).map((r) => r.user_id);
  if (!users.length) return 0;
  const tom = new Date(Date.UTC(+now.ymd.slice(0, 4), +now.ymd.slice(5, 7) - 1, +now.ymd.slice(8, 10) + 1)).toISOString().slice(0, 10);
  const { data: abs } = await admin.from("entries").select("user_id,id,data").in("user_id", users).in("id", ["a-" + now.ymd, "a-" + tom]).eq("deleted", false);
  const typ = (u: string, d: string) => (abs ?? []).find((a) => a.user_id === u && a.id === "a-" + d)?.data?.typ as string | undefined;
  const hol = holidaysNRW(+tom.slice(0, 4)).has(tom);
  let n = 0;
  for (const u of users) {
    const t1 = typ(u, tom), t0 = typ(u, now.ymd);
    let body = "";
    if (t1 && FREI.has(t1)) body = t0 && FREI.has(t0) ? "Morgen hast du auch noch frei – genieß es!" : "Morgen hast du frei. Schönen freien Tag und erhol dich gut!";
    else if (t1 === "Urlaub" && t0 !== "Urlaub") body = "Ab morgen hast du Urlaub. Erhol dich gut!";
    else if (hol && !t1) body = "Morgen ist Feiertag. Schönen freien Tag!";
    if (body) n += await send(u, { title: "Schönen freien Tag morgen", body, tag: "free-" + tom });
  }
  return n;
}

// Frostwarnung: zur eingestellten Zeit (Standard 15 Min. vor Feierabend) nur, wenn für die Nacht <= 1 °C angesagt ist.
// Wetter: Open-Meteo (kostenlos, ohne Schlüssel). Ort ist im Push-Eintrag des Nutzers gespeichert (auf ~1 km gerundet).
const wxCache = new Map<string, number | null>();
async function nightMin(lat: number, lon: number, ymd: string): Promise<number | null> {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (wxCache.has(k)) return wxCache.get(k)!;
  let v: number | null = null;
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&hourly=temperature_2m&forecast_days=2&timezone=Europe%2FBerlin`, { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    const T: string[] = j?.hourly?.time ?? [], V: number[] = j?.hourly?.temperature_2m ?? [];
    const tom = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10) + 1)).toISOString().slice(0, 10);
    const sel = V.filter((_, i) => (T[i] >= `${ymd}T18:00` && T[i] <= `${tom}T08:00`) && typeof V[i] === "number");
    v = sel.length ? Math.min(...sel) : null;
  } catch (e) { console.error("wetter", (e as Error).message); }
  wxCache.set(k, v);
  return v;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Test aus der App
  if (!CRON || !same(req.headers.get("x-cron-secret") ?? "", CRON)) {
    if (req.method !== "POST") return json({ error: "method" }, 405);
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: u } = await admin.auth.getUser(jwt);
    if (!u?.user) return json({ error: "unauthorized" }, 401);
    // nur mit Zwei-Faktor bzw. bestätigtem Face ID – dieselbe Regel wie in der Datenbank
    const asUser = createClient(URL_, pubKey(), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
    const { data: ok } = await asUser.rpc("session_ok");
    if (ok !== true) return json({ error: "Zwei-Faktor fehlt" }, 403);
    const n = await send(u.user.id, { title: "Test-Mitteilung", body: "Push klappt – Schichtwerk erinnert dich zu deinen Zeiten.", tag: "test" });
    return json({ sent: n });
  }
  // Minütlicher Lauf
  const now = berlin();
  const { data: cfgs } = await admin.from("entries").select("user_id,data").eq("id", "push").eq("deleted", false);
  const freeSent = await freeEve(now, cfgs ?? []);
  if (holidaysNRW(+now.ymd.slice(0, 4)).has(now.ymd)) return json({ skipped: "holiday", freeSent });
  const due = (cfgs ?? []).flatMap((r) => ((r.data?.items ?? []) as { on: boolean; t: string; days: number[]; title: string; body: string; id: string }[])
    .filter((it) => it.id !== "free" && it.on && it.t === now.hm && (it.days ?? [1, 2, 3, 4, 5]).includes(now.wd)).map((it) => ({ user: r.user_id as string, it })));
  if (!due.length) return json({ due: 0 });
  // Urlaub, Krank, Gleittag usw.: an solchen Tagen keine Mitteilung
  const users = [...new Set(due.map((d) => d.user))];
  const { data: abs } = await admin.from("entries").select("user_id").in("user_id", users).eq("id", "a-" + now.ymd).eq("deleted", false);
  const off = new Set((abs ?? []).map((a) => a.user_id));
  let sent = 0;
  for (const d of due) {
    if (off.has(d.user)) continue;
    if (d.it.id === "frost") {
      const c = (cfgs ?? []).find((r) => r.user_id === d.user)?.data ?? {};
      if (typeof c.lat !== "number" || typeof c.lon !== "number") continue;
      const m = await nightMin(c.lat, c.lon, now.ymd);
      if (m == null || m > 1) continue;
      sent += await send(d.user, { title: `Frost heute Nacht (bis ${Math.round(m)} °C)`, body: "Vor Feierabend: Staubbindemaschine und C-Schlauch entleeren, Hydrant absperren, Schlauchleitungen sichern.", tag: "frost-" + now.ymd });
      continue;
    }
    sent += await send(d.user, { title: d.it.title, body: d.it.body, tag: d.it.id });
  }
  return json({ due: due.length, sent });
});
