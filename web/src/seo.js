// Server-rendered pages. The map and the Saunas page are drawn in the browser
// (public/map.js, public/saunas.js); the server sends each with a plain-HTML
// list in place, for search engines, link previews and slow connections.
//
//   /                 the map, for all of London
//   /areas/:slug      the map for one region
//   /saunas           every sauna and how busy it usually is
//   /saunas/:slug     one sauna: this week's sessions, prices, busy times
//   /sitemap.xml, /robots.txt

import { REGIONS, regionOf } from './regions.js';
import { fullName, withNames } from './names.js';
import { historyJson } from './history.js';
import { datesFrom, sessionsOn } from './days.js';
import { PAGES } from './about.js';

const TZ = 'Europe/London';
const DAYS_AHEAD = 7;
const londonDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const fmtTime = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const fmtDay = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(d);
const fmtDayShort = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Same rule as map.js: members-only slots aren't bookable by the public.
const MEMBERS = /\bmembers\b|\bprivate (booking|hire)\b/i;

const AREAS = REGIONS;

function bookingUrl(url, content) {
  try {
    const u = new URL(url);
    u.searchParams.set('utm_source', 'saunafinder');
    u.searchParams.set('utm_medium', 'referral');
    u.searchParams.set('utm_campaign', 'sauna_finder');
    u.searchParams.set('utm_content', content);
    return u.toString();
  } catch {
    return url;
  }
}

function km(a, b) {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

const siteUrl = (env) => (env.SITE_URL ?? 'https://sauna-finder.pages.dev').replace(/\/$/, '');

// Anything but the canonical host (preview deploys, pages.dev once a custom
// domain is live) stays out of the index.
function robotsHeader(request, env) {
  return new URL(request.url).host === new URL(siteUrl(env)).host ? {} : { 'X-Robots-Tag': 'noindex' };
}

function html(body, request, env, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': status === 200 ? 'public, max-age=600' : 'no-store',
      ...robotsHeader(request, env),
    },
  });
}

// ---- data -----------------------------------------------------------------

async function loadVenues(env) {
  const { results } = await env.DB.prepare(`SELECT * FROM venues ORDER BY venue, site`).all();
  return withNames(results).map((v) => ({ ...v, area: regionOf(v.address) }));
}

// Upcoming public sessions for the next week, optionally for some venues only.
const fmtPrice = (p) => `£${Number.isInteger(p) ? p : p.toFixed(2)}`;

async function loadUpcoming(env, ids) {
  const now = new Date().toISOString();
  const days = await sessionsOn(env, datesFrom(londonDate(new Date(now)), DAYS_AHEAD));
  const results = days.flatMap(({ date, sessions }) => sessions
    .filter((s) => s.start_utc >= now && (!ids || ids.includes(s.venue_id)))
    .map((s) => ({ ...s, date })));
  return results
    .filter((s) => !MEMBERS.test(s.name ?? ''))
    .map((s) => ({ ...s, left: Math.max(0, s.capacity - s.booked) }));
}

function summarise(sessions) {
  const open = sessions.filter((s) => s.left > 0);
  return {
    total: sessions.length,
    open: open.length,
    next: open[0] ?? null,
    today: open.filter((s) => s.date === londonDate(new Date())).length,
  };
}

// ---- layout ---------------------------------------------------------------

const nav = (page) => `<header class="${page === 'map' ? 'panel ' : ''}top" id="nav"><a class="brand" href="/">Sauna Finder</a><nav aria-label="Main"><a href="/"${page === 'map' ? ' aria-current="page"' : ''}>Map</a><a href="/saunas"${page === 'saunas' ? ' aria-current="page"' : ''}>Saunas</a></nav></header>`;

const MAPLIBRE = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl';

// <head> tags shared by every page, including the injected ones on /.
function headTags({ site, path, title, description, jsonld = [] }) {
  const url = `${site}${path}`;
  return `
  <link rel="canonical" href="${esc(url)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Sauna Finder">
  <meta property="og:locale" content="en_GB">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${site}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  ${jsonld.map((d) => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`).join('\n  ')}`;
}

function layout({ site, path, title, description, jsonld, cls, attrs = '', head = '', body }) {
  return `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#ffffff">
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><ellipse cx='16' cy='25' rx='13' ry='5' fill='%2322292d'/><ellipse cx='14' cy='17' rx='9' ry='4.5' fill='%234d585e'/><ellipse cx='17' cy='10' rx='6' ry='3.5' fill='%23db6a2c'/></svg>">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400..700&display=swap">
  ${head}<link rel="stylesheet" href="/site.css">${headTags({ site, path, title, description, jsonld })}
