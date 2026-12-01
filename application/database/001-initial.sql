CREATE TABLE IF NOT EXISTS connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  type text NOT NULL,
  reachable boolean NOT NULL,
  locked boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  "sourceId" uuid NOT NULL REFERENCES connections(id),
  "destinationId" uuid NOT NULL REFERENCES connections(id),
  mapping jsonb NOT NULL,
  locked boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT false,
  CHECK ("sourceId" <> "destinationId")
);
CREATE TABLE IF NOT EXISTS executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "integrationId" uuid NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
  "integrationName" text NOT NULL,
  status text NOT NULL,
  "startedAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  "endedAt" timestamptz,
  "durationMs" integer,
  request jsonb NOT NULL,
  response jsonb,
  mapping jsonb NOT NULL,
  failure text NOT NULL,
  attempts integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS messages (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  failure text NOT NULL,
  status text NOT NULL DEFAULT 'Pending',
  attempts integer NOT NULL DEFAULT 0,
  history jsonb NOT NULL DEFAULT '["Pending"]'
);
