-- ============================================================
-- ZEBRA · PROMPT STUDIO · Migration 034
-- LeadZ as a third CRM (Sprint 19)
-- Run once in the Supabase SQL Editor
-- ============================================================
--
-- LeadZ is Zebra's own CRM. Its agent lives inside LeadZ, with no n8n flow:
-- the Studio only sends the system prompt, through the LeadZ hub API, to the
-- LeadZ instance the client is bound to.
--
-- 1. clients.crm accepts 'leadz'.
-- 2. clients.leadz_instance_id: the instance slug (e.g. clinica-norte), null
--    until one is picked. clients.leadz_prompt_version: the last version
--    number LeadZ accepted. LeadZ wants an integer that only grows, and our
--    version_number ("v1.3") neither is one nor changes on promote, so the
--    Studio keeps its own counter per client.
-- 3. leadz_settings: the hub URL and its key, encrypted with the same
--    KEY_ENCRYPTION_SECRET as n8n_connections. Singleton like
--    google_chat_settings (026): one LeadZ for the whole workspace.
-- 4. leadz_sync_events: every attempt to send a prompt, good or bad.

alter table clients
  drop constraint if exists clients_crm_check;
alter table clients
  add constraint clients_crm_check check (crm in ('kommo', 'ghl', 'leadz'));

alter table clients
  add column if not exists leadz_instance_id text,
  add column if not exists leadz_prompt_version integer not null default 0;

create table if not exists leadz_settings (
  id boolean primary key default true check (id),
  base_url text not null default 'https://hooks.zebraos.mx/v1/prompt-studio',
  -- Null means the integration is not configured yet.
  api_key_encrypted text,
  updated_at timestamptz not null default now()
);

insert into leadz_settings (id) values (true) on conflict (id) do nothing;

drop trigger if exists trg_leadz_settings_updated_at on leadz_settings;
create trigger trg_leadz_settings_updated_at
  before update on leadz_settings
  for each row execute function set_updated_at();

alter table leadz_settings enable row level security;
drop policy if exists "authenticated_all" on leadz_settings;
create policy "authenticated_all" on leadz_settings
  for all to authenticated using (true) with check (true);

create table if not exists leadz_sync_events (
  id uuid primary key default uuid_generate_v4(),
  client_id uuid references clients(id) on delete set null,
  version_id uuid references versions(id) on delete set null,
  instance_id text,
  -- The number sent to LeadZ, not the Studio's "v1.3".
  leadz_version integer,
  status text not null check (status in ('success', 'error')),
  -- 'actualizado' | 'sin_cambios' on success.
  resultado text,
  -- LeadZ's error.codigo / error.mensaje, or ours for network failures.
  codigo text,
  mensaje text,
  -- aviso.codigo, e.g. 'editado_en_crm'.
  aviso text,
  created_at timestamptz not null default now()
);

create index if not exists idx_leadz_sync_events_client
  on leadz_sync_events (client_id, created_at desc);

alter table leadz_sync_events enable row level security;
drop policy if exists "authenticated_all" on leadz_sync_events;
create policy "authenticated_all" on leadz_sync_events
  for all to authenticated using (true) with check (true);

-- ============================================================
-- DONE. Verifica con:
--   select crm, count(*) from clients group by crm;
--   select id, base_url, api_key_encrypted is not null as con_llave from leadz_settings;
--   select count(*) from leadz_sync_events;
-- ============================================================
