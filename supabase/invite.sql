-- ===== Einladungen, Betrieb, Sperren (Dez. 2026) =====
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run.
-- Voraussetzung: schema.sql und monthly.sql sind schon gelaufen. Kann mehrfach ausgeführt werden.
-- 1) Neue Spalten: Betrieb (gibt der Kollege selbst an), Zeitpunkt der Einladung.
-- 2) Wer aus der Freigabeliste entfernt wird, kommt SOFORT nicht mehr an seine Daten (auch mit bestehendem Konto).
-- 3) Der Admin sieht eine Liste mit Name, Betrieb und Status – aber nie die Einträge der Kollegen.

alter table public.signup_allow add column if not exists company text check (company is null or length(company) between 2 and 80);
alter table public.signup_allow add column if not exists invited_at timestamptz;

-- Sicherheitsnetz: Admins stehen immer selbst in der Freigabeliste (sonst würden sie sich mit 2) aussperren).
insert into public.signup_allow (email)
select lower(u.email) from auth.users u join public.app_admins a on a.user_id = u.id
on conflict (email) do nothing;

-- 2) Zugang nur, solange die E-Mail in der Freigabeliste steht.
create or replace function public.is_me(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u = auth.uid()
    and exists (select 1 from public.signup_allow s where s.email = lower(coalesce(auth.jwt()->>'email', '')))
    and (
    coalesce(auth.jwt()->>'aal','') = 'aal2'
    or (exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a
                 where a->>'method' = 'passkey')
        and public.passkeys_trusted(u)))
$$;
revoke all on function public.is_me(uuid) from public, anon;
grant execute on function public.is_me(uuid) to authenticated;

-- Der Admin kann sich nicht selbst aus der Liste entfernen.
create or replace function public.signup_allow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.email = lower(coalesce(auth.jwt()->>'email', '')) then
    raise exception 'Du kannst dich nicht selbst entfernen.' using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function public.signup_allow_guard() from public, anon, authenticated;
drop trigger if exists signup_allow_guard on public.signup_allow;
create trigger signup_allow_guard before delete on public.signup_allow for each row execute function public.signup_allow_guard();

-- Eigenes Profil (für den Monatsbericht und die Einstellungen), jetzt mit Betrieb.
create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_me(auth.uid()) then
    (select jsonb_build_object('name', s.full_name, 'pnr', s.pnr, 'company', s.company)
       from auth.users u join public.signup_allow s on s.email = lower(u.email) where u.id = auth.uid()) end
$$;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- Betrieb selbst angeben (auch direkt nach der Einladung, noch vor dem zweiten Faktor). Nur die eigene Zeile.
create or replace function public.set_my_company(p text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Anmeldung nötig' using errcode = 'P0001'; end if;
  if p is null or length(trim(p)) not between 2 and 80 then raise exception 'Bitte den Betrieb angeben (2–80 Zeichen).' using errcode = 'P0001'; end if;
  update public.signup_allow set company = trim(p) where email = lower(coalesce(auth.jwt()->>'email', ''));
end $$;
revoke all on function public.set_my_company(text) from public, anon;
grant execute on function public.set_my_company(text) to authenticated;

-- Liste für den Admin: Name, Betrieb, Status. Keine Arbeitszeiten, keine Einträge.
create or replace function public.admin_users() returns table (
  email text, full_name text, pnr text, company text, added_at timestamptz, invited_at timestamptz, status text)
language sql stable security definer set search_path = '' as $$
  select s.email, s.full_name, s.pnr, s.company, s.added_at, s.invited_at,
         case when u.id is null then case when s.invited_at is null then 'freigegeben' else 'eingeladen' end
              when u.email_confirmed_at is null then 'eingeladen'
              else 'aktiv' end
  from public.signup_allow s left join auth.users u on lower(u.email) = s.email
  where public.am_admin()
  order by s.added_at
$$;
revoke all on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;
