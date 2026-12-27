// API for the sauna map. Static files in ../public are served by Pages;
// only /api/* reaches this code, via functions/api/[[path]].js.
//
//   POST /api/ingest                      one scraper run (bearer INGEST_TOKEN)
//   GET  /api/venues                      venues + next-7-days stats
//   GET  /api/day?date=YYYY-MM-DD         every session on a London date
//   GET  /api/history                     how booked each sauna usually is
//   GET  /api/venues/:id/pattern          avg fill by weekday x hour, past sessions
//   GET  /api/curve?venue=..&session=..   booking curve of one session
//   POST /api/e                           one analytics event from the page or the iPhone app
//   GET  /api/stats?days=30               usage summary (bearer STATS_TOKEN)

import { regionOf } from './regions.js';
import { withNames } from './names.js';
import { COUNTED, historyJson } from './history.js';
import { datesFrom, outdateDays, sessionsOn } from './days.js';

const TZ = 'Europe/London';
const londonDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);

// D1 counts every statement against a per-invocation limit, so rows go in as
// one JSON parameter per chunk and SQLite's json_each unpacks them.
const CHUNK = 400;

// What a session row holds besides its key and first/last_seen.
const FIELDS = ['start_utc', 'date', 'weekday', 'start_local', 'duration_min', 'name', 'capacity', 'booked', 'waitlist', 'price', 'book_url'];

const json = (data, status = 200, maxAge = 0) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store',
  },
});

