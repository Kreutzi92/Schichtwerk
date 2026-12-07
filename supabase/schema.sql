-- Schichtwerk: Datenbank für Konten, Sync und Push.
-- Jeder Nutzer sieht und ändert nur seine eigenen Zeilen, und nur nach
-- Anmeldung MIT zweitem Faktor (aal2).

create table if not exists public.entries (
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  id         text not null,
  data       jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists entries_sync on public.entries (user_id, updated_at);
create index if not exists entries_push on public.entries (id) where id = 'push';

create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  p256dh     text not null,
  auth       text not null,
  ua         text,
  created_at timestamptz not null default now()
);

-- Serverzeit statt Handyzeit für den Abgleich
create or replace function public.touch() returns trigger language plpgsql as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists entries_touch on public.entries;
create trigger entries_touch before insert or update on public.entries
  for each row execute function public.touch();

alter table public.entries   enable row level security;
alter table public.push_subs enable row level security;

-- Face ID / Passkey: ein Passkey zählt wie Passwort + Code, aber nur, wenn ALLE
-- Passkeys des Kontos mit zweitem Faktor bestätigt wurden. Supabase erlaubt das
-- Anlegen eines Passkeys schon mit Passwort allein; ein so untergeschobener
-- Passkey sperrt deshalb jede Passkey-Anmeldung, bis er mit Code gelöscht ist.
create table if not exists public.passkey_trust (
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  cred_id    uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, cred_id)
);
alter table public.passkey_trust enable row level security;
drop policy if exists own_trust on public.passkey_trust;
create policy own_trust on public.passkey_trust for all to authenticated
  using (user_id = auth.uid() and coalesce(auth.jwt()->>'aal','') = 'aal2')
  with check (user_id = auth.uid() and coalesce(auth.jwt()->>'aal','') = 'aal2');
revoke all on public.passkey_trust from anon;

create or replace function public.passkeys_trusted(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.passkey_trust t join auth.webauthn_credentials w
                   on w.id = t.cred_id and w.user_id = t.user_id where t.user_id = u)
     and not exists (select 1 from auth.webauthn_credentials w where w.user_id = u
                       and not exists (select 1 from public.passkey_trust t
                                        where t.user_id = u and t.cred_id = w.id))
$$;
revoke all on function public.passkeys_trusted(uuid) from public, anon, authenticated;

create or replace function public.is_me(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select u = auth.uid() and (
    coalesce(auth.jwt()->>'aal','') = 'aal2'
    or (exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) a
                 where a->>'method' = 'passkey')
        and public.passkeys_trusted(u)))
$$;
revoke all on function public.is_me(uuid) from public, anon;
grant execute on function public.is_me(uuid) to authenticated;

-- Für App und Edge Functions: reicht die aktuelle Anmeldung?
create or replace function public.session_ok() returns boolean
language sql stable security definer set search_path = '' as $$ select public.is_me(auth.uid()) $$;
revoke all on function public.session_ok() from public, anon;
grant execute on function public.session_ok() to authenticated;

drop policy if exists own_entries on public.entries;
create policy own_entries on public.entries for all to authenticated
  using (public.is_me(user_id)) with check (public.is_me(user_id));
drop policy if exists own_subs on public.push_subs;
create policy own_subs on public.push_subs for all to authenticated
  using (public.is_me(user_id)) with check (public.is_me(user_id));

revoke all on public.entries, public.push_subs from anon;

-- Konto selbst löschen (DSGVO): löscht Nutzer samt aller Einträge
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'aal2 required'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- (roster_usage entfernt: KI-Dienstplan gibt es nicht mehr)
-- Fotos (Schäden): privater Bucket, jeder nur in seinem Ordner <user_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'];
drop policy if exists fotos_own_select on storage.objects;
drop policy if exists fotos_own_insert on storage.objects;
drop policy if exists fotos_own_delete on storage.objects;
create policy fotos_own_select on storage.objects for select to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.is_me((select auth.uid())));
create policy fotos_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.is_me((select auth.uid())));
create policy fotos_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = (select auth.uid())::text and public.is_me((select auth.uid())));


