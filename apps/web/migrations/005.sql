-- A received gift stays wrapped until its recipient reveals it from Notifications.
ALTER TABLE activity ADD COLUMN IF NOT EXISTS gift jsonb;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS opened timestamptz;
-- Earlier gift receipts only kept "Gift from @sender · amount · note". Unwrap them into
-- the same shape so they can still be revealed.
UPDATE activity
SET gift = jsonb_build_object(
  'from', split_part(substr(description, 12), ' · ', 1),
  'summary', split_part(description, ' · ', 2),
  'note', nullif(split_part(description, ' · ', 3), '')
)
WHERE kind = 'receive' AND gift IS NULL AND description LIKE 'Gift from @%';
