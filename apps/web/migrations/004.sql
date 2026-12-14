-- Preserve the quoted fiat value alongside each confirmed payment.
ALTER TABLE activity ADD COLUMN IF NOT EXISTS cashflow jsonb;
CREATE INDEX IF NOT EXISTS activity_owner_created ON activity(owner, created);