-- ===== Härtung (Dez. 2026): Registrierung nur per Freigabeliste, Mengengrenzen, Rechte =====
-- ===== Sicherheit (Stand Dez. 2026) =====
-- 1) Registrierung nur für freigegebene E-Mails
create table if not exists public.app_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;
create table if not exists public.signup_allow (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  added_by uuid default auth.uid() references auth.users(id) on delete set null,
  added_at timestamptz not null default now()
);
alter table public.signup_allow enable row level security;
create or replace function public.am_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid()) and public.is_me(auth.uid()) $$;
revoke all on function public.am_admin() from public, anon;
grant execute on function public.am_admin() to authenticated;
drop policy if exists allow_admin on public.signup_allow;
create policy allow_admin on public.signup_allow for all to authenticated using (public.am_admin()) with check (public.am_admin());
revoke all on public.signup_allow from anon, authenticated;
grant select, insert, delete on public.signup_allow to authenticated;

create or replace function public.check_signup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or not exists (select 1 from public.signup_allow s where s.email = lower(new.email)) then
    raise exception 'Registrierung nur mit Freigabe' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.check_signup() from public, anon, authenticated;
drop trigger if exists signup_allowlist on auth.users;
create trigger signup_allowlist before insert on auth.users for each row execute function public.check_signup();

-- 2) Mengengrenzen pro Konto
create or replace function public.entries_quota() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.data is not null and octet_length(new.data::text) > 65536 then
    raise exception 'Eintrag zu groß (max. 64 KB)' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.entries e where e.user_id = new.user_id) >= 20000 then
    raise exception 'Speichergrenze erreicht (20.000 Einträge)' using errcode = 'P0001';
  end if;
  if length(new.id) > 100 then raise exception 'ID zu lang' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.entries_quota() from public, anon, authenticated;
drop trigger if exists entries_quota on public.entries;
create trigger entries_quota before insert or update on public.entries for each row execute function public.entries_quota();

create or replace function public.subs_quota() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.push_subs s where s.user_id = new.user_id) >= 10 then
    raise exception 'Zu viele Geräte für Push (max. 10)' using errcode = 'P0001';
  end if;
  if length(new.endpoint) > 1000 or length(new.p256dh) > 200 or length(new.auth) > 100 then
    raise exception 'Ungültige Push-Daten' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.subs_quota() from public, anon, authenticated;
drop trigger if exists subs_quota on public.push_subs;
create trigger subs_quota before insert on public.push_subs for each row execute function public.subs_quota();

-- Fotos: max. 1 MB je Foto (App liefert ~250 KB), max. 300 Fotos je Konto
update storage.buckets set file_size_limit = 1048576 where id = 'fotos';
create or replace function public.fotos_quota() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.bucket_id = 'fotos' and (select count(*) from storage.objects o where o.bucket_id = 'fotos'
        and (storage.foldername(o.name))[1] = (storage.foldername(new.name))[1]) >= 300 then
    raise exception 'Fotogrenze erreicht (300 Fotos)' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.fotos_quota() from public, anon, authenticated;
drop trigger if exists fotos_quota on storage.objects;
create trigger fotos_quota before insert on storage.objects for each row execute function public.fotos_quota();

-- 3) Überflüssige Rechte entziehen
revoke truncate, references, trigger on public.entries, public.push_subs, public.passkey_trust from anon, authenticated;
revoke all on public.entries, public.push_subs, public.passkey_trust from anon;
revoke execute on function public.touch() from public, anon, authenticated;

-- 4) Alte KI-Funktion: Zähler-Tabelle wird nicht mehr gebraucht
drop table if exists public.roster_usage;


-- ===== Sperrbildschirm-Widget: persönlicher Nur-Lese-Schlüssel, liefert nur die Zusammenfassung 'wsum' =====
create table if not exists public.widget_tokens (
  user_id    uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  hash       text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.widget_tokens enable row level security;
revoke all on public.widget_tokens from anon, authenticated;
grant select (user_id, created_at), insert (hash), delete on public.widget_tokens to authenticated;
drop policy if exists wt_own on public.widget_tokens;
create policy wt_own on public.widget_tokens for all to authenticated using (public.is_me(user_id)) with check (public.is_me(user_id));
create or replace function public.widget_status(tok text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select e.data from public.widget_tokens w
  join public.entries e on e.user_id = w.user_id and e.id = 'wsum' and not e.deleted
  where length(tok) between 40 and 100
    and w.hash = encode(sha256(convert_to(tok, 'UTF8')), 'hex')
$$;
revoke all on function public.widget_status(text) from public;
grant execute on function public.widget_status(text) to anon, authenticated;
