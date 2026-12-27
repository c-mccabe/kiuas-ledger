// bsport (Revitalise Urban Spa). The booking widget reads a public API that
// lists every class ("offer") with `effectif` (capacity) and
// `validated_booking_count`. No auth needed. Find a studio's company id in its
// widget embed: BsportWidget.mount({ companyId: … }).
//
// config: { company, include?: regex source matched against the class name }

import { getJson, session } from '../lib.mjs';

export async function scrape({ company, include }, { dates }) {
  const keep = include ? new RegExp(include, 'i') : null;
  const out = [];
  const q = new URLSearchParams({ company, min_date: dates[0], max_date: dates.at(-1), page_size: '200' });
  for (let page = 1, reads = 0; page && reads < 20; reads++) {
    q.set('page', String(page));
    const d = await getJson(`https://api.production.bsport.io/book/v1/offer/?${q}`);
    for (const o of d.results) {
      const name = o.name_override || o.activity_name;
      // A cancelled class stays listed, with `available` off.
      if (!o.effectif || o.manager_only || (o.available === false && !o.full) || (keep && !keep.test(name))) continue;
      out.push(session({
        id: String(o.id),
        start: new Date(o.date_start),
        durationMin: o.duration_minute,
        name,
        capacity: o.effectif,
        booked: o.validated_booking_count,
      }));
    }
    page = d.next_page; // a page number, or null on the last page
  }
  return out;
}
