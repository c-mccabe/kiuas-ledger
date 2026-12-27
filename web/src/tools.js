// What an AI assistant can ask for over MCP (see mcp.js). All of it only reads,
// and booking stays on the sauna's own site. Answers are JSON for a model to
// read, so they are kept short and say in words what the numbers can't.

import { REGIONS } from './regions.js';
import { fullName } from './names.js';
import { historyJson } from './history.js';
import { datesFrom, sessionsOn } from './days.js';
import { MEMBERS, bookingUrl, km, loadVenues, londonDate } from './seo.js';

const DAYS_KNOWN = 28;  // as far ahead as the scraper looks
const DAYS_ASKED = 7;   // most days in one question
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SILENT = "This sauna's calendar has shown no bookings for weeks, so its places left may be wrong.";
const STALE = 'The latest check of this sauna failed, so these numbers may be out of date.';
const AREAS = Object.keys(REGIONS);

// A mistake in the question. The text goes back to the model so it can try again.
class Problem extends Error {}

// ---- data -------------------------------------------------------------------

// Assistants ask several questions in a row, so what was read is kept for a
// minute on the server that answers. D1 bills every row read.
const KEEP_MS = 60e3;
const kept = new Map();
async function keep(key, load) {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.value;
  const value = await load();
  kept.set(key, { at: Date.now(), value });
  return value;
}

const readVenues = (env) => keep('venues', () => loadVenues(env));
// Without it the answer only lacks a warning or an average.
const readHistory = (env) => keep('history', async () => JSON.parse(await historyJson(env)));
async function readDays(env, dates) {
  for (const [k, { at }] of kept) if (Date.now() - at >= KEEP_MS) kept.delete(k);
  const missing = dates.filter((d) => !kept.has(`day:${d}`));
  if (missing.length) {
    for (const d of await sessionsOn(env, missing)) kept.set(`day:${d.date}`, { at: Date.now(), value: d.sessions });
  }
  return dates.map((date) => ({ date, sessions: kept.get(`day:${date}`).value }));
}

// ---- reading the question -----------------------------------------------------