</head>
<body class="${cls}"${attrs}>
${body}
</body>
</html>`;
}

// A page of plain text and links.
const textPage = (opts) => layout({
  ...opts,
  cls: 'textpage',
  body: `  ${nav('')}
  <main class="page">${opts.body}</main>
  <footer class="foot">${footerLinks}</footer>
  <script>
    // Same cookieless page count as the map (see /api/e).
    try { const q = new URLSearchParams(location.search); navigator.sendBeacon('/api/e', JSON.stringify({ t: 'pageview', p: location.pathname, r: document.referrer, u: q.get('utm_source') ?? q.get('ref') })); } catch {}
  </script>`,
});

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
let footerLinks = '';
function setFooter(venues) {
  const areas = Object.entries(AREAS).filter(([slug]) => venues.some((v) => v.area === slug));
  footerLinks = `
    ${areas.length ? `<nav aria-label="Saunas by area"><p><b>Saunas by area:</b> ${areas.map(([slug, a]) => `<a href="/areas/${slug}">${esc(a.name)}</a>`).join(' · ')} · <a href="/saunas">All saunas</a></p></nav>` : ''}
    <p>Counts come from each sauna's public booking page, checked every 15 minutes. Book on the sauna's own site. Sauna Finder isn't affiliated with any of them. Members-only and private sessions are left out. Visits are counted without cookies.</p>
    <p><a href="/privacy">Privacy</a> · <a href="/support">Support</a></p>`;
  return footerLinks;
}

function breadcrumbs(site, items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${site}${path}` })),
  };
}

function chip(s, v) {
  const t = fmtTime(new Date(s.start_utc));
  const tip = esc(`${s.name ?? ''}${s.duration_min ? `, ${s.duration_min} min` : ''}`);
  if (s.left === 0) return `<span class="chip full" title="${tip}">${t} <b>Full</b></span>`;
  const busy = s.left <= 3 ? ' low' : '';
  return `<a class="chip${busy}" title="${tip}" href="${esc(bookingUrl(v.url, 'seo'))}" rel="nofollow noopener" target="_blank">${t} <b>${s.left} left</b></a>`;
}

function nextLine(sum) {
  if (!sum.next) return 'No sessions with space in the next week.';
  const d = new Date(sum.next.start_utc);
  const when = sum.next.date === londonDate(new Date()) ? `today at ${fmtTime(d)}` : `${fmtDayShort(d)} at ${fmtTime(d)}`;
  return `Next space: ${when}, ${plural(sum.next.left, 'spot')} left.`;
}

// ---- pages ----------------------------------------------------------------

