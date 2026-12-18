-- Run this in the Supabase SQL editor before deploying chat / log-voice.
--
-- Duas functions escrevem nesta tabela com formatos diferentes:
--   chat.ts       → { user_message, ai_response, actions }
--   log-voice.ts  → { voice, ai_response }
-- Nenhuma das duas preenche as colunas da outra, por isso só ai_response é NOT NULL.

create table if not exists chat_logs (
  id           uuid        primary key default gen_random_uuid(),
  created_at   timestamptz not null    default now(),
  user_message text,
  voice        text,
  ai_response  text        not null,
  actions      jsonb
);

create index if not exists chat_logs_created_at_idx on chat_logs (created_at desc);

-- Acesso é exclusivamente server-side via service_role, que bypassa RLS.
-- Sem RLS a tabela ficaria legível por qualquer um com a anon key.
alter table chat_logs enable row level security;