async function ingest(request, env) {
  const auth = request.headers.get('Authorization') ?? '';
  if (!env.INGEST_TOKEN || auth !== `Bearer ${env.INGEST_TOKEN}`) return json({ error: 'unauthorized' }, 401);

  const run = await request.json();
  if (!run?.scraped_at || !Array.isArray(run.venues) || !Array.isArray(run.rows)) {
    return json({ error: 'expected {scraped_at, venues, rows}' }, 400);
  }
  const at = run.scraped_at;
  // Compare the run with what's stored here rather than in SQL: one read of the
  // days it covers, where the statements below would each look up every session
  // again (D1's free tier allows 5M row reads a day). They still check for
  // themselves, so a row sent needlessly changes nothing.
  const cutoff = new Date(new Date(at).getTime() + 15 * 60000).toISOString();
  const dates = [...new Set([...(run.dates ?? []), ...run.rows.map((r) => r.date)])].sort();
  const { results: stored } = await env.DB.prepare(`
    SELECT venue_id, session_id, ${FIELDS.join(', ')} FROM sessions WHERE date >= ?1 AND date <= ?2
  `).bind([cutoff.slice(0, 10), dates[0] ?? ''].sort()[1], dates.at(-1) ?? '').all();
  const keyOf = (r) => `${r.venue_id}|${r.session_id}`;
  const current = new Map(stored.map((s) => [keyOf(s), s]));
  const changed = run.rows.filter((r) => {
    const s = current.get(keyOf(r));
    return r.minutes_to_start >= -15 && !(s && FIELDS.every((f) => (r[f] ?? null) === s[f]));
  });
  const stmts = [
    env.DB.prepare(`
      INSERT INTO venues (id, venue, site, platform, address, lat, lng, url, last_scraped_at, last_ok, last_error)
      SELECT v->>'id', v->>'venue', v->>'site', v->>'platform', v->>'address', v->>'lat', v->>'lng', v->>'url',
             ?1, v->>'ok', v->>'error'
      FROM (SELECT value AS v FROM json_each(?2)) WHERE true
      ON CONFLICT (id) DO UPDATE SET
        venue = excluded.venue, site = excluded.site, platform = excluded.platform, address = excluded.address,
        lat = excluded.lat, lng = excluded.lng, url = excluded.url,
        last_scraped_at = excluded.last_scraped_at, last_ok = excluded.last_ok, last_error = excluded.last_error
    `).bind(at, JSON.stringify(run.venues)),
  ];
  for (let i = 0; i < changed.length; i += CHUNK) {
    const chunk = JSON.stringify(changed.slice(i, i + CHUNK));
    // Runs every 15 minutes and most sessions don't change between runs, so
    // only write what changed (D1's free tier allows 100k row writes a day).
    // A snapshot is kept when the numbers differ from the session's current
    // row; this must run before the sessions upsert below.
    stmts.push(env.DB.prepare(`
      INSERT INTO snapshots (venue_id, session_id, scraped_at, capacity, booked, waitlist, minutes_to_start)
      SELECT r->>'venue_id', r->>'session_id', ?1, r->>'capacity', r->>'booked', r->>'waitlist', r->>'minutes_to_start'
      FROM (SELECT value AS r FROM json_each(?2))
      WHERE (r->>'minutes_to_start') >= -15 AND NOT EXISTS (
        SELECT 1 FROM sessions s
        WHERE s.venue_id = r->>'venue_id' AND s.session_id = r->>'session_id'
          AND s.capacity = r->>'capacity' AND s.booked = r->>'booked' AND s.waitlist IS (r->>'waitlist'))
      ON CONFLICT DO NOTHING
    `).bind(at, chunk));
    // Stop updating a session once it has started, so it keeps its final numbers.
    stmts.push(env.DB.prepare(`
      INSERT INTO sessions (venue_id, session_id, start_utc, date, weekday, start_local, duration_min, name,
                            capacity, booked, waitlist, price, book_url, first_seen, last_seen)
      SELECT r->>'venue_id', r->>'session_id', r->>'start_utc', r->>'date', r->>'weekday', r->>'start_local',
             r->>'duration_min', r->>'name', r->>'capacity', r->>'booked', r->>'waitlist', r->>'price', r->>'book_url', ?1, ?1
      FROM (SELECT value AS r FROM json_each(?2)) WHERE (r->>'minutes_to_start') >= -15
      ON CONFLICT (venue_id, session_id) DO UPDATE SET
        start_utc = excluded.start_utc, date = excluded.date, weekday = excluded.weekday,
        start_local = excluded.start_local, duration_min = excluded.duration_min, name = excluded.name,
        capacity = excluded.capacity, booked = excluded.booked, waitlist = excluded.waitlist,
        price = excluded.price, book_url = excluded.book_url, last_seen = excluded.last_seen
      WHERE sessions.capacity IS NOT excluded.capacity OR sessions.booked IS NOT excluded.booked
         OR sessions.waitlist IS NOT excluded.waitlist OR sessions.start_utc IS NOT excluded.start_utc
         OR sessions.name IS NOT excluded.name OR sessions.duration_min IS NOT excluded.duration_min
         OR sessions.price IS NOT excluded.price OR sessions.book_url IS NOT excluded.book_url
    `).bind(at, chunk));
  }
  // Drop upcoming sessions that this run no longer lists (cancelled, or wrongly
  // recorded before), but only on venue-days the run actually returned rows for,
  // so one failed page load doesn't wipe a day. For the venues in `complete` a
  // later day without rows really is empty, e.g. closed since it was first listed.
  // (last_seen only moves when a row changes, so match on session ids.)
  const venueDays = [...new Set(run.rows.map((r) => `${r.venue_id}|${r.date}`))];
  const today = londonDate(new Date(at));
  const listed = new Set(venueDays), complete = new Set(run.complete), seen = new Set(run.rows.map(keyOf));
  const gone = stored.filter((s) => s.start_utc > cutoff && !seen.has(keyOf(s))
    && (listed.has(`${s.venue_id}|${s.date}`) || (s.date > today && complete.has(s.venue_id))));
  if (gone.length) {
    stmts.push(env.DB.prepare(`
      DELETE FROM sessions WHERE (venue_id, session_id) IN (SELECT value->>0, value->>1 FROM json_each(?1))
    `).bind(JSON.stringify(gone.map((s) => [s.venue_id, s.session_id]))));
  }
  // A session moved to another day outdates both days.
  const outdated = new Set([...changed, ...gone, ...changed.map((r) => current.get(keyOf(r))).filter(Boolean)].map((s) => s.date));
  if (outdated.size) stmts.push(outdateDays(env, at, [...outdated]));
  // Note which venues were read today, so averages can skip days a feed failed.
  const readToday = venueDays.filter((k) => k.endsWith(`|${today}`)).map((k) => k.split('|')[0]);
  stmts.push(env.DB.prepare(`
    INSERT INTO venue_days (venue_id, date) SELECT value, ?1 FROM json_each(?2) WHERE true ON CONFLICT DO NOTHING
  `).bind(today, JSON.stringify(readToday)));
  const results = await env.DB.batch(stmts);
  const written = results.reduce((n, r) => n + (r.meta?.rows_written ?? 0), 0);
  return json({ ok: true, venues: run.venues.length, rows: run.rows.length, rows_written: written });
}