async function venuePage(slug, request, env) {
  const site = siteUrl(env);
  const venues = await loadVenues(env);
  setFooter(venues);
  const v = venues.find((x) => x.slug === slug);
  if (!v) return notFound(request, env, venues);
  const [sessions, past] = await Promise.all([loadUpcoming(env, [v.id]), historyJson(env).then((h) => JSON.parse(h).venues[v.id]).catch(() => null)]);
  const sum = summarise(sessions);
  const name = fullName(v);
  const area = AREAS[v.area];

  const byDay = new Map();
  for (const s of sessions) (byDay.get(s.date) ?? byDay.set(s.date, []).get(s.date)).push(s);
  const days = [...byDay.values()].map((list) => `
      <section class="dayblock"><h3>${esc(fmtDay(new Date(list[0].start_utc)))}</h3>
        <div class="chips">${list.map((s) => chip(s, v)).join('')}</div></section>`).join('');

  // Facts derived from this week's timetable, so every page says something true and specific.
  const lengths = sessions.map((s) => s.duration_min).filter(Boolean);
  const commonLen = lengths.length ? Object.entries(lengths.reduce((m, l) => ((m[l] = (m[l] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0][0] : null;
  const mode = (xs) => (xs.length ? Number(Object.entries(xs.reduce((m, x) => ((m[x] = (m[x] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0][0]) : null);
  const usualCap = mode(sessions.map((s) => s.capacity));
  const prices = [...new Set(sessions.map((s) => s.price).filter((x) => x > 0))].sort((a, b) => a - b);
  const usualPrice = mode(sessions.map((s) => s.price).filter((x) => x > 0));
  const starts = sessions.map((s) => s.start_local.slice(-5)).sort();
  const pct = sessions.length ? Math.round((sessions.reduce((a, s) => a + Math.min(s.booked, s.capacity), 0) / sessions.reduce((a, s) => a + s.capacity, 0)) * 100) : null;

  // Busiest and quietest times once enough past sessions exist.
  let usually = '';
  const enough = past && !past.silent ? past.cells.filter((c) => c[4] >= 3).sort((a, b) => b[2] - a[2]) : [];
  if (enough.length >= 6) {
    const label = (c) => `${WEEKDAYS[c[0]]}s around ${String(c[1]).padStart(2, '0')}:00`;
    usually = `<h2>When it's usually busy</h2>
      <p>${esc(v.name)} is ${Math.round(past.fill * 100)}% booked on average. It's busiest on ${label(enough[0])} (${Math.round(enough[0][2] * 100)}%) and quietest on ${label(enough.at(-1))} (${Math.round(enough.at(-1)[2] * 100)}%). <a href="/saunas#${v.id}">See every day and hour</a></p>`;
  }

  const nearby = venues.filter((x) => x.id !== v.id && x.lat != null && v.lat != null)
    .map((x) => ({ x, d: km(v, x) })).sort((a, b) => a.d - b.d).slice(0, 4);

  const title = `${name}: live sauna availability | Sauna Finder`;
  const description = `${sum.open ? `${plural(sum.open, 'session')} with space` : 'Sessions'} at ${name} in the next 7 days, rechecked live every 15 minutes. ${nextLine(sum)}`;
  const jsonld = [
    {
      '@context': 'https://schema.org',
      '@type': 'HealthAndBeautyBusiness',
      name,
      url: v.url,
      address: { '@type': 'PostalAddress', streetAddress: v.address, addressLocality: 'London', addressCountry: 'GB' },
      ...(v.lat != null ? { geo: { '@type': 'GeoCoordinates', latitude: v.lat, longitude: v.lng } } : {}),
    },
    breadcrumbs(site, [['Sauna Finder', '/'], ...(area ? [[area.name, `/areas/${v.area}`]] : [['Saunas', '/saunas']]), [name, `/saunas/${v.slug}`]]),
  ];

  const body = `
    <p class="crumbs"><a href="/">Sauna Finder</a> › ${area ? `<a href="/areas/${v.area}">${esc(area.name)}</a>` : '<a href="/saunas">Saunas</a>'}</p>
    <h1>${esc(name)}: live availability</h1>
    <p>${!sum.total ? `We haven't seen any public sessions at ${esc(name)} for the next week yet.`
      : sum.open === sum.total ? `All ${plural(sum.total, 'public session')} at ${esc(name)} in the next week have space.`
      : `${sum.open} of the next ${plural(sum.total, 'public session')} at ${esc(name)} ${sum.open === 1 ? 'has' : 'have'} space.`} ${esc(nextLine(sum))}
      ${v.last_scraped_at ? `<span class="muted">Last checked ${esc(londonDate(new Date(v.last_scraped_at)) === londonDate(new Date()) ? 'today' : fmtDayShort(new Date(v.last_scraped_at)))} at ${esc(fmtTime(new Date(v.last_scraped_at)))}; rechecked every 15 minutes.</span>` : ''}</p>
    <dl class="about">
      <dt>Address</dt><dd><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.venue} ${v.address}`)}" rel="nofollow noopener" target="_blank">${esc(v.address)}</a></dd>
      ${commonLen ? `<dt>Sessions</dt><dd>usually ${commonLen} minutes</dd>` : ''}
      ${usualPrice ? `<dt>Price</dt><dd>usually ${fmtPrice(usualPrice)} per person${prices.length > 1 ? ` (${fmtPrice(prices[0])} to ${fmtPrice(prices.at(-1))} across all sessions)` : ''}</dd>` : ''}
      ${usualCap ? `<dt>Places</dt><dd>usually ${usualCap} per session</dd>` : ''}
      ${starts.length ? `<dt>Start times</dt><dd>${starts[0]} to ${starts.at(-1)}</dd>` : ''}
      ${pct != null ? `<dt>This week</dt><dd>${pct}% booked so far</dd>` : ''}
    </dl>
    <div class="cta">
      <a class="btn" href="${esc(bookingUrl(v.url, 'seo_venue'))}" rel="nofollow noopener" target="_blank">Book at ${esc(v.name)}</a>
      <a class="ghost" href="/#${v.id}">See it on the map</a>
    </div>
    <h2>Next 7 days</h2>
    ${days || '<p class="muted">No public sessions found for the next week.</p>'}
    <p class="muted">Tap a time to book it on ${esc(v.name)}'s own site. Members-only slots are left out.</p>
    ${usually}
    ${nearby.length ? `<h2>Saunas near ${esc(v.site)}</h2><ul class="cards">${nearby.map(({ x, d }) => `
      <li><a href="/saunas/${x.slug}">${esc(fullName(x))}</a><p>${d.toFixed(1)} km away</p></li>`).join('')}</ul>` : ''}`;
  return html(textPage({ site, path: `/saunas/${v.slug}`, title, description, jsonld, body }), request, env);
}

// The map page, for one region or (slug null) all of London. map.js replaces
// what's in #card.
async function mapPage(slug, request, env) {
  const site = siteUrl(env);
  const venues = await loadVenues(env);
  setFooter(venues);
  const region = slug ? REGIONS[slug] : null;
  if (slug && !region) return notFound(request, env, venues);
  const list = slug ? venues.filter((v) => v.area === slug) : venues;
  const where = region ? region.name : 'London';
  const path = slug ? `/areas/${slug}` : '/';
  const title = region ? `Saunas in ${where} with space right now | Sauna Finder` : 'Live London sauna availability | Sauna Finder';
  const description = list.length
    ? `Live availability at ${plural(list.length, 'sauna')} in ${where}, checked every 15 minutes: ${list.map(fullName).join(', ')}.`
    : `Live sauna availability in ${where}, checked every 15 minutes.`;
  const body = `<div id="map"></div>
<div id="hud">
  ${nav('map')}
  <section class="panel" id="when" aria-label="When and how many"></section>
</div>
<section class="panel" id="card" aria-label="Saunas">
  <div class="ch"><div><h1>Saunas in ${esc(where)}</h1><p>Checking for space…</p></div></div>
  <div class="scroll list ssr">${list.map((v) => `<a href="/saunas/${v.slug}"><b>${esc(fullName(v))}</b><small>${esc(v.address)}</small></a>`).join('')}</div>
</section>
<script src="${MAPLIBRE}.js" integrity="sha384-SYKAG6cglRMN0RVvhNeBY0r3FYKNOJtznwA0v7B5Vp9tr31xAHsZC0DqkQ/pZDmj" crossorigin="anonymous"></script>
<script type="module" src="/map.js"></script>`;
  return html(layout({
    site, path, title, description, body,
    jsonld: region ? [breadcrumbs(site, [['Sauna Finder', '/'], [region.name, path]])] : [],
    cls: 'mappage',
    attrs: region ? ` data-region="${slug}" data-where="${esc(where)}"` : '',
    head: `<link rel="stylesheet" href="${MAPLIBRE}.css" integrity="sha384-MinO0mNliZ3vwppuPOUnGa+iq619pfMhLVUXfC4LHwSCvF9H+6P/KO4Q7qBOYV5V" crossorigin="anonymous">\n  `,
  }), request, env);
}

// Every sauna and how busy it usually is. saunas.js replaces what's in #rows.
async function saunasPage(request, env) {
  const site = siteUrl(env);
  const venues = await loadVenues(env);
  setFooter(venues);
  const sessions = await loadUpcoming(env);
  const title = 'How busy every London sauna gets | Sauna Finder';
  const description = `${plural(venues.length, 'London sauna')} with live availability, how booked each one usually is, and the quietest times to go. Checked every 15 minutes.`;
  const groups = Object.entries(AREAS).map(([slug, a]) => [slug, a, venues.filter((v) => v.area === slug)]).filter(([, , l]) => l.length);
  const jsonld = [
    breadcrumbs(site, [['Sauna Finder', '/'], ['Saunas', '/saunas']]),
    { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: venues.map((v, i) => ({ '@type': 'ListItem', position: i + 1, url: `${site}/saunas/${v.slug}`, name: fullName(v) })) },
  ];
  const body = `${nav('saunas')}
<main><section id="list"><div id="rows"><div class="lh"><h1>Saunas</h1></div>
  ${groups.map(([, a, list]) => `<h2>${esc(a.name)}</h2><div class="rowsv ssr">${list.map((v) => `<a href="/saunas/${v.slug}"><span class="nm"><b>${esc(fullName(v))}</b><small>${esc(nextLine(summarise(sessions.filter((s) => s.venue_id === v.id))))}</small></span></a>`).join('')}</div>`).join('')}
</div><footer class="foot">${footerLinks}</footer></section><section id="detail" aria-live="polite"></section></main>
<div id="tip" role="status" hidden></div>
<script type="module" src="/saunas.js"></script>`;
  return html(layout({ site, path: '/saunas', title, description, jsonld, body, cls: 'listpage' }), request, env);
}

function notFound(request, env, venues) {
  setFooter(venues);
  const body = `<h1>No sauna here</h1><p>That page doesn't exist. Try <a href="/saunas">the list of London saunas</a>.</p>`;
  const res = textPage({ site: siteUrl(env), path: '/saunas', title: 'Not found | Sauna Finder', description: 'Page not found.', body });
  return html(res.replace('<meta name="description"', '<meta name="robots" content="noindex">\n  <meta name="description"'), request, env, 404);
}

// Privacy and support. They still open when the database can't be read, just
// without the footer's area links.
async function aboutPage(path, request, env) {
  setFooter(await loadVenues(env).catch(() => []));
  return html(textPage({ site: siteUrl(env), path, ...PAGES[path] }), request, env);
}

async function sitemap(request, env) {
  const site = siteUrl(env);
  const venues = await loadVenues(env);
  const lastmod = venues.map((v) => v.last_scraped_at).filter(Boolean).sort().at(-1)?.slice(0, 10) ?? londonDate(new Date());
  const areas = Object.keys(AREAS).filter((slug) => venues.some((v) => v.area === slug));
  const paths = ['/', '/saunas', ...Object.keys(PAGES), ...areas.map((s) => `/areas/${s}`), ...venues.map((v) => `/saunas/${v.slug}`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${site}${p}</loc><lastmod>${lastmod}</lastmod><changefreq>hourly</changefreq></url>`).join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

function robots(request, env) {
  const site = siteUrl(env);
  const own = new URL(request.url).host === new URL(site).host;
  const body = own
    ? `User-agent: *\nDisallow: /api/\nDisallow: /stats\n\nSitemap: ${site}/sitemap.xml\n`
    : `User-agent: *\nDisallow: /\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

export async function handle(request, env) {
  const { pathname } = new URL(request.url);
  try {
    if (pathname === '/') return await mapPage(null, request, env);
    if (pathname === '/sitemap.xml') return await sitemap(request, env);
    if (pathname === '/robots.txt') return robots(request, env);
    if (pathname === '/saunas' || pathname === '/saunas/') return await saunasPage(request, env);
    const about = pathname.replace(/\/$/, '');
    if (Object.hasOwn(PAGES, about)) return await aboutPage(about, request, env);
    let m = pathname.match(/^\/saunas\/([a-z0-9-]+)\/?$/);
    if (m) return await venuePage(m[1], request, env);
    m = pathname.match(/^\/areas\/([a-z0-9-]+)\/?$/);
    if (m) return await mapPage(m[1], request, env);
    if (['/all', '/all/', '/app', '/app.html'].includes(pathname)) return Response.redirect(new URL('/' + new URL(request.url).search, request.url), 301);
    return env.ASSETS.fetch(request);
  } catch (err) {
    console.error(err);
    return new Response('Something went wrong.', { status: 500 });
  }
}

