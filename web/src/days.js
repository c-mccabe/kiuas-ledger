// Sessions by London date, for /api/day and the pages. D1 bills every row a
// query looks at (5M a day on the free tier) and a page view needs seven days,
// so each day's list is kept as one row in the `cache` table. Every ingest that
// changes a session moves the `sessions` stamp on, which outdates all the lists
// at once; each is rebuilt when next asked for. Reads then depend on how often
// the data changes, not on how many people visit.

const VERSION = 'sessions';
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

// Put in the same batch as the session writes it announces.
export const outdateDays = (env, at) => env.DB.prepare(`
  INSERT INTO cache (key, value, at) VALUES ('${VERSION}', '', ?1)
  ON CONFLICT (key) DO UPDATE SET at = excluded.at`).bind(at);

const readDay = (env, date) => env.DB.prepare(`
  SELECT venue_id, session_id, start_utc, start_local, duration_min, name, capacity, booked, waitlist, price, book_url, last_seen
  FROM sessions WHERE date = ?1 AND capacity > 0
  ORDER BY start_utc, venue_id
`).bind(date);

// [{ date, sessions }] in the order asked for.
export async function sessionsOn(env, dates) {
  // Only the days people look at are worth keeping; the date comes from the URL.
  const today = new Date().toISOString().slice(0, 10);
  const keep = (d) => d >= addDays(today, -1) && d <= addDays(today, 8);
  const { results } = await env.DB.prepare(`
    SELECT key, value, at FROM cache WHERE key IN (SELECT value FROM json_each(?1))
  `).bind(JSON.stringify([VERSION, ...dates.filter(keep).map((d) => `day:${d}`)])).all();
  const hits = new Map(results.map((r) => [r.key, r]));
  // Read before the sessions are, so a list built while an ingest lands is
  // stored under the old stamp and never served.
  const version = hits.get(VERSION)?.at ?? '';
  const fresh = (d) => hits.has(`day:${d}`) && hits.get(`day:${d}`).at === version;

  const missing = [...new Set(dates.filter((d) => !fresh(d)))];
  const built = new Map();
  if (missing.length) {
    const read = await env.DB.batch(missing.map((d) => readDay(env, d)));
    missing.forEach((d, i) => built.set(d, read[i].results));
    const store = missing.filter(keep).map((d) => env.DB.prepare(`
      INSERT INTO cache (key, value, at) VALUES (?1, ?2, ?3)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at
    `).bind(`day:${d}`, JSON.stringify(built.get(d)), version));
    // Days gone by are never asked for again.
    store.push(env.DB.prepare(`DELETE FROM cache WHERE key >= 'day:' AND key < ?1`).bind(`day:${addDays(today, -1)}`));
    // A failed write (say, over the daily limit) shouldn't fail the request.
    await env.DB.batch(store).catch((err) => console.error(err));
  }
  return dates.map((date) => ({ date, sessions: built.get(date) ?? JSON.parse(hits.get(`day:${date}`).value) }));
}

// The `n` London dates from `today` on.
export const datesFrom = (today, n) => Array.from({ length: n }, (_, i) => addDays(today, i));