const FILLER = new Set(['the', 'and', 'sauna', 'saunas', 'bath', 'baths', 'club', 'london', 'at', 'in']);
const words = (s) => String(s ?? '').normalize('NFKD').toLowerCase().replace(/['’\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);

// "druid street", "Community Peckham" or an id. Every word that tells saunas
// apart has to start a word of the sauna's name.
function matching(venues, text) {
  const exact = venues.filter((v) => v.id === text || v.slug === text);
  if (exact.length) return exact;
  const all = words(text), telling = all.filter((w) => !FILLER.has(w)), want = telling.length ? telling : all;
  const found = want.length ? venues.filter((v) => { const has = words(`${fullName(v)} ${v.name}`); return want.every((w) => has.some((h) => h.startsWith(w))); }) : [];
  if (!found.length) throw new Problem(`No sauna here matches "${String(text).slice(0, 60)}". The saunas are: ${venues.map(fullName).join('; ')}.`);
  return found;
}

const TYPES = {
  string: (x) => typeof x === 'string',
  boolean: (x) => typeof x === 'boolean',
  number: (x) => typeof x === 'number' && Number.isFinite(x),
  integer: (x) => Number.isInteger(x),
};
// Checks the arguments against the tool's own schema, which uses only these keywords.
function check(args, { properties, required = [] }) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new Problem('Arguments must be an object.');
  const out = {};
  for (const [k, x] of Object.entries(args)) {
    if (!Object.hasOwn(properties, k)) throw new Problem(`There is no "${k}" argument. Use: ${Object.keys(properties).join(', ')}.`);
    if (x === null || x === '') continue; // some models send every argument
    const p = properties[k];
    if (!TYPES[p.type](x)) throw new Problem(`"${k}" must be a ${p.type === 'integer' ? 'whole number' : p.type}.`);
    if (p.enum && !p.enum.includes(x)) throw new Problem(`"${k}" must be one of: ${p.enum.join(', ')}.`);
    if (p.pattern && !new RegExp(p.pattern).test(x)) throw new Problem(`"${k}" must look like ${p.examples[0]}.`);
    if (x < p.minimum || x > p.maximum) throw new Problem(`"${k}" must be from ${p.minimum} to ${p.maximum}.`);
    out[k] = x;
  }
  for (const k of required) if (out[k] === undefined) throw new Problem(`"${k}" is required.`);
  return out;
}

// ---- answers ------------------------------------------------------------------

const clock = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const weekday = (iso) => WEEKDAYS[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7];
const percent = (x) => Math.round(x * 100);

async function findSessions(a, env) {
  const now = new Date(), today = londonDate(now), known = datesFrom(today, DAYS_KNOWN);
  const first = a.date ?? today;
  if (!known.includes(first)) throw new Problem(`"date" must be from ${today} (today in London) to ${known.at(-1)}.`);
  if ((a.latitude === undefined) !== (a.longitude === undefined)) throw new Problem('Give both "latitude" and "longitude", or neither.');
  const people = a.people ?? 1, limit = a.limit ?? 40, from = a.from ?? '00:00', to = a.to ?? '23:59';
  if (from > to) throw new Problem('"from" must be before "to". Times are on one day.');
  const dates = known.slice(known.indexOf(first)).slice(0, a.days ?? 1);

  let venues = await readVenues(env);
  if (a.sauna) venues = matching(venues, a.sauna);
  if (a.area) venues = venues.filter((v) => v.area === a.area);
  const here = a.latitude === undefined ? null : { lat: a.latitude, lng: a.longitude };
  const [days, history] = await Promise.all([readDays(env, dates), readHistory(env).catch(() => null)]);

  const groups = venues.map((v) => ({ v, distance: here && v.lat != null ? km(here, v) : null, listed: 0, sessions: [] }));
  const byId = new Map(groups.map((g) => [g.v.id, g]));
  for (const { date, sessions } of days) {
    for (const s of sessions) {
      const g = byId.get(s.venue_id), time = s.start_local.slice(-5);
      if (!g || MEMBERS.test(s.name ?? '') || s.start_utc <= now.toISOString()) continue;
      g.listed += 1;
      const left = Math.max(0, s.capacity - s.booked), price = s.price > 0 ? s.price : null;
      if (time < from || time > to || (left < people && !a.include_full) || price > (a.max_price ?? Infinity)) continue;
      g.sessions.push({
        date: `${weekday(date)} ${date}`, time, minutes: s.duration_min ?? undefined, name: s.name || undefined,
        places_left: left, of: s.capacity, price_gbp: price,
        book: bookingUrl(s.book_url ?? g.v.url, 'agent'), ...(s.book_url ? {} : { book_opens: 'the sauna, not this session' }),
      });
    }
  }
  const found = groups.filter((g) => g.sessions.length);
  const total = found.reduce((n, g) => n + g.sessions.length, 0);
  // Over the limit, every sauna keeps its earliest sessions rather than the
  // first saunas keeping all of theirs.
  let each = 0;
  for (let left = limit; left > 0 && found.some((g) => g.sessions.length > each); each++) {
    for (const g of found) if (g.sessions.length > each && left > 0) { g.shown = each + 1; left -= 1; }
  }
  const when = (g) => g.sessions[0].date.slice(4) + g.sessions[0].time;
  found.sort((x, y) => (here ? (x.distance ?? 1e9) - (y.distance ?? 1e9) : 0) || when(x).localeCompare(when(y)));
  const warnings = (v) => [...(v.last_ok ? [] : [STALE]), ...(history?.venues[v.id]?.silent ? [SILENT] : [])];
  const shown = found.reduce((n, g) => n + (g.shown ?? 0), 0);
  const listed = groups.reduce((n, g) => n + g.listed, 0);
  const failed = groups.filter((g) => !g.v.last_ok && !g.listed).map((g) => fullName(g.v));
  return {
    london_time_now: clock(now),
    dates: dates.length > 1 ? `${dates[0]} to ${dates.at(-1)}` : dates[0],
    sessions_found: total,
    ...(shown < total ? { note: `Showing ${shown} of ${total}, the earliest at each sauna. Narrow the question or raise "limit" for the rest.` } : {}),
    ...(total ? {} : { note: listed ? `${listed} upcoming sessions are listed on those dates, but none fits the question.` : 'No upcoming public sessions are listed on those dates.' }),
    ...(failed.length ? { could_not_check: failed } : {}),
    saunas: found.filter((g) => g.shown).map((g) => ({
      sauna: fullName(g.v), area: REGIONS[g.v.area]?.name, address: g.v.address,
      ...(g.distance === null ? {} : { km_away: Math.round(g.distance * 10) / 10 }),
      checked: g.v.last_scraped_at ? clock(new Date(g.v.last_scraped_at)) : undefined,
      ...(warnings(g.v).length ? { warnings: warnings(g.v) } : {}),
      sessions: g.sessions.slice(0, g.shown),
    })),
  };
}

async function listSaunas(a, env) {
  const [all, history] = await Promise.all([readVenues(env), readHistory(env).catch(() => null)]);
  const venues = a.area ? all.filter((v) => v.area === a.area) : all;
  return {
    saunas: venues.map((v) => {
      const h = history?.venues[v.id];
      return {
        sauna: fullName(v), area: REGIONS[v.area]?.name, address: v.address, latitude: v.lat, longitude: v.lng,
        usually_booked_percent: h && !h.silent ? percent(h.fill) : null, website: bookingUrl(v.url, 'agent'),
      };
    }),
  };
}

async function busyTimes(a, env) {
  const venues = matching(await readVenues(env), a.sauna), history = await readHistory(env);
  if (venues.length > 6) throw new Problem(`"${a.sauna}" matches ${venues.length} saunas. Name one of: ${venues.map(fullName).join('; ')}.`);
  return {
    how_to_read: 'Average percent of places booked by the time sessions started, by weekday and London start hour. Hours with fewer than 3 past sessions are left out.',
    from: history.from, to: history.to,
    saunas: venues.map((v) => {
      const h = history.venues[v.id];
      if (!h) return { sauna: fullName(v), note: 'No past sessions yet.' };
      if (h.silent) return { sauna: fullName(v), note: 'No averages, because its calendar has shown no bookings for weeks.' };
      const by_weekday = {};
      for (const [d, hour, fill, , n] of h.cells) if (n >= 3) (by_weekday[WEEKDAYS[d]] ??= {})[`${String(hour).padStart(2, '0')}:00`] = percent(fill);
      return { sauna: fullName(v), usually_booked_percent: percent(h.fill), past_sessions: h.sessions, by_weekday };
    }),
  };
}

// ---- the tools ------------------------------------------------------------------

const area = { type: 'string', enum: AREAS, description: 'Part of London. Leave out for all of London.' };
const TIME = '^([01]\\d|2[0-3]):[0-5]\\d$';
const tool = (name, title, run, description, properties, required) => ({
  run,
  listing: {
    name, title, description,
    inputSchema: { type: 'object', properties, ...(required ? { required } : {}), additionalProperties: false },
    annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
});

const TOOLS = [
  tool('find_sessions', 'Find sauna sessions with space', findSessions,
    'Find upcoming public sauna sessions in London with places left, with prices and booking links. Use it for questions such as "where can two of us sauna tonight after 6?" or "when is Druid Street next free?". Covers today to 27 days ahead, up to 7 days per call. Results are grouped by sauna.', {
      date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', examples: ['2027-01-15'], description: 'First day, as YYYY-MM-DD in London. Defaults to today.' },
      days: { type: 'integer', minimum: 1, maximum: DAYS_ASKED, description: 'How many days to look at, starting with "date". Defaults to 1.' },
      from: { type: 'string', pattern: TIME, examples: ['18:00'], description: 'Earliest start time, HH:MM in London.' },
      to: { type: 'string', pattern: TIME, examples: ['21:30'], description: 'Latest start time, HH:MM in London.' },
      people: { type: 'integer', minimum: 1, maximum: 50, description: 'Places needed in the same session. Defaults to 1.' },
      sauna: { type: 'string', description: 'Name or part of it, such as "Druid Street" or "Community Sauna Baths". Leave out for every sauna.' },
      area,
      latitude: { type: 'number', minimum: 50, maximum: 53, description: 'With "longitude": sorts the nearest saunas first and adds the distance. Use the coordinates of a station or neighbourhood, not a home address.' },
      longitude: { type: 'number', minimum: -2, maximum: 2, description: 'See "latitude".' },
      max_price: { type: 'number', minimum: 0, maximum: 1000, description: 'Highest price for one person, in pounds. Sessions with an unknown price are kept.' },
      include_full: { type: 'boolean', description: 'Also list sessions without enough places. Defaults to false.' },
      limit: { type: 'integer', minimum: 1, maximum: 150, description: 'Most sessions to return. Defaults to 40.' },
    }),
  tool('list_saunas', 'List London saunas', listSaunas,
    'List the London saunas covered, with address, coordinates, website and how booked each usually is. It does not say what is free: use find_sessions for that.', { area }),
  tool('busy_times', 'See when a sauna is busy', busyTimes,
    'How booked a sauna usually is by weekday and hour, from past sessions. Use it for questions such as "when is Arc quietest?".', {
      sauna: { type: 'string', description: 'Name or part of it, such as "Arc" or "Community Peckham".' },
    }, ['sauna']),
];

export const listings = TOOLS.map((t) => t.listing);

// Null for a tool that doesn't exist.
export async function callTool(name, args, env) {
  const found = TOOLS.find((t) => t.listing.name === name);
  if (!found) return null;
  const answer = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
  try {
    return answer(JSON.stringify(await found.run(check(args ?? {}, found.listing.inputSchema), env)));
  } catch (err) {
    if (err instanceof Problem) return answer(err.message, true);
    console.error(err);
    return answer('Sauna Finder could not read its data just now. Try again in a few minutes.', true);
  }
}
