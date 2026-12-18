-- Nivi Smart Chat - esquema PostgreSQL (idempotente)

CREATE TABLE IF NOT EXISTS conversations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alias            text NOT NULL,                 -- seudónimo del contacto (no datos reales)
  notes            text NOT NULL DEFAULT '',
  topic            text,
  summary          text NOT NULL DEFAULT '',      -- memoria resumida de mensajes antiguos
  facts            jsonb NOT NULL DEFAULT '[]',   -- hechos relevantes de ESTA conversación
  summarized_upto  integer NOT NULL DEFAULT 0,    -- nº de mensajes (más antiguos) ya resumidos
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS messages (
  id               bigserial PRIMARY KEY,
  conversation_id  uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role             text NOT NULL CHECK (role IN ('contact', 'nivi')),
  content          text NOT NULL,
  source           text NOT NULL DEFAULT 'manual', -- manual | main | alt | custom
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages (conversation_id, id);

CREATE TABLE IF NOT EXISTS generations (
  id               bigserial PRIMARY KEY,
  conversation_id  uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  message_id       bigint REFERENCES messages(id) ON DELETE SET NULL,
  analysis         jsonb NOT NULL DEFAULT '{}',
  main_reply       text NOT NULL,
  alternatives     jsonb NOT NULL DEFAULT '[]',
  follow_up        text NOT NULL DEFAULT '',
  tone             text NOT NULL DEFAULT '',
  tone_reason      text NOT NULL DEFAULT '',
  model            text NOT NULL,
  input_tokens     integer NOT NULL DEFAULT 0,
  output_tokens    integer NOT NULL DEFAULT 0,
  latency_ms       integer NOT NULL DEFAULT 0,
  retries          integer NOT NULL DEFAULT 0,    -- reintentos por repetición
  selected         text,                           -- main | alt1 | alt2 | custom
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_generations_conv ON generations (conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_generations_created ON generations (created_at);

-- Registro de llamadas auxiliares a Claude (resúmenes de memoria, pruebas)
CREATE TABLE IF NOT EXISTS usage_log (
  id             bigserial PRIMARY KEY,
  kind           text NOT NULL,                    -- generate | summarize | test
  model          text NOT NULL,
  input_tokens   integer NOT NULL DEFAULT 0,
  output_tokens  integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key    text PRIMARY KEY,
  value  jsonb NOT NULL
);
