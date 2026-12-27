-- The page that opens this exact session on the sauna's booking site.
ALTER TABLE sessions ADD COLUMN book_url TEXT;

-- Hotdrop left its old booking system, so the times stored for the days ahead
-- are wrong. The next scrape fills in the right ones; days it has closed get no
-- rows, so nothing else would remove the old ones.
DELETE FROM sessions WHERE venue_id = 'hotdrop-battersea' AND date >= '2026-12-27';

-- The saved day lists don't have the new column.
DELETE FROM cache WHERE key LIKE 'day:%';
