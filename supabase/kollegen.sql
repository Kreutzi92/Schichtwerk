-- ===== Kollegen sperren / entsperren (Dez. 2026) =====
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run.
-- Voraussetzung: invite.sql ist schon gelaufen. Kann mehrfach ausgeführt werden.
-- Gesperrt = Konto und Daten bleiben, aber kein Zugriff mehr. Entsperren gibt den Zugang zurück.
-- Endgültig löschen macht die Funktion "invite" (Aktion "delete"), weil dafür der Dienst-Schlüssel nötig ist.

alter table public.signup_allow add column if not exists blocked boolean not null default false;
grant update (blocked) on public.signup_allow to authenticated;  -- Zeilen-Regel: nur der Admin

-- Zugang nur mit Eintrag in der Freigabeliste UND nicht gesperrt.
create or replace function public.is_me(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u = auth.uid()
    and exists (select 1 from public.signup_allow s
                 where s.email = lower(coalesce(auth.jwt()->>'email', '')) and not s.blocked)
    and (
    coalesce(auth.jwt()->>'aal','') = 'aal2'
    or (exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a
                 where a->>'method' = 'passkey')
        and public.passkeys_trusted(u)))
$$;
revoke all on function public.is_me(uuid) from public, anon;
grant execute on function public.is_me(uuid) to authenticated;

-- Der Admin kann sich nicht selbst sperren.
create or replace function public.signup_allow_guard_upd() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.blocked and old.email = lower(coalesce(auth.jwt()->>'email', '')) then
    raise exception 'Du kannst dich nicht selbst sperren.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.signup_allow_guard_upd() from public, anon, authenticated;
drop trigger if exists signup_allow_guard_upd on public.signup_allow;
create trigger signup_allow_guard_upd before update on public.signup_allow for each row execute function public.signup_allow_guard_upd();

-- Liste für den Admin, jetzt mit "gesperrt".
drop function if exists public.admin_users();
create function public.admin_users() returns table (
  email text, full_name text, pnr text, company text, added_at timestamptz, invited_at timestamptz, status text, blocked boolean)
language sql stable security definer set search_path = '' as $$
  select s.email, s.full_name, s.pnr, s.company, s.added_at, s.invited_at,
         case when s.blocked then 'gesperrt'
              when u.id is null then case when s.invited_at is null then 'freigegeben' else 'eingeladen' end
              when u.email_confirmed_at is null then 'eingeladen'
              else 'aktiv' end,
         s.blocked
  from public.signup_allow s left join auth.users u on lower(u.email) = s.email
  where public.am_admin()
  order by s.added_at
$$;
revoke all on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;
