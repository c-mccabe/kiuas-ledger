// Local preview without wrangler: the real server code on Node's SQLite, with
// a copy of the live site's public data. http://localhost:8791
//   node web/dev.mjs            keep the existing copy
//   node web/dev.mjs --fresh    copy the data again
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { handle } from './src/seo.js';
import { handleMcp } from './src/mcp.js';
import worker from './src/worker.js';

const HERE = fileURLToPath(new URL('.', import.meta.url)), PUBLIC = join(HERE, 'public'), FILE = join(HERE, '.wrangler/dev.sqlite');
const LIVE = 'https://sauna-finder.pages.dev', PORT = 8791;
if (process.argv.includes('--fresh')) rmSync(FILE, { force: true });
mkdirSync(join(HERE, '.wrangler'), { recursive: true });
const isNew = !existsSync(FILE), db = new DatabaseSync(FILE);

// The parts of Cloudflare's D1 API the site uses.
const named = (args) => Object.fromEntries(args.map((v, i) => [`$p${i + 1}`, v ?? null]));
const prepare = (sql) => {
  const st = db.prepare(sql.replace(/\?(\d+)/g, '$p$1'));
  const wrap = (args) => ({
    bind: (...a) => wrap(a),
    all: async () => ({ results: st.all(named(args)).map((r) => ({ ...r })), meta: {} }),
    first: async () => st.get(named(args)) ?? null,
    run: async () => ({ results: [], meta: { rows_written: Number(st.run(named(args)).changes) } }),
  });
  return wrap([]);
};
const DB = { prepare, batch: async (list) => { const out = []; db.exec('BEGIN'); try { for (const s of list) out.push(await s.all()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return out; } };

if (isNew) {
  for (const f of readdirSync(join(HERE, 'migrations')).sort()) db.exec(readFileSync(join(HERE, 'migrations', f), 'utf8'));
  const get = async (p) => (await fetch(LIVE + p)).json();
  const put = (table, row) => { const k = Object.keys(row); db.prepare(`INSERT INTO ${table} (${k}) VALUES (${k.map(() => '?')})`).run(...Object.values(row)); };
  for (const { id, venue, site, platform, address, lat, lng, url, last_scraped_at, last_ok, last_error } of (await get('/api/venues')).venues) put('venues', { id, venue, site, platform, address, lat, lng, url, last_scraped_at, last_ok: +last_ok, last_error });
  console.log('Copying sessions from the live site…');
  for (let t = Date.parse('2026-10-19T12:00Z'); t < Date.now() + 7 * 864e5; t += 864e5) {
    const date = new Date(t).toISOString().slice(0, 10), weekday = new Date(t).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
    db.exec('BEGIN');
    for (const s of (await get(`/api/day?date=${date}`)).sessions) put('sessions', { ...s, date, weekday, first_seen: s.last_seen });
    db.exec('COMMIT');
  }
  db.exec(execFileSync('node', [join(HERE, 'backfill-venue-days.mjs')], { maxBuffer: 1e8 }).toString());
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const asset = (path) => {
  let f = join(PUBLIC, normalize(path));
  if (!extname(f)) f += '.html';
  return f.startsWith(PUBLIC) && existsSync(f) ? new Response(readFileSync(f), { headers: { 'Content-Type': TYPES[extname(f)] ?? 'text/plain', 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404 });
};
const env = { DB, INGEST_TOKEN: 'local', STATS_TOKEN: 'local', SITE_URL: LIVE, ASSETS: { fetch: async (r) => asset(new URL(r.url).pathname) } };
const PAGES = /^\/($|all$|app$|privacy\/?$|support\/?$|agents\/?$|areas\/|saunas($|\/)|robots\.txt$|sitemap\.xml$)/; // matches functions/
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
  const path = new URL(request.url).pathname;
  const out = path === '/mcp' ? await handleMcp(request, env) : path.startsWith('/api/') ? await worker.fetch(request, env) : PAGES.test(path) ? await handle(request, env) : asset(path);
  res.writeHead(out.status, Object.fromEntries(out.headers)).end(Buffer.from(await out.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
