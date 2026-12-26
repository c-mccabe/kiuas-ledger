// How booked each sauna usually is, from past sessions: overall, by weekday
// and hour, and week by week. The result is kept in the `cache` table and redone
// at most every few hours. Finished weeks don't change, so their sums are kept
// there as well (`history-past`): every past session is read once a week, and
// only the last week or so on the other redos. After changing past sessions or
// venue_days by hand: DELETE FROM cache WHERE key LIKE 'history%'.

const START = '2026-10-19'; // first full day of data
const WEEKS = 26;
const MAX_AGE_H = 6;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Past sessions worth averaging: public, more than one place, and on a day the
// venue was read (otherwise stale numbers look like an empty sauna). ?1 = now.
export const COUNTED = `
  s.start_utc < ?1 AND s.capacity > 1
  AND coalesce(s.name, '') NOT LIKE '%members%' AND coalesce(s.name, '') NOT LIKE '%private%'
  AND coalesce(s.name, '') NOT LIKE '%booking system changed%'
  AND EXISTS (SELECT 1 FROM venue_days d WHERE d.venue_id = s.venue_id AND d.date = s.date)`;

const FILL = 'sum(min(s.booked, s.capacity) * 1.0 / s.capacity)';
const round = (x, p) => Math.round(x * p) / p;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const monday = (iso) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));

// Sums over the sessions from one date up to (not including) another.
async function sums(env, now, from, to) {
  const args = [now.toISOString(), from, to];
  const [cells, byWeek] = (await env.DB.batch([
    env.DB.prepare(`
      SELECT s.venue_id, s.weekday, CAST(substr(s.start_local, 1, 2) AS INTEGER) AS hour,
             ${FILL} AS fill, sum(s.booked) AS people, count(*) AS n
      FROM sessions s WHERE s.date >= ?2 AND s.date < ?3 AND ${COUNTED}
      GROUP BY s.venue_id, s.weekday, hour`).bind(...args),
    env.DB.prepare(`
      SELECT s.venue_id, date(s.date, 'weekday 0', '-6 days') AS week,
             ${FILL} AS fill, sum(s.booked) AS people, count(*) AS n, min(s.date) AS first, max(s.date) AS last
      FROM sessions s WHERE s.date >= ?2 AND s.date < ?3 AND ${COUNTED}
      GROUP BY s.venue_id, week ORDER BY week`).bind(...args),
  ])).map((r) => r.results);
  return { from, to, cells, byWeek };
}

async function pastSums(env, now, from, to) {
  const hit = await env.DB.prepare(`SELECT value FROM cache WHERE key = 'history-past'`).first();
  const kept = hit && JSON.parse(hit.value);
  if (kept?.from === from && kept.to === to) return kept;
  const past = await sums(env, now, from, to);
  await env.DB.prepare(`
    INSERT INTO cache (key, value, at) VALUES ('history-past', ?1, ?2)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at`).bind(JSON.stringify(past), now.toISOString()).run();
  return past;
}

async function compute(env, now) {
  const today = now.toISOString().slice(0, 10);
  const from = [START, addDays(monday(today), -7 * (WEEKS - 1))].sort()[1];
  // This week's Monday, or last week's on a Monday, so a late ingest on Sunday
  // night can't be missed.
  const split = [from, monday(addDays(today, -1))].sort()[1];
  const past = await pastSums(env, now, from, split);
  const recent = await sums(env, now, split, addDays(today, 1));
  const byWeek = [...past.byWeek, ...recent.byWeek];
  const merged = new Map();
  for (const c of [...past.cells, ...recent.cells]) {
    const k = `${c.venue_id}|${c.weekday}|${c.hour}`, m = merged.get(k);
    if (m) { m.fill += c.fill; m.people += c.people; m.n += c.n; } else merged.set(k, c);
  }
  const cells = merged.values();

  const weeks = [];
  for (let w = monday(from); w <= today; w = addDays(w, 7)) weeks.push(w);
  const recentFrom = addDays(monday(today), -21);
  const venues = {};
  for (const r of byWeek) {
    const v = (venues[r.venue_id] ??= { sessions: 0, fill: 0, people: 0, from: r.first, to: r.last, recent: [0, 0], weeks: weeks.map(() => null), cells: [] });
    v.sessions += r.n; v.fill += r.fill; v.people += r.people; v.to = r.last;
    if (r.week >= recentFrom) { v.recent[0] += r.fill; v.recent[1] += r.n; }
    v.weeks[weeks.indexOf(r.week)] = [round(r.fill / r.n, 1e3), round(r.people / r.n, 10), r.n];
  }
  for (const c of cells) {
    venues[c.venue_id].cells.push([WEEKDAYS.indexOf(c.weekday), c.hour, round(c.fill / c.n, 1e3), round(c.people / c.n, 10), c.n]);
  }
  for (const v of Object.values(venues)) {
    // Feed lists sessions but hasn't shown a booking in weeks.
    v.silent = v.recent[1] > 30 && v.recent[0] / v.recent[1] < 0.01;
    delete v.recent;
    v.fill = round(v.fill / v.sessions, 1e3);
    v.people = round(v.people / v.sessions, 10);
    v.cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  return { from, to: today, weeks, venues };
}

export async function historyJson(env) {
  const now = new Date();
  const hit = await env.DB.prepare(`SELECT value, at FROM cache WHERE key = 'history'`).first();
  if (hit && now - Date.parse(hit.at) < MAX_AGE_H * 3600e3) return hit.value;
  try {
    const value = JSON.stringify(await compute(env, now));
    await env.DB.prepare(`
      INSERT INTO cache (key, value, at) VALUES ('history', ?1, ?2)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, at = excluded.at`).bind(value, now.toISOString()).run();
    return value;
  } catch (err) {
    if (!hit) throw err;
    console.error(err);
    return hit.value;
  }
}
