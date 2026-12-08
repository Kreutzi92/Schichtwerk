// Schichtwerk: Wochen- oder Monatsbericht als PDF per Mail an die eigene Vorgesetzte / den eigenen Vorgesetzten.
// Body { kind: "week"|"month", period, label, filename, pdf (Base64) }.
// Der Empfänger kommt NICHT aus dem Body, sondern aus der Tabelle report_boss (nur der eigene Eintrag).
// So lässt sich die Funktion nicht missbrauchen, um beliebigen Adressen Mails zu schicken.
// Verschickt über die Brevo-API. Secrets (Edge Functions → Secrets): BREVO_API_KEY, REPORT_FROM (Absender-Adresse,
// muss in Brevo als Absender bestätigt sein).
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
function secretKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try { const m = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return m.default ?? Object.values(m)[0] as string; } catch { return ""; }
}
function pubKey(): string {
  const legacy = Deno.env.get("SUPABASE_ANON_KEY");
  if (legacy) return legacy;
  try { const m = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}"); return m.default ?? Object.values(m)[0] as string; } catch { return ""; }
}
const BREVO = Deno.env.get("BREVO_API_KEY") ?? "";
const FROM = Deno.env.get("REPORT_FROM") ?? "";
const PRO_TAG = 15; // höchstens so viele Mails je Person in 24 Stunden
const admin = createClient(URL_, secretKey(), { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!BREVO || !FROM) return json({ error: "Mailversand nicht eingerichtet (Secrets BREVO_API_KEY und REPORT_FROM fehlen)." }, 500);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const asUser = createClient(URL_, pubKey(), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  // my_profile ist nur gefüllt, wenn der Nutzer freigegeben, nicht gesperrt und mit zweitem Faktor angemeldet ist
  const { data: prof } = await asUser.rpc("my_profile");
  const { data: who } = await asUser.auth.getUser(jwt);
  const uid = who?.user?.id, userMail = (who?.user?.email ?? "").toLowerCase();
  if (!prof || !uid) return json({ error: "Nicht angemeldet oder kein Zugang." }, 403);

  let b: { kind?: string; period?: string; label?: string; filename?: string; pdf?: string } = {};
  try { b = await req.json(); } catch { /* leer */ }
  const kind = String(b.kind ?? ""), period = String(b.period ?? ""), label = String(b.label ?? "").slice(0, 120);
  if (!["week", "month"].includes(kind) || !period || period.length > 80) return json({ error: "Ungültiger Bericht." }, 400);
  const pdf = String(b.pdf ?? "");
  if (!pdf || pdf.length > 7_000_000) return json({ error: "PDF fehlt oder ist zu groß (max. 5 MB)." }, 400);
  if (!pdf.startsWith("JVBERi")) return json({ error: "Das ist keine PDF-Datei." }, 400); // "%PDF" in Base64
  const filename = (String(b.filename ?? "Bericht.pdf").replace(/[^\wÄÖÜäöüß.-]+/g, "_").slice(0, 100) || "Bericht") .replace(/(\.pdf)?$/i, ".pdf");

  const { data: boss } = await asUser.from("report_boss").select("boss_email,boss_name").maybeSingle();
  if (!boss?.boss_email) return json({ error: "Bitte zuerst eine/n Vorgesetzte/n eintragen." }, 400);

  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await admin.from("report_sends").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("sent_at", since);
  if ((count ?? 0) >= PRO_TAG) return json({ error: `Heute schon ${PRO_TAG} Berichte gesendet. Bitte morgen wieder.` }, 429);

  const name = String(prof.name ?? "").trim() || userMail, firma = String(prof.company ?? "").trim();
  const art = kind === "week" ? "Wochenbericht" : "Monatsbericht";
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"></head>
<body style="margin:0;padding:0;background-color:#eef3f0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef3f0" style="background-color:#eef3f0;"><tr><td align="center" style="padding:32px 16px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<tr><td align="center" style="padding-bottom:12px;"><img src="https://kreutzi92.github.io/Schichtwerk/icon-192.png" width="56" height="56" alt="Schichtwerk" style="display:block;width:56px;height:56px;border-radius:14px;border:0;"></td></tr>
<tr><td align="center" style="font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#255a43;padding-bottom:20px;">Schichtwerk</td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #d6e2db;border-radius:24px;padding:28px 24px;">
<p style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#0b1510;">${esc(art)} von ${esc(name)} 📄</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.5;color:#4a5a51;">${esc(name)}${firma ? ` (${esc(firma)})` : ""} hat dir einen Bericht aus Schichtwerk geschickt. Die PDF hängt an dieser Mail.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:15px;line-height:1.45;color:#1d2a23;border-top:1px solid #e3ebe6;">
<tr><td style="padding:10px 0;color:#6b7d72;">Bericht</td><td align="right" style="padding:10px 0;font-weight:700;">${esc(label || art)}</td></tr>
<tr><td style="padding:10px 0;color:#6b7d72;border-top:1px solid #e3ebe6;">Gesendet</td><td align="right" style="padding:10px 0;font-weight:700;border-top:1px solid #e3ebe6;">${new Date().toLocaleString("de-DE", { timeZone: "Europe/Berlin", dateStyle: "short", timeStyle: "short" })}</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:18px 8px 0;font-size:13px;line-height:1.5;color:#6b7d72;">Fragen zum Bericht? Antworte einfach auf diese Mail – sie geht direkt an ${esc(name)}.</td></tr>
</table></td></tr></table></body></html>`;

  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "Schichtwerk", email: FROM },
      to: [{ email: boss.boss_email, ...(boss.boss_name ? { name: boss.boss_name } : {}) }],
      replyTo: { email: userMail, name },
      subject: `${label || art} – ${name}`,
      htmlContent: html,
      attachment: [{ name: filename, content: pdf }],
    }),
  });
  if (!r.ok) {
    const t = (await r.text()).slice(0, 300);
    if (r.status === 401 && /ip/i.test(t)) return json({ error: "Brevo blockiert den Server (unbekannte IP). In Brevo unter Security → Authorised IPs die IP-Sperre ausschalten." }, 502);
    return json({ error: `Mail nicht verschickt (Brevo ${r.status}): ${t}` }, 502);
  }
  await admin.from("report_sends").insert({ user_id: uid, kind, period, to_email: boss.boss_email });
  return json({ ok: true, to: boss.boss_name || boss.boss_email });
});
