// Schichtwerk: Kollegen einladen.
// Nur der Admin (mit Zwei-Faktor bzw. bestätigtem Face ID) darf das. Body: { email, name }.
// Trägt die E-Mail in die Freigabeliste ein und verschickt die Einladungsmail von Supabase.
// Der Link in der Mail öffnet die App; dort legt der Kollege Passwort und Betrieb fest.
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
const SITE = Deno.env.get("SITE_URL") ?? "https://kreutzi92.github.io/Schichtwerk/";
const admin = createClient(URL_, secretKey(), { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const asUser = createClient(URL_, pubKey(), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: isAdmin } = await asUser.rpc("am_admin");
  if (isAdmin !== true) return json({ error: "Nur der Admin darf einladen." }, 403);

  let body: { email?: string; name?: string } = {};
  try { body = await req.json(); } catch { /* leer */ }
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return json({ error: "Bitte eine gültige E-Mail." }, 400);
  if (name.length < 2 || name.length > 80) return json({ error: "Bitte den Namen eintragen (2–80 Zeichen)." }, 400);

  const { error: e1 } = await admin.from("signup_allow")
    .upsert({ email, full_name: name, invited_at: new Date().toISOString() }, { onConflict: "email" });
  if (e1) return json({ error: "Freigabe nicht gespeichert: " + e1.message }, 500);

  const { error: e2 } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: SITE });
  if (e2) {
    if (/already|registered|exists/i.test(e2.message)) return json({ ok: true, existing: true });
    if (/rate|limit/i.test(e2.message)) return json({ error: "Mail-Limit erreicht. Eigenen Mailversand einrichten oder später erneut einladen." }, 429);
    return json({ error: "Einladung nicht verschickt: " + e2.message }, 500);
  }
  return json({ ok: true });
});
