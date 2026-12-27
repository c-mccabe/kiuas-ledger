// Sends out/run.json (written by run.mjs) to the web backend's ingest endpoint.
// A longer run goes in a week at a time, so no request is much bigger than the
// usual one (Workers' free tier allows little CPU time per request).
// Env: PUSH_URL (e.g. https://kiuas.example.workers.dev/api/ingest), PUSH_TOKEN.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { PUSH_URL, PUSH_TOKEN } = process.env;
if (!PUSH_URL || !PUSH_TOKEN) {
  console.log('PUSH_URL/PUSH_TOKEN not set; skipping push');
  process.exit(0);
}

const run = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'out', 'run.json'), 'utf8'));
for (let i = 0; i < run.dates.length; i += 7) {
  const dates = run.dates.slice(i, i + 7);
  const rows = run.rows.filter((r) => dates.includes(r.date));
  try {
    const res = await fetch(PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${PUSH_TOKEN}` },
      body: JSON.stringify({ ...run, dates, rows }),
      signal: AbortSignal.timeout(60_000),
    });
    console.log(`push ${dates[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 500)}`);
    if (!res.ok) process.exitCode = 1;
  } catch (err) {
    console.log(`push ${dates[0]}: ${err}`);
    process.exitCode = 1;
  }
}