// `?lite` leaves out the next-7-days stats, for pages that load the days anyway.
async function venues(url, env) {
  const now = new Date();
  const { results: vs } = await env.DB.prepare(`SELECT * FROM venues ORDER BY venue, site`).all();
  const lite = url.searchParams.has('lite');
  const byId = {};
  if (!lite) {
    for (const { sessions } of await sessionsOn(env, datesFrom(londonDate(now), 7))) {
      for (const s of sessions) {
        if (s.start_utc < now.toISOString()) continue;
        const v = (byId[s.venue_id] ??= { venue_id: s.venue_id, sessions: 0, capacity: 0, booked: 0, full_sessions: 0, next_open_utc: null });
        v.sessions += 1;
        v.capacity += s.capacity;
        v.booked += Math.min(s.booked, s.capacity);
        if (s.booked >= s.capacity) v.full_sessions += 1;
        else v.next_open_utc ??= s.start_utc; // sessions come in time order
      }
    }
  }
  return json({
    now: now.toISOString(),
    venues: withNames(vs).map((v) => ({ ...v, region: regionOf(v.address), last_ok: !!v.last_ok, ...(lite ? {} : { upcoming: byId[v.id] ?? null }) })),
  }, 200, 60);
}

async function day(url, env) {
  const date = url.searchParams.get('date') ?? londonDate(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'date must be YYYY-MM-DD' }, 400);
  const [found] = await sessionsOn(env, [date]);
  return json(found, 200, 60);
}

async function pattern(id, env) {
  // Hour buckets from the London start time; fill capped at 100% per session.
  const { results } = await env.DB.prepare(`
    SELECT weekday, CAST(substr(start_local, 1, 2) AS INTEGER) AS hour,
           avg(min(booked, capacity) * 1.0 / capacity) AS fill,
           avg(booked) AS people,
           count(*) AS sessions
    FROM sessions s
    WHERE s.venue_id = ?2 AND ${COUNTED}
    GROUP BY weekday, hour
  `).bind(new Date().toISOString(), id).all();
  return json({ venue_id: id, cells: results }, 200, 300);
}

async function curve(url, env) {
  const venue = url.searchParams.get('venue'), session = url.searchParams.get('session');
  if (!venue || !session) return json({ error: 'venue and session required' }, 400);
  const { results } = await env.DB.prepare(`
    SELECT scraped_at, capacity, booked, waitlist, minutes_to_start
    FROM snapshots WHERE venue_id = ?1 AND session_id = ?2 ORDER BY scraped_at
  `).bind(venue, session).all();
  return json({ venue_id: venue, session_id: session, points: results }, 200, 300);
}

// --- analytics ---------------------------------------------------------------

const EVENT_TYPES = new Set(['pageview', 'book_click', 'venue_open', 'filter']);
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|node-fetch/i;
const clip = (v, n = 120) => (v == null ? null : String(v).slice(0, n));
// Campaign tags are typed by hand, so "Instagram" and "instagram " count as one.
const tag = (v) => clip(v == null ? null : String(v).trim().toLowerCase(), 60) || null;

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// The iPhone app's events: {a: 'ios', t, v, d}. They carry nothing that could
// tie two of them to one person, so no visitor code or country is kept. The app
// says itself whether an opening is its first that day ('first') or ever ('new').
const APP_EVENTS = { app_open: ['new', 'first', 'again'], venue_open: ['map', 'history'], book_click: ['session', 'venue'] };

