// Periode (periode.no), used by Community Sauna Baths. The booking pages are a
// Firebase app: each product ("booking manifest") has a slots document per day
// in Firestore with `available` (capacity) and `booked` per start time. The page
// only shows a price or "Waitlist", but the documents it reads are public. We
// read the same ones over Firestore's REST API. No auth needed. The answer says
// so when a document doesn't exist, so a day without sessions really has none.
//
// Products can share capacity through a parent product. The parent's slots doc
// is a half-hourly timeline of the site: `available` places and `booked`
// people present in each half hour, with closed half hours simply absent. A
// child product (e.g. "Off-peak" / "Peak") sells sessions that hold
// `parentProduct.slotDelta + 1` consecutive parent half hours (when the parent
// is a half-hour grid; some parents hold whole sessions instead), so a start time
// is bookable only if every half hour it covers exists, and its spots left are
// the minimum over them. The child's own slots doc is often missing, so
// start times are derived from the parent timeline.
//
// config: { merchantId, groupIds }

import { fromLondon, getJson, session } from '../lib.mjs';

const SITE = 'https://minside.periode.no';
const DB = 'projects/periode-prod/databases/(default)/documents';
const BATCH = 200;

const fsValue = (v) => {
  if (v == null) return v;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(fsValue);
  if ('mapValue' in v) return fsFields(v.mapValue.fields);
  return undefined;
};
const fsFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fsValue(v)]));

// Reads the documents at `paths` into `docs`, with only the named fields.
// Anything short of an answer for every one of them is an error.
async function load(docs, paths, fieldPaths) {
  const wanted = [...new Set(paths)];
  for (let i = 0; i < wanted.length; i += BATCH) {
    const batch = wanted.slice(i, i + BATCH);
    const answers = await getJson(`https://firestore.googleapis.com/v1/${DB}:batchGet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: batch.map((p) => `${DB}/${p}`), mask: { fieldPaths } }),
    });
    let answered = 0;
    for (const { found, missing } of answers) {
      if (found) docs.set(found.name.split('/documents/')[1], fsFields(found.fields));
      if (found || missing) answered++;
    }
    if (answered < batch.length) throw new Error(`periode: ${answered} of ${batch.length} documents answered`);
  }
}

// Treatments (massage, reiki, ...) are bookable in the same groups but aren't
// sauna sessions.
const NOT_SAUNA = /massage|treatment|reiki|osteopath|facial|therapy|bodywork|acupunct|craniosacral|craneosacral/i;

export async function scrape({ merchantId, groupIds }, { dates }) {
  const docs = new Map(); // "collection/id/..." → fields
  await load(docs, groupIds.map((id) => `bookingManifestGroups/${id}`), ['columns']);
  const inGroup = (groupId) => (docs.get(`bookingManifestGroups/${groupId}`)?.columns ?? []).flatMap((c) => c.manifests ?? []).map((m) => m.manifestId);
  const products = groupIds.flatMap(inGroup);
  await load(docs, products.map((id) => `bookingManifests/${id}`), ['name', 'archived', 'parentProduct', 'price', 'length']);
  if (!products.some((id) => docs.has(`bookingManifests/${id}`))) throw new Error('no products loaded');
  // A product with a parent takes its times from the parent.
  const sources = products.map((id) => [id, docs.get(`bookingManifests/${id}`)])
    .filter(([, m]) => m && !m.archived && !NOT_SAUNA.test(m.name)).map(([id, m]) => m.parentProduct?.id ?? id);
  await load(docs, sources.flatMap((id) => dates.map((d) => `dateSlots/${merchantId}/manifests/${id}/slots/${d}`)), ['slots']);

  const manifest = (id) => docs.get(`bookingManifests/${id}`);
  const slotsDoc = (id, date) => docs.get(`dateSlots/${merchantId}/manifests/${id}/slots/${date}`)?.slots ?? [];

  // Places left for a session of `span` consecutive parent slots from `time`,
  // or null if any of those half hours is closed.
  const spanCounts = (parentId, date, time, span) => {
    const timeline = slotsDoc(parentId, date);
    let t = time, capacity = Infinity, left = Infinity, hours = 0;
    for (let i = 0; i < span; i++) {
      const x = timeline.find((y) => Math.abs(y.time - t) < 1e-6);
      if (!x) return null;
      capacity = Math.min(capacity, x.available);
      left = Math.min(left, x.available - x.booked);
      hours += x.length ?? 0.5;
      t += x.length ?? 0.5;
    }
    return { capacity, booked: capacity - left, hours };
  };

  const isMembers = (id) => /^members/i.test(manifest(id)?.name ?? '');
  const rows = new Map();
  const add = (key, m, date, time, counts, hours, mid) => {
    if (rows.has(key)) return;
    const hh = Math.floor(time), mm = Math.round((time - hh) * 60);
    const clock = [hh, mm].map((n) => String(n).padStart(2, '0')).join(':');
    rows.set(key, session({
      id: key,
      start: fromLondon(date, hh, mm),
      durationMin: Math.round(hours * 60) || '',
      name: m.name,
      capacity: counts.capacity,
      booked: counts.booked,
      // The product's price is in pence, VAT included: the "Session" price the
      // booking page shows (members' and concession prices are in `discounts`).
      price: Number.isFinite(m.price) ? m.price / 100 : null,
      // `fromApp=1` is the flag Periode's own app sends. Without it the page
      // often opens with no time chosen.
      url: `${SITE}/booking/${merchantId}/${mid}/${date}/${clock}?fromApp=1`,
    }));
  };
  for (const groupId of groupIds) {
    if (!docs.has(`bookingManifestGroups/${groupId}`)) throw new Error(`booking group ${groupId} not loaded`);
    // Members-only products often share a parent with the public one; list
    // the public one first so shared slots get its name.
    const manifestIds = inGroup(groupId)
      .sort((a, b) => isMembers(a) - isMembers(b));
    for (const mid of manifestIds) {
      const m = manifest(mid);
      if (!m || m.archived || NOT_SAUNA.test(m.name)) continue;
      const parentId = m.parentProduct?.id;
      for (const date of dates) {
        if (!parentId) {
          // Standalone product: its own slots carry the counts.
          for (const s of slotsDoc(mid, date)) {
            add(`${mid}:${date}:${s.time}`, m, date, s.time, { capacity: s.available, booked: s.booked }, s.length ?? m.length, mid);
          }
          continue;
        }
        // slotDelta only means "extra half hours held" when the parent really is
        // a half-hour grid (Hackney Wick, weekends). Where the parent's slots are
        // whole 1–1.5h sessions (Stratford weekdays), each slot is one session.
        const parentSlots = slotsDoc(parentId, date);
        const grid = parentSlots.length > 0 && parentSlots.every((x) => (x.length ?? 0.5) === 0.5);
        const span = grid ? (m.parentProduct.slotDelta ?? 0) + 1 : 1;
        // Start times come from the parent's timeline only. The child's own
        // slots doc is often missing, and when present it can be stale: missing
        // times the booking page offers, or listing times it doesn't (Stratford's
        // weekday product on a Saturday). A start counts only if all the half
        // hours it needs are open.
        for (const { time } of parentSlots) {
          const counts = spanCounts(parentId, date, time, span);
          if (counts) add(`${parentId}:${date}:${time}`, m, date, time, counts, counts.hours, mid);
        }
      }
    }
  }
  return [...rows.values()];
}
