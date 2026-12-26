// Hotdrop (hotdropsauna.uk), which runs its own booking site. The endpoint
// behind its timetable returns four rolling weeks, one per request, with
// `placesLeft` for each session. No auth needed.

import { fromLondon, getJson, session } from '../lib.mjs';

const CAPACITY = 24; // "Room for 24" on their About page; the API gives only places left
const CREDIT_GBP = 11; // pay as you go

export async function scrape(_config, { dates }) {
  const want = new Set(dates);
  const out = [];
  for (let week = 0, weeks = 1; week < weeks; week++) {
    const body = await getJson(`https://hotdropsauna.uk/api/book/week?week=${week}`);
    weeks = body.weeks;
    for (const { date, slots } of body.days) {
      if (!want.has(date)) continue;
      for (const s of slots) {
        // `locked` sessions haven't opened to the public yet.
        if (s.closed || s.locked || s.membersOnly) continue;
        const capacity = Math.max(CAPACITY, s.placesLeft);
        out.push(session({
          id: s.id,
          start: fromLondon(date, ...s.time.split(':').map(Number)),
          durationMin: s.minutes,
          name: s.special?.title ?? 'Sauna & cold plunge',
          capacity,
          booked: capacity - s.placesLeft,
          price: s.special?.ticketed ? s.special.fromPriceMinor / 100 : s.credits * CREDIT_GBP,
          url: `https://hotdropsauna.uk/book?session=${encodeURIComponent(s.id)}`,
        }));
      }
    }
    if (body.days.at(-1)?.date >= dates.at(-1)) break;
  }
  return out;
}
