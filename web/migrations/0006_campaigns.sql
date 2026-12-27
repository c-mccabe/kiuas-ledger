-- The rest of the standard campaign tags on the landing URL, next to utm_source.
ALTER TABLE events ADD COLUMN utm_medium TEXT;
ALTER TABLE events ADD COLUMN utm_campaign TEXT;
ALTER TABLE events ADD COLUMN utm_content TEXT;
