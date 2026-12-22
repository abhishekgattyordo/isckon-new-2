-- Add manager_id to event_stalls and event_allocations without touching existing rows
ALTER TABLE event_stalls ADD COLUMN IF NOT EXISTS manager_id VARCHAR(64);
ALTER TABLE event_allocations ADD COLUMN IF NOT EXISTS manager_id VARCHAR(64);

-- Backfill manager_id on event_stalls from users table using case-insensitive email match
UPDATE event_stalls es
SET manager_id = u.id
FROM users u
WHERE es.manager_id IS NULL
  AND es.manager_email IS NOT NULL
  AND TRIM(es.manager_email) <> ''
  AND LOWER(TRIM(es.manager_email)) = LOWER(TRIM(u.email));

-- Backfill manager_id on event_allocations from linked stall or users table
UPDATE event_allocations ea
SET manager_id = COALESCE(
  (SELECT es.manager_id FROM event_stalls es WHERE es.id = ea.stall_id LIMIT 1),
  (SELECT u.id FROM users u WHERE ea.manager_email IS NOT NULL AND TRIM(ea.manager_email) <> '' AND LOWER(TRIM(ea.manager_email)) = LOWER(TRIM(u.email)) LIMIT 1)
)
WHERE ea.manager_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_event_stalls_manager_id ON event_stalls (manager_id);
CREATE INDEX IF NOT EXISTS idx_event_stalls_manager_email ON event_stalls (LOWER(manager_email));
CREATE INDEX IF NOT EXISTS idx_event_allocations_manager_id ON event_allocations (manager_id);
CREATE INDEX IF NOT EXISTS idx_event_allocations_stall_id ON event_allocations (stall_id);
CREATE INDEX IF NOT EXISTS idx_event_allocations_event_id ON event_allocations (event_id);
