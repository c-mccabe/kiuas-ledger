// bookasession.org (Arvo, Old Kent Road Sauna). A Next.js app that renders the
// whole booking window into the page: its React Server Components payload holds
// every session instance with `effectiveCapacity` and `spotsRemaining`. There's
// no separate JSON API, so we fetch the public page and pull the instance
// objects out of the payload. No auth needed.
//
// A venue with many sessions renders only the first 60. The page asks for the
// rest 200 at a time once someone opens a later day, so for those (`paged`) we
// do that in Chromium and repeat its request until the dates are covered.
//
// config: { slug, locationIds?: [ids], durationMin?, paged? } — venues with a
// studio as well as a sauna list the sauna's location id so only its sessions
// are kept. `durationMin` is for start times sold at several lengths, where the
// payload gives only the longest.

import { USER_AGENT, newContext, session } from '../lib.mjs';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const str = (obj, key) => obj.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`))?.[1];
const num = (obj, key) => {
  const m = obj.match(new RegExp(`"${key}":(-?\\d+)`));
  return m ? Number(m[1]) : null;
};
const unescape = (s) => (s == null ? s : JSON.parse(`"${s}"`));

async function laterSessions(slug, lastDate) {
  const ctx = await newContext();
  try {
    const page = await ctx.newPage();
    const isList = (r) => r.method() === 'POST' && /"offset":\d+/.test(r.postData() ?? '');
    const asked = page.waitForRequest(isList, { timeout: 30_000 });
    asked.catch(() => {}); // awaited below
    await page.goto(`https://bookasession.org/${slug}`, { waitUntil: 'networkidle', timeout: 60_000 });
    await page.getByRole('button', { name: 'Next', exact: true }).first().click();
    const req = await asked;
    const headers = Object.fromEntries(Object.entries(await req.allHeaders()).filter(([k]) => /^(accept|content-type|next-)/.test(k)));
    return await page.evaluate(async ({ url, headers, body, lastDate }) => {
      const step = JSON.parse(body)[1].limit;
      const out = [];
      for (let offset = Number(body.match(/"offset":(\d+)/)[1]), i = 0; i < 10; offset += step, i++) {
        const res = await fetch(url, { method: 'POST', headers, body: body.replace(/"offset":\d+/, `"offset":${offset}`) });
        if (!res.ok) throw new Error(`bookasession sessions from ${offset}: HTTP ${res.status}`);
        const text = await res.text();
        // The action answers 200 even when it fails; don't pass that off as empty days.
        if (!text.includes('"success":true')) throw new Error(`bookasession sessions from ${offset}: ${text.slice(0, 200)}`);
        out.push(text);
        const starts = [...text.matchAll(/"start_time":"(\d{4}-\d\d-\d\d)/g)].map((m) => m[1]);
        if (starts.length < step || starts.at(-1) > lastDate) break;
      }
      return out.join('\n');
    }, { url: req.url(), headers, body: req.postData(), lastDate });
  } finally {
    await ctx.close();
  }
}

export async function scrape({ slug, locationIds, durationMin, paged }, { dates }) {
  const res = await fetch(`https://bookasession.org/${slug}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`bookasession ${slug}: HTTP ${res.status}`);
  // The payload is a JS string inside <script> tags, so its quotes are escaped.
  const first = await res.text();
  const page = (paged ? `${first}\n${await laterSessions(slug, dates.at(-1))}` : first).replace(/\\"/g, '"');

  // Template (session type) names and schedule locations, for instances that
  // don't carry their own name or location.
  const names = new Map();
  for (const m of page.matchAll(new RegExp(`"(?:id|templateId)":"(${UUID})","name":"((?:[^"\\\\]|\\\\.)*)"`, 'g'))) {
    if (!names.has(m[1])) names.set(m[1], unescape(m[2]));
  }
  const scheduleLoc = new Map();
  for (const m of page.matchAll(new RegExp(`"id":"(${UUID})","time":"[^"]*","days":\\[[^\\]]*\\],"session_id":"${UUID}".{0,200}?"location_id":"(${UUID})"`, 'g'))) {
    scheduleLoc.set(m[1], m[2]);
  }
  const oneOffLoc = new Map();
  for (const m of page.matchAll(new RegExp(`"template_id":"(${UUID})","date":"([\\d-]+)","time":"[^"]*","duration_minutes":\\d+,"location_id":"(${UUID})"`, 'g'))) {
    oneOffLoc.set(`${m[1]}:${m[2]}`, m[3]);
  }

  // Each instance object starts with {"id":…,"start_time":…, sometimes with
  // the template id in between; the same instance
  // can appear more than once (featured list, calendar), so keep the first.
  const starts = [...page.matchAll(new RegExp(`\\{"id":"(${UUID})",(?:"template_id":"${UUID}",)?"start_time":"`, 'g'))];
  const want = new Set(dates);
  const out = new Map();
  starts.forEach((m, i) => {
    if (out.has(m[1])) return;
    const obj = page.slice(m.index, starts[i + 1]?.index ?? m.index + 4000).slice(0, 4000);
    const capacity = num(obj, 'effectiveCapacity');
    const left = num(obj, 'spotsRemaining');
    const startIso = str(obj, 'start_time');
    if (capacity == null || left == null || !startIso) return;
    if ((str(obj, 'status') ?? 'scheduled') !== 'scheduled' || /"isHidden":true|"isPrivatelyBooked":true/.test(obj)) return;
    const start = new Date(startIso);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(start);
    if (!want.has(date)) return;
    const templateId = str(obj, 'template_id');
    const loc = str(obj, 'location_id') ?? scheduleLoc.get(str(obj, 'schedule_id')) ?? oneOffLoc.get(`${templateId}:${date}`);
    if (locationIds && !locationIds.includes(loc)) return;
    const end = new Date(str(obj, 'end_time'));
    out.set(m[1], session({
      id: m[1],
      start,
      durationMin: durationMin ?? (Math.round((end - start) / 60000) || ''),
      name: unescape(str(obj, 'effectiveName')) ?? names.get(templateId) ?? 'Sauna session', // some templates have no name
      capacity,
      booked: capacity - left,
      url: templateId ? `https://bookasession.org/${slug}/${templateId}?t=${start.toISOString().slice(0, 16).replace(/[-:]/g, '')}Z` : null,
    }));
  });
  return [...out.values()];
}
