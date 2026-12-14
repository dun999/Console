ALTER TABLE members ADD COLUMN IF NOT EXISTS ask_single_usd numeric CHECK (ask_single_usd >= 0);
ALTER TABLE members ADD COLUMN IF NOT EXISTS ask_daily_usd numeric CHECK (ask_daily_usd >= 0);
ALTER TABLE plans ADD COLUMN IF NOT EXISTS reserved_at timestamptz;
CREATE INDEX IF NOT EXISTS plans_owner_reserved ON plans(owner, reserved_at);
