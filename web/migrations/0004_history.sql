-- Which venue-days were actually read on the day itself. A session's row keeps
-- its last known numbers when a feed breaks, so averages only count sessions
-- on days listed here. One write per venue per day.
CREATE TABLE venue_days (
  venue_id TEXT NOT NULL,
  date TEXT NOT NULL,        -- London date
  PRIMARY KEY (venue_id, date)
) WITHOUT ROWID;

-- Results that are too expensive to work out on every request (see src/history.js).
CREATE TABLE cache (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  at TEXT NOT NULL           -- ISO UTC
) WITHOUT ROWID;