async function trackApp(e, env) {
  if (e.a !== 'ios' || !Object.hasOwn(APP_EVENTS, e.t) || !APP_EVENTS[e.t].includes(e.d)) return json({ error: 'unknown event' }, 400);
  const venue = e.t === 'app_open' ? null : e.v;
  if (venue !== null && !(typeof venue === 'string' && /^[\w-]{1,60}$/.test(venue))) return json({ error: 'unknown sauna' }, 400);
  const now = new Date();
  await env.DB.prepare(`
    INSERT INTO events (ts, day, visitor, type, venue_id, detail, device) VALUES (?1, ?2, '', ?3, ?4, ?5, 'app')
  `).bind(now.toISOString(), londonDate(now), e.t, venue, e.d).run();
  return new Response(null, { status: 204 });
}

async function track(request, env) {
  const ua = request.headers.get('User-Agent') ?? '';
  if (!ua || BOT.test(ua)) return new Response(null, { status: 204 });
  let e;
  try { e = JSON.parse(await request.text()); } catch { return json({ error: 'bad json' }, 400); }
  if (e?.a) return await trackApp(e, env);
  if (!EVENT_TYPES.has(e?.t)) return json({ error: 'unknown event' }, 400);

  const now = new Date();
  const day = londonDate(now);
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  // Rotates daily: the same person gets a new id tomorrow, and the id can't be reversed.
  const visitor = (await sha256hex(`${day}|${ip}|${ua}|${env.STATS_SALT ?? env.INGEST_TOKEN ?? ''}`)).slice(0, 16);
  let referrer = null;
  try { if (e.r) referrer = new URL(e.r).hostname.replace(/^www\./, ''); } catch {}
  if (referrer && referrer === new URL(request.url).hostname) referrer = null;

  await env.DB.prepare(`
    INSERT INTO events (ts, day, visitor, type, venue_id, detail, path, referrer, utm_source, utm_medium, utm_campaign, utm_content, country, device)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
  `).bind(
    now.toISOString(), day, visitor, e.t, clip(e.v, 60), clip(e.d), clip(e.p, 200), referrer, tag(e.u), tag(e.um), tag(e.uc), tag(e.ux),
    request.cf?.country ?? null, /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop',
  ).run();
  return new Response(null, { status: 204 });
}

// Website and iPhone app events share a table; `device` tells them apart.
const WEB = `day >= ?1 AND device IS NOT 'app'`, APP = `day >= ?1 AND device = 'app'`;

