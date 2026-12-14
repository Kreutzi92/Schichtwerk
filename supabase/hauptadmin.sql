-- ===== Hauptadmin: volle Rechte in allen Betrieben (Dez. 2026) =====
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run.
-- Voraussetzung: betrieb.sql ist gelaufen. Kann mehrfach ausgeführt werden.
-- Der App-Admin (app_admins, siehe admin.sql) gilt in JEDEM Betrieb als Admin – auch ohne Mitglied zu sein:
-- alle Betriebe sehen, anlegen, umbenennen, Mitglieder und Rollen verwalten, Geräte freigeben.
-- Arbeitszeit, Urlaub und Gehalt der Kollegen sieht auch der Hauptadmin nicht (die liegen nicht im Betrieb).

create or replace function public.fleet_role(f uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when public.am_admin() and exists (select 1 from public.fleets x where x.id = f) then 'admin'
    else (select m.role from public.fleet_members m
          where m.fleet_id = f and m.email = lower(coalesce(auth.jwt()->>'email', '')) and public.is_me(auth.uid()))
  end
$$;
revoke all on function public.fleet_role(uuid) from public, anon;
grant execute on function public.fleet_role(uuid) to authenticated;

-- Meine Betriebe; der Hauptadmin sieht alle (Rolle "haupt", wenn er nicht selbst Mitglied ist)
create or replace function public.my_fleets() returns table (id uuid, name text, role text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.name,
         coalesce(m.role, case when public.am_admin() then 'haupt' end) as role
  from public.fleets f
  left join public.fleet_members m on m.fleet_id = f.id and m.email = lower(coalesce(auth.jwt()->>'email', ''))
  where public.is_me(auth.uid()) and (m.email is not null or public.am_admin())
  order by f.created_at
$$;
revoke all on function public.my_fleets() from public, anon;
grant execute on function public.my_fleets() to authenticated;

-- Betrieb umbenennen: Betriebs-Admins und Hauptadmin
create or replace function public.fleet_rename(f uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.fleet_role(f) is distinct from 'admin' then raise exception 'Nur Admins.' using errcode = 'P0001'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 80 then
    raise exception 'Bitte einen Namen angeben (2–80 Zeichen).' using errcode = 'P0001';
  end if;
  update public.fleets set name = trim(p_name) where id = f;
end $$;
revoke all on function public.fleet_rename(uuid, text) from public, anon;
grant execute on function public.fleet_rename(uuid, text) to authenticated;

-- Betrieb löschen: nur der Hauptadmin und nur, solange keine gemeinsamen Geräte darin sind
-- (sonst ginge die ganze Gerätehistorie verloren).
create or replace function public.fleet_delete(f uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.am_admin() then raise exception 'Nur der Hauptadmin.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.fleet_entries e where e.fleet_id = f and not e.deleted) then
    raise exception 'Im Betrieb sind noch Geräte – erst entfernen.' using errcode = 'P0001';
  end if;
  delete from public.fleets where id = f;
end $$;
revoke all on function public.fleet_delete(uuid) from public, anon;
grant execute on function public.fleet_delete(uuid) to authenticated;
