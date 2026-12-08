-- ===== Monatsbericht (Dez. 2026) =====
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run.
-- 1) Name und Personal-Nr. trägt der Admin bei der Freigabe ein; der Nutzer kann sie nicht ändern.
-- 2) Ein abgeschlossener Monat wird als feste Kopie gespeichert (mit Serverzeit und Prüfsumme).
-- 3) Schichten und Abwesenheiten in abgeschlossenen Monaten nimmt der Server nicht mehr an.

alter table public.signup_allow add column if not exists full_name text check (full_name is null or length(full_name) between 2 and 80);
alter table public.signup_allow add column if not exists pnr text check (pnr is null or length(pnr) <= 30);
grant update (full_name, pnr) on public.signup_allow to authenticated;

create or replace function public.my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when public.is_me(auth.uid()) then
    (select jsonb_build_object('name', s.full_name, 'pnr', s.pnr)
       from auth.users u join public.signup_allow s on s.email = lower(u.email) where u.id = auth.uid()) end
$$;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

create table if not exists public.month_reports (
  user_id   uuid not null references auth.users(id) on delete cascade,
  ym        text not null check (ym ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  closed_at timestamptz not null default now(),
  full_name text not null,
  pnr       text,
  data      jsonb not null,
  raw       jsonb not null,
  hash      text not null,
  primary key (user_id, ym)
);
alter table public.month_reports enable row level security;
revoke all on public.month_reports from anon, authenticated;
grant select on public.month_reports to authenticated;
drop policy if exists mr_own on public.month_reports;
create policy mr_own on public.month_reports for select to authenticated using (public.is_me(user_id));

create or replace function public.close_month(p_ym text, p_data jsonb) returns public.month_reports
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); p jsonb; r public.month_reports;
begin
  if not public.is_me(u) then raise exception 'Anmeldung nötig' using errcode = 'P0001'; end if;
  if p_ym is null or p_ym !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'Monat ungültig' using errcode = 'P0001'; end if;
  if p_ym >= to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM') then raise exception 'Der Monat ist noch nicht vorbei.' using errcode = 'P0001'; end if;
  if p_data is null or octet_length(p_data::text) > 60000 then raise exception 'Bericht ungültig' using errcode = 'P0001'; end if;
  select * into r from public.month_reports m where m.user_id = u and m.ym = p_ym;
  if found then return r; end if;
  if exists (select 1 from public.entries e where e.user_id = u and not e.deleted and e.data->>'kind' = 'shift'
               and left(e.data->>'date', 7) = p_ym and coalesce((e.data->>'unb')::boolean, false)) then
    raise exception 'Es sind noch Tage nicht bestätigt. Bitte erst in der App bestätigen.' using errcode = 'P0001';
  end if;
  p := public.my_profile();
  if p is null or coalesce(p->>'name', '') = '' then
    raise exception 'Dein Name ist noch nicht hinterlegt. Der Admin trägt ihn bei deiner Freigabe ein.' using errcode = 'P0001';
  end if;
  insert into public.month_reports (user_id, ym, full_name, pnr, data, raw, hash)
  values (u, p_ym, p->>'name', nullif(p->>'pnr', ''), p_data,
    coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'data', e.data, 'updated_at', e.updated_at) order by e.id)
                from public.entries e where e.user_id = u and not e.deleted
                 and e.data->>'kind' in ('shift', 'abs') and left(e.data->>'date', 7) = p_ym), '[]'::jsonb), '')
  returning * into r;
  update public.month_reports m set hash = encode(sha256(convert_to(
      r.user_id::text || r.ym || r.full_name || coalesce(r.pnr, '') || r.closed_at::text || r.data::text || r.raw::text, 'UTF8')), 'hex')
    where m.user_id = u and m.ym = p_ym returning * into r;
  return r;
end $$;
revoke all on function public.close_month(text, jsonb) from public, anon;
grant execute on function public.close_month(text, jsonb) to authenticated;

-- Schichten/Abwesenheiten in abgeschlossenen Monaten: Änderungen werden vom Server verworfen
create or replace function public.entries_lock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d1 text; d2 text;
begin
  if tg_op = 'UPDATE' and old.data->>'kind' in ('shift', 'abs') then d1 := left(old.data->>'date', 7); end if;
  if new.data->>'kind' in ('shift', 'abs') then d2 := left(new.data->>'date', 7); end if;
  if (d1 is not null or d2 is not null) and exists (select 1 from public.month_reports m
       where m.user_id = new.user_id and m.ym in (d1, d2)) then
    return null;
  end if;
  return new;
end $$;
revoke all on function public.entries_lock() from public, anon, authenticated;
drop trigger if exists entries_lock on public.entries;
create trigger entries_lock before insert or update on public.entries for each row execute function public.entries_lock();

-- Die App löscht nie hart (nur deleted = true). Hartes Löschen am Lock vorbei unterbinden.
revoke delete on public.entries from authenticated;
