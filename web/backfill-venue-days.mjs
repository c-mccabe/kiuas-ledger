// Writes SQL that fills `venue_days` from the CSV archive. Run once, after
// migration 0004 (steps in README.md, "Deploy"). Safe to run again: it only
// adds missing days.
import { createReadStream, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { VENUES } from '../src/venues.mjs';

const dir = fileURLToPath(new URL('../data/', import.meta.url));
const quote = (x) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
const prefixes = VENUES.map((v) => [`${quote(v.venue)},${quote(v.site)},`, v.id]);
const days = new Set();
for (const f of readdirSync(dir).filter((x) => /^snapshots-.*\.csv$/.test(x)).sort()) {
  for await (const line of createInterface({ input: createReadStream(dir + f) })) {
    // scraped_at_utc,venue,site,platform,session_id,date,…
    const rest = line.slice(line.indexOf(',') + 1);
    const hit = prefixes.find(([p]) => rest.startsWith(p));
    if (!hit) continue;
    const date = rest.slice(hit[0].length).split(',', 3)[2];
    if (line.slice(0, 10) === date) days.add(`${hit[1]}|${date}`);
  }
}
const rows = [...days].sort().map((d) => `('${d.replace('|', "','")}')`);
for (let i = 0; i < rows.length; i += 500) {
  console.log(`INSERT INTO venue_days (venue_id, date) VALUES\n${rows.slice(i, i + 500).join(',\n')}\nON CONFLICT DO NOTHING;`);
}
console.log(`DELETE FROM cache WHERE key LIKE 'history%';`);
