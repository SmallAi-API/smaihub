-- Dedicated event database only. Random ticket order gives sampling without replacement.
CREATE TABLE IF NOT EXISTS santa_2026 (
  ticket uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('quota','plus','discount')),
  code text NOT NULL UNIQUE,
  owner_id text UNIQUE,
  turns jsonb NOT NULL DEFAULT '[]',
  item text,
  complete boolean NOT NULL DEFAULT false,
  opened boolean NOT NULL DEFAULT false,
  attempts integer NOT NULL DEFAULT 0,
  spent integer NOT NULL DEFAULT 0,
  lease_until timestamptz,
  CHECK (NOT opened OR complete),
  CONSTRAINT santa_2026_turns_check CHECK (jsonb_array_length(turns) <= 10)
);
-- Upgrade existing preview tables in place. The original inline CHECK was named by PostgreSQL.
DO $upgrade$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'santa_2026'::regclass AND conname = 'santa_2026_turns_check'
      AND pg_get_constraintdef(oid) = 'CHECK ((jsonb_array_length(turns) <= 6))'
  ) THEN
    ALTER TABLE santa_2026
      DROP CONSTRAINT santa_2026_turns_check,
      ADD CONSTRAINT santa_2026_turns_check CHECK (jsonb_array_length(turns) <= 10);
  END IF;
END
$upgrade$;
CREATE INDEX IF NOT EXISTS santa_2026_available ON santa_2026(ticket) WHERE owner_id IS NULL;
