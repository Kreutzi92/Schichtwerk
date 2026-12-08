-- ===== Admin festlegen (einmalig) =====
-- Im Supabase-Dashboard: SQL Editor → New query → einfügen → DEINE@EMAIL.DE ersetzen → Run.
-- Der Admin darf Kollegen freigeben und Namen/Personal-Nr. für den Monatsbericht eintragen.
-- Admin wird man bewusst NUR hier (nicht in der App), damit sich niemand selbst zum Admin machen kann.

-- 1) Dein Konto wird Admin
insert into public.app_admins (user_id)
select id from auth.users where lower(email) = lower('DEINE@EMAIL.DE')
on conflict do nothing;

-- 2) Deine E-Mail steht auch in der Freigabeliste (dort wird dein Name gespeichert)
insert into public.signup_allow (email)
select lower(email) from auth.users where lower(email) = lower('DEINE@EMAIL.DE')
on conflict (email) do nothing;

-- 3) Kontrolle: bei deiner E-Mail muss admin = true stehen
select u.email, exists (select 1 from public.app_admins a where a.user_id = u.id) as admin, s.full_name, s.pnr
from auth.users u left join public.signup_allow s on s.email = lower(u.email);
