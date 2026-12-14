ALTER TABLE members ADD COLUMN IF NOT EXISTS market_mode text
  CHECK (market_mode IN ('safe', 'balanced', 'degen'));