async function stats(url, request, env) {
  const auth = request.headers.get('Authorization') ?? '';
  if (!env.STATS_TOKEN || auth !== `Bearer ${env.STATS_TOKEN}`) return json({ error: 'unauthorized' }, 401);
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
  const since = londonDate(new Date(Date.now() - (days - 1) * 86400e3));
  const q = (sql) => env.DB.prepare(sql).bind(since).all().then((r) => r.results);
  const [totals, daily, venues, referrers, campaigns, pages, countries, devices, filters, appDaily, appVenues] = await Promise.all([
    q(`SELECT count(DISTINCT visitor || day) AS visitors,
              sum(type = 'pageview') AS pageviews,
              sum(type = 'book_click') AS book_clicks,
              count(DISTINCT CASE WHEN type = 'book_click' THEN visitor || day END) AS clicking_visitors,
              sum(type = 'venue_open') AS venue_opens
       FROM events WHERE ${WEB}`),
    q(`SELECT day, count(DISTINCT visitor) AS visitors, sum(type = 'pageview') AS pageviews,
              sum(type = 'book_click') AS book_clicks
       FROM events WHERE ${WEB} GROUP BY day ORDER BY day`),
    q(`SELECT venue_id, sum(type = 'book_click') AS book_clicks,
              sum(type = 'book_click' AND detail = 'session') AS session_clicks,
              sum(type = 'venue_open') AS opens
       FROM events WHERE ${WEB} AND venue_id IS NOT NULL GROUP BY venue_id ORDER BY book_clicks DESC, opens DESC`),
    q(`SELECT coalesce(referrer, '(direct)') AS name, count(DISTINCT visitor || day) AS visitors
       FROM events WHERE ${WEB} AND type = 'pageview' GROUP BY name ORDER BY visitors DESC LIMIT 20`),
    // Tags are only on the landing URL, so each visitor's day goes to the first
    // tagged link they followed, along with any booking clicks after it.
    q(`WITH landed AS (
         SELECT day, visitor, min(id) AS id, path, utm_source, utm_medium, utm_campaign, utm_content
         FROM events WHERE ${WEB} AND type = 'pageview' AND utm_source IS NOT NULL GROUP BY day, visitor),
       clicks AS MATERIALIZED (SELECT id, day, visitor FROM events WHERE ${WEB} AND type = 'book_click')
       SELECT utm_source AS source, utm_medium AS medium, utm_campaign AS campaign, utm_content AS content, path AS landing,
              count(DISTINCT l.visitor || l.day) AS visitors, count(c.id) AS book_clicks,
              count(DISTINCT CASE WHEN c.id IS NOT NULL THEN l.visitor || l.day END) AS clicking_visitors
       FROM landed l LEFT JOIN clicks c ON c.visitor = l.visitor AND c.day = l.day AND c.id > l.id
       GROUP BY source, medium, campaign, content, landing ORDER BY visitors DESC, book_clicks DESC LIMIT 50`),
    q(`SELECT path AS name, count(DISTINCT CASE WHEN type = 'pageview' THEN visitor || day END) AS visitors,
              sum(type = 'pageview') AS pageviews, sum(type = 'book_click') AS book_clicks
       FROM events WHERE ${WEB} AND path IS NOT NULL GROUP BY name ORDER BY visitors DESC, book_clicks DESC LIMIT 50`),
    q(`SELECT coalesce(country, '??') AS name, count(DISTINCT visitor || day) AS visitors
       FROM events WHERE ${WEB} GROUP BY name ORDER BY visitors DESC LIMIT 15`),
    q(`SELECT device AS name, count(DISTINCT visitor || day) AS visitors
       FROM events WHERE ${WEB} GROUP BY name ORDER BY visitors DESC`),
    q(`SELECT detail AS name, count(*) AS uses
       FROM events WHERE ${WEB} AND type = 'filter' GROUP BY name ORDER BY uses DESC LIMIT 20`),
    q(`SELECT day, sum(type = 'app_open') AS opens,
              sum(type = 'app_open' AND detail IN ('first', 'new')) AS people,
              sum(type = 'app_open' AND detail = 'new') AS new_people,
              sum(type = 'venue_open') AS venue_opens, sum(type = 'book_click') AS book_clicks
       FROM events WHERE ${APP} GROUP BY day ORDER BY day`),
    q(`SELECT venue_id, sum(type = 'venue_open') AS opens,
              sum(type = 'book_click' AND detail = 'session') AS session_clicks,
              sum(type = 'book_click') AS book_clicks
       FROM events WHERE ${APP} AND venue_id IS NOT NULL GROUP BY venue_id ORDER BY book_clicks DESC, opens DESC`),
  ]);
  return json({ since, days, totals: totals[0], daily, venues, referrers, campaigns, pages, countries, devices, filters, app: { daily: appDaily, venues: appVenues } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    try {
      if (pathname === '/api/ingest' && request.method === 'POST') return await ingest(request, env);
      if (pathname === '/api/e' && request.method === 'POST') return await track(request, env);
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405);
      if (pathname === '/api/venues') return await venues(url, env);
      if (pathname === '/api/history') return new Response(await historyJson(env), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=900' } });
      if (pathname === '/api/day') return await day(url, env);
      if (pathname === '/api/curve') return await curve(url, env);
      if (pathname === '/api/stats') return await stats(url, request, env);
      const m = pathname.match(/^\/api\/venues\/([\w-]+)\/pattern$/);
      if (m) return await pattern(m[1], env);
      return json({ error: 'not found' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: String(err?.message ?? err) }, 500);
    }
  },
};
