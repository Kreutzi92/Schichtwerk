-- ===== Betrieb & gemeinsame Geräte (Dez. 2026) =====
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run.
-- Voraussetzung: schema.sql, monthly.sql, invite.sql, kollegen.sql sind schon gelaufen. Kann mehrfach ausgeführt werden.
--
-- Ein Betrieb (fleets) hat Mitglieder (fleet_members, per E-Mail, Rolle admin/fahrer) und gemeinsame Einträge
-- (fleet_entries): Geräte und alles, was am Gerät hängt (Tagesbögen, Betriebsstunden, Tanken, Wartung, Schäden,
-- Übergaben, Anleitungen). Arbeitszeit, Gleitzeit, Urlaub und Gehalt bleiben privat in entries.
-- Zugriff nur für Mitglieder, die freigegeben, nicht gesperrt und mit zweitem Faktor angemeldet sind (is_me).

create table if not exists public.fleets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  created_at timestamptz not null default now()
);
create table if not exists public.fleet_members (
  fleet_id uuid not null references public.fleets (id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null default 'fahrer' check (role in ('admin', 'fahrer')),
  added_at timestamptz not null default now(),
  primary key (fleet_id, email)
);
create table if not exists public.fleet_entries (
  fleet_id uuid not null references public.fleets (id) on delete cascade,
  id text not null check (length(id) between 1 and 120),
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (fleet_id, id)
);
create index if not exists fleet_entries_sync on public.fleet_entries (fleet_id, updated_at);

-- Rolle des angemeldeten Nutzers im Betrieb (null = kein Mitglied / kein Zugang)
create or replace function public.fleet_role(f uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role from public.fleet_members m
  where m.fleet_id = f and m.email = lower(coalesce(auth.jwt()->>'email', '')) and public.is_me(auth.uid())
$$;
revoke all on function public.fleet_role(uuid) from public, anon;
grant execute on function public.fleet_role(uuid) to authenticated;

-- Serverzeit, wer zuletzt geändert hat, Größen- und Mengengrenzen
create or replace function public.fleet_entries_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  if new.data is not null and octet_length(new.data::text) > 65536 then
    raise exception 'Eintrag zu groß' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.fleet_entries e where e.fleet_id = new.fleet_id) >= 200000 then
    raise exception 'Zu viele Einträge im Betrieb' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.fleet_entries_touch() from public, anon, authenticated;
drop trigger if exists fleet_entries_touch on public.fleet_entries;
create trigger fleet_entries_touch before insert or update on public.fleet_entries
  for each row execute function public.fleet_entries_touch();

alter table public.fleets enable row level security;
alter table public.fleet_members enable row level security;
alter table public.fleet_entries enable row level security;

drop policy if exists fl_sel on public.fleets;
create policy fl_sel on public.fleets for select to authenticated using (public.fleet_role(id) is not null);
drop policy if exists fm_sel on public.fleet_members;
create policy fm_sel on public.fleet_members for select to authenticated using (public.fleet_role(fleet_id) is not null);
drop policy if exists fe_sel on public.fleet_entries;
drop policy if exists fe_ins on public.fleet_entries;
drop policy if exists fe_upd on public.fleet_entries;
create policy fe_sel on public.fleet_entries for select to authenticated using (public.fleet_role(fleet_id) is not null);
create policy fe_ins on public.fleet_entries for insert to authenticated with check (public.fleet_role(fleet_id) is not null);
create policy fe_upd on public.fleet_entries for update to authenticated
  using (public.fleet_role(fleet_id) is not null) with check (public.fleet_role(fleet_id) is not null);

revoke all on public.fleets, public.fleet_members, public.fleet_entries from anon, authenticated;
grant select on public.fleets, public.fleet_members to authenticated;
grant select, insert, update on public.fleet_entries to authenticated;

-- Meine Betriebe
create or replace function public.my_fleets() returns table (id uuid, name text, role text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.name, m.role from public.fleets f
  join public.fleet_members m on m.fleet_id = f.id
  where m.email = lower(coalesce(auth.jwt()->>'email', '')) and public.is_me(auth.uid())
  order by f.created_at
$$;
revoke all on function public.my_fleets() from public, anon;
grant execute on function public.my_fleets() to authenticated;

-- Betrieb anlegen: nur der App-Admin. Er wird selbst Betriebs-Admin.
create or replace function public.fleet_create(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f uuid;
begin
  if not public.am_admin() then raise exception 'Nur der Admin kann einen Betrieb anlegen.' using errcode = 'P0001'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 80 then
    raise exception 'Bitte einen Namen angeben (2–80 Zeichen).' using errcode = 'P0001';
  end if;
  insert into public.fleets (name) values (trim(p_name)) returning id into f;
  insert into public.fleet_members (fleet_id, email, role) values (f, lower(auth.jwt()->>'email'), 'admin');
  return f;
end $$;
revoke all on function public.fleet_create(text) from public, anon;
grant execute on function public.fleet_create(text) to authenticated;

-- Mitglieder mit Namen (für die Liste in den Einstellungen)
create or replace function public.fleet_people(f uuid) returns table (email text, full_name text, role text)
language sql stable security definer set search_path = '' as $$
  select m.email, s.full_name, m.role from public.fleet_members m
  left join public.signup_allow s on s.email = m.email
  where m.fleet_id = f and public.fleet_role(f) is not null
  order by m.role, s.full_name nulls last, m.email
$$;
revoke all on function public.fleet_people(uuid) from public, anon;
grant execute on function public.fleet_people(uuid) to authenticated;

-- Kollegen hinzufügen / Rolle ändern / entfernen: nur Betriebs-Admins. Nur freigegebene E-Mails.
create or replace function public.fleet_set_member(f uuid, p_email text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if public.fleet_role(f) is distinct from 'admin' then raise exception 'Nur Betriebs-Admins.' using errcode = 'P0001'; end if;
  if p_role not in ('admin', 'fahrer') then raise exception 'Ungültige Rolle.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.signup_allow s where s.email = e) then
    raise exception 'Diese E-Mail ist nicht freigegeben – erst einladen.' using errcode = 'P0001';
  end if;
  if e = lower(auth.jwt()->>'email') and p_role <> 'admin' then
    raise exception 'Du kannst dir die Admin-Rolle nicht selbst nehmen.' using errcode = 'P0001';
  end if;
  insert into public.fleet_members (fleet_id, email, role) values (f, e, p_role)
  on conflict (fleet_id, email) do update set role = excluded.role;
end $$;
revoke all on function public.fleet_set_member(uuid, text, text) from public, anon;
grant execute on function public.fleet_set_member(uuid, text, text) to authenticated;

create or replace function public.fleet_remove_member(f uuid, p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if public.fleet_role(f) is distinct from 'admin' then raise exception 'Nur Betriebs-Admins.' using errcode = 'P0001'; end if;
  if e = lower(auth.jwt()->>'email') then raise exception 'Du kannst dich nicht selbst entfernen.' using errcode = 'P0001'; end if;
  delete from public.fleet_members where fleet_id = f and email = e;
end $$;
revoke all on function public.fleet_remove_member(uuid, text) from public, anon;
grant execute on function public.fleet_remove_member(uuid, text) to authenticated;
