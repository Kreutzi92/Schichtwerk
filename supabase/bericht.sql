-- ===== Berichte an Vorgesetzte/n senden (Dez. 2026) =====
-- Einmal im Supabase-Dashboard ausführen: SQL Editor → New query → alles einfügen → Run.
-- Voraussetzung: schema.sql, monthly.sql, invite.sql und kollegen.sql sind schon gelaufen.
-- Kann mehrfach ausgeführt werden.
-- 1) report_boss: Jeder trägt selbst ein, wer seine Berichte bekommt. Sieht nur er selbst (auch der Admin nicht).
-- 2) report_sends: Protokoll, was wann an wen ging (für "schon gesendet am …" und gegen Missbrauch).
--    Schreiben darf nur die Server-Funktion "report".

create table if not exists public.report_boss (
  user_id uuid primary key references auth.users (id) on delete cascade,
  boss_email text not null check (length(boss_email) <= 254 and boss_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  boss_name text check (boss_name is null or length(boss_name) <= 80),
  updated_at timestamptz not null default now()
);
alter table public.report_boss enable row level security;
drop policy if exists rb_sel on public.report_boss;
drop policy if exists rb_ins on public.report_boss;
drop policy if exists rb_upd on public.report_boss;
drop policy if exists rb_del on public.report_boss;
create policy rb_sel on public.report_boss for select to authenticated using (public.is_me(user_id));
create policy rb_ins on public.report_boss for insert to authenticated with check (public.is_me(user_id));
create policy rb_upd on public.report_boss for update to authenticated using (public.is_me(user_id)) with check (public.is_me(user_id));
create policy rb_del on public.report_boss for delete to authenticated using (public.is_me(user_id));
revoke all on public.report_boss from anon;
grant select, insert, update, delete on public.report_boss to authenticated;

create table if not exists public.report_sends (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('week', 'month')),
  period text not null check (length(period) between 1 and 80),
  to_email text not null,
  sent_at timestamptz not null default now()
);
create index if not exists report_sends_user on public.report_sends (user_id, sent_at desc);
alter table public.report_sends enable row level security;
drop policy if exists rs_sel on public.report_sends;
create policy rs_sel on public.report_sends for select to authenticated using (public.is_me(user_id));
revoke all on public.report_sends from anon, authenticated;
grant select on public.report_sends to authenticated;
