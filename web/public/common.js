// Data and helpers shared by the map and the Saunas page.
const TZ = 'Europe/London';
export const $ = (q, el = document) => el.querySelector(q);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const money = (p) => (p > 0 ? `£${Number.isInteger(p) ? p : p.toFixed(2)}` : '');
export const hh = (h) => `${String(h).padStart(2, '0')}:00`;
export const isoDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
export const fmt = (iso, o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o }).format(new Date(`${iso}T12:00:00Z`));
export const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} returned ${r.status}`); return r.json(); };

export const loadVenues = async () => (await get('/api/venues?lite')).venues.map((v) => ({ ...v, area: v.site }));

// Starred saunas, kept on this device only.
let stars = [];
try { stars = JSON.parse(localStorage.getItem('stars')) ?? []; } catch {}
export const starred = (id) => stars.includes(id);
export function toggleStar(id) {
  stars = starred(id) ? stars.filter((x) => x !== id) : [...stars, id];
  try { localStorage.setItem('stars', JSON.stringify(stars)); } catch {}
}
const STAR = '<svg class="star" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.7L10 14.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/></svg>';
export const star = (v) => (starred(v.id) ? `${STAR}<span class="sr">Starred</span>` : '');
export const starButton = (v) => `<button class="fav" data-star="${v.id}" aria-pressed="${starred(v.id)}" aria-label="Star ${esc(v.name)}" title="${starred(v.id) ? 'Remove star' : 'Star this sauna to keep it at the top'}">${STAR}</button>`;

// Every outbound booking link carries UTM tags so saunas can see the traffic we send.
export function bookingUrl(url, content) {
  try {
    const u = new URL(url);
    for (const [k, v] of Object.entries({ utm_source: 'saunafinder', utm_medium: 'referral', utm_campaign: 'sauna_finder', utm_content: content })) u.searchParams.set(k, v);
    return u.toString();
  } catch { return url; }
}

// Cookieless usage counting: one small beacon per event, see /api/e.
export const landing = new URLSearchParams(location.search);
export function track(t, v, d) {
  const body = JSON.stringify({ t, v, d, p: location.pathname, r: document.referrer, u: landing.get('utm_source') ?? landing.get('ref'), um: landing.get('utm_medium') ?? undefined, uc: landing.get('utm_campaign') ?? undefined, ux: landing.get('utm_content') ?? undefined });
  try { if (!navigator.sendBeacon?.('/api/e', body)) fetch('/api/e', { method: 'POST', body, keepalive: true }); } catch {}
}
