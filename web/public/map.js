import { $, esc, plural, money, hh, isoDay, fmt, get, loadVenues, starred, toggleStar, star, starButton, bookingUrl, track, landing } from './common.js';

const HOURS = Array.from({ length: 16 }, (_, i) => i + 6); // 06:00 to 21:00 starts
const phone = () => innerWidth < 900;
// /areas/<slug> shows one part of London.
const { region, where } = document.body.dataset;
// range: [first hour, last hour] of start times, or null for any time.
const S = { date: null, range: null, need: 1, sel: null, pick: null, list: false, venues: [], days: {}, dates: [], silent: new Set() };

// --- data -------------------------------------------------------------------
async function load() {
  S.dates = Array.from({ length: 7 }, (_, i) => isoDay(new Date(Date.now() + i * 864e5)));
  const [venues, ...days] = await Promise.all([loadVenues(), ...S.dates.map((d) => get(`/api/day?date=${d}`))]);
  S.venues = region ? venues.filter((v) => v.region === region) : venues;
  for (const d of days) {
    const by = (S.days[d.date] = {});
    for (const s of d.sessions) {
      if (/\bmembers\b|\bprivate (booking|hire)\b/i.test(s.name ?? '')) continue;
      (by[s.venue_id] ??= []).push({ ...s, at: Date.parse(s.start_utc), h: Number(s.start_local.slice(0, 2)), left: Math.max(0, s.capacity - s.booked) });
    }
  }
}
const open = (s) => s.left >= S.need;
const all = (id, date = S.date) => (S.days[date]?.[id] ?? []).filter((s) => s.at > Date.now());
const inRange = (s) => !S.range || (s.h >= S.range[0] && s.h <= S.range[1]);
const matching = (id, date = S.date) => all(id, date).filter(inRange);
const free = (id, date = S.date) => matching(id, date).filter(open);
const openVenues = () => S.venues.filter((v) => free(v.id).length);
const dayWord = (d = S.date) => (d === S.dates[0] ? 'today' : d === S.dates[1] ? 'tomorrow' : fmt(d, { weekday: 'long' }));
const rangeText = (r) => (r[0] === r[1] ? `${hh(r[0])} to ${hh(r[0] + 1)}` : `${hh(r[0])} to ${hh(r[1] + 1)}`);
const whenText = () => `${dayWord()}${S.range ? `, ${rangeText(S.range)}` : ''}`;
const venueById = (id) => S.venues.find((v) => v.id === id);

// --- when bar -----------------------------------------------------------------
function drawWhen() {
  const counts = HOURS.map((h) => S.venues.filter((v) => all(v.id).some((s) => s.h === h && open(s))).length);
  const most = Math.max(1, ...counts), old = $('.hours')?.scrollLeft;
  $('#when').innerHTML = `<div class="r1">
    <div class="days" role="group" aria-label="Day">${S.dates.map((d) => `<button data-day="${d}" aria-pressed="${d === S.date}" aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}"><span>${d === S.dates[0] ? 'Today' : fmt(d, { weekday: 'short' })}</span><b>${fmt(d, { day: 'numeric' })}</b></button>`).join('')}</div>
    <div class="people" role="group" aria-label="Group size"><button data-need="-1" aria-label="Fewer people" ${S.need === 1 ? 'disabled' : ''}>−</button><span>${S.need}<em> ${S.need === 1 ? 'person' : 'people'}</em><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5" r="3"/><path d="M2.5 14.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5z"/></svg></span><button data-need="1" aria-label="More people" ${S.need === 8 ? 'disabled' : ''}>+</button></div>
  </div>
  <div class="r2"><button class="any" data-any="1" aria-pressed="${!S.range}">Any time</button>
    <div class="hours" role="group" aria-label="Start time. Choose one hour, then another to make a range.">${HOURS.map((h, i) => {
      const on = S.range && h >= S.range[0] && h <= S.range[1];
      const edge = on ? `${h === S.range[0] ? ' a' : ''}${h === S.range[1] ? ' z' : ''}` : '';
      return `<button data-hour="${h}" class="${edge}${counts[i] ? '' : ' nil'}" aria-pressed="${Boolean(on)}" aria-label="${hh(h)}, ${plural(counts[i], 'sauna')} with space"><i style="height:${counts[i] ? 3 + Math.round((counts[i] / most) * 17) : 0}px"></i><span>${h}</span></button>`;
    }).join('')}</div></div>`;
  const box = $('.hours');
  if (old != null) box.scrollLeft = old;
  else if (box.scrollWidth > box.clientWidth) box.scrollLeft = $(`[data-hour="${HOURS[counts.findIndex(Boolean)] ?? 8}"]`, box).offsetLeft - box.offsetLeft;
}
// One tap picks an hour, a second extends it to a range, a third starts again.
function tapHour(h) {
  const r = S.range;
  if (!r || r[0] !== r[1]) S.range = [h, h];
  else if (r[0] === h) S.range = null;
  else S.range = [Math.min(r[0], h), Math.max(r[0], h)];
}

// --- card --------------------------------------------------------------------
function drawCard() {
  const el = $('#card'), v = S.sel && venueById(S.sel), top = $('.scroll', el)?.scrollTop ?? 0, was = el.dataset.for;
  el.dataset.for = v?.id ?? '';
  el.innerHTML = v ? venueCard(v) : listCard();
  if (was === el.dataset.for && $('.scroll', el)) $('.scroll', el).scrollTop = top;
}
function listCard() {
  const vs = openVenues().map((v) => ({ v, f: free(v.id) })).sort((a, b) => starred(b.v.id) - starred(a.v.id) || a.f[0].at - b.f[0].at || b.f.length - a.f.length);
  const head = `<div class="ch"><div><h1>${vs.length ? `${plural(vs.length, 'sauna')} with space` : 'No saunas with space'}</h1><p>${region ? `${esc(where)}, ${dayWord()}` : dayWord().replace(/^./, (c) => c.toUpperCase())}${S.range ? `, starting ${rangeText(S.range)}` : ''}${S.need > 1 ? `, for ${S.need}` : ''}${S.range && S.range[0] === S.range[1] ? '<br>Pick a second hour to widen the range.' : ''}${region ? '<br><a href="/">See all of London</a>' : ''}</p></div>${phone() && vs.length ? `<button class="soft" data-list="1" aria-expanded="${S.list}">${S.list ? 'Hide list' : 'Show list'}</button>` : ''}</div>`;
  if (!vs.length) return `${head}<p class="note">${S.range ? 'Try another hour, or <button class="link" data-any="1">look at any time</button>.' : 'Try another day.'}</p>`;
  if (phone() && !S.list) return head;
  return `${head}<div class="scroll list">${vs.map(({ v, f }) => {
    const p = f.map((s) => s.price).filter((x) => x > 0);
    return `<button data-sel="${v.id}"><span><b>${esc(v.name)} ${star(v)}</b><small>${f[0].start_local}${f.length > 1 ? ` and ${f.length - 1} more` : ''}</small></span><span class="p">${p.length ? `${new Set(p).size > 1 ? 'from ' : ''}${money(Math.min(...p))}` : ''}</span></button>`;
  }).join('')}</div>`;
}
function venueCard(v) {
  const day = all(v.id), show = matching(v.id), hidden = day.length - show.length;
  if (!show.some((s) => s.session_id === S.pick && open(s))) S.pick = null;
  const cur = show.find((s) => s.session_id === S.pick);
  const next = S.dates.find((d) => d > S.date && all(v.id, d).some(open));
  const jump = next ? ` <button class="link" data-day="${next}" data-any="1">Next space ${fmt(next, { weekday: 'short', day: 'numeric', month: 'short' })}</button>` : '';
  const body = !v.last_ok && !day.length ? '<p class="note">This sauna couldn\'t be checked just now. Its own site will have the times.</p>'
    : !day.length ? `<p class="note">No sessions ${dayWord()}.${jump}</p>`
    : !show.length ? `<p class="note">Nothing starts ${whenText().replace(/, /, ' between ').replace(' to ', ' and ')}.</p>`
    : `<div class="rows" role="group" aria-label="Session times">${show.map((s) => {
      const pct = Math.min(100, (s.left / s.capacity) * 100), low = open(s) && (s.left <= 3 || pct < 20);
      return `<button class="row${low ? ' low' : ''}" data-pick="${esc(s.session_id)}" aria-pressed="${s === cur}" ${open(s) ? '' : 'disabled'} title="${esc(s.name)}"><b>${s.start_local}</b><span class="bar"><i style="width:${pct}%"></i></span><span>${s.left ? `${s.left} left` : 'Full'}</span><span class="p">${money(s.price)}</span></button>`;
    }).join('')}</div>`;
  return `<div class="ch"><div><h1>${esc(v.name)}${starButton(v)}</h1><p>${esc(v.address)}</p></div><button class="x" data-close="1" aria-label="Back to all saunas"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg></button></div>
    <div class="scroll">${S.silent.has(v.id) && day.length ? '<p class="warn">This sauna\'s calendar has shown no bookings for weeks, so its spaces may be wrong.</p>' : ''}${body}${hidden ? `<button class="link all" data-any="1">Show all ${day.length} times ${dayWord()}</button>` : ''}</div>
    <div class="cf"><a class="btn" href="${esc(bookingUrl(v.url, cur ? 'session' : 'venue'))}" data-book="${v.id}" data-kind="${cur ? 'session' : 'venue'}" target="_blank" rel="noopener">${cur ? `Book ${cur.start_local}${cur.price ? `, ${money(cur.price)}` : ''}` : 'Go to booking site'}</a>
    <p>${cur ? `Opens their site. Choose ${dayWord()}, ${cur.start_local} there.` : `<a href="/saunas#${v.id}">See when it's usually busy</a>`}</p></div>`;
}

// --- map ----------------------------------------------------------------------
let map;
const marks = new Map();
const pad = () => (phone() ? { top: 190, bottom: S.sel ? Math.round(innerHeight * 0.46) : 120, left: 30, right: 30 } : { top: 150, bottom: 40, left: 420, right: 70 });
const around = (vs) => { const x = vs.map((v) => v.lng), y = vs.map((v) => v.lat); return [[Math.min(...x) - 0.004, Math.min(...y) - 0.003], [Math.max(...x) + 0.004, Math.max(...y) + 0.003]]; };
async function initMap() {
  const style = await get('https://tiles.openfreemap.org/styles/positron');
  const land = '#f1f1f1', water = '#d9dcde', park = '#e9ebe7';
  style.layers = style.layers.filter((l) => !['building', 'poi', 'housenumber', 'aerodrome_label'].includes(l['source-layer']) && !/shield/.test(l.id));
  for (const l of style.layers) {
    const src = l['source-layer'];
    if (l.type === 'background') l.paint['background-color'] = land;
    if (src === 'water' && l.type === 'fill') l.paint['fill-color'] = water;
    if (src === 'waterway' && l.type === 'line') l.paint['line-color'] = water;
    if ((src === 'park' || src === 'landcover') && l.type === 'fill') { l.paint['fill-color'] = park; l.paint['fill-opacity'] = 1; }
    if (src === 'landuse' && l.type === 'fill') l.paint['fill-color'] = land;
    // Place names sit behind the sauna names, so keep them quiet.
    if (l.type === 'symbol' && src === 'place') l.paint['text-color'] = '#8b8f92';
  }
  map = new maplibregl.Map({ container: 'map', style, attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false, bounds: region && S.venues.length ? around(S.venues) : phone() ? [[-0.125, 51.462], [0.005, 51.555]] : [[-0.16, 51.447], [0.02, 51.592]], fitBoundsOptions: { padding: pad(), maxZoom: 13.5 } });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  map.on('move', tidy);
  map.on('error', (e) => console.warn('map', e.error?.message));
}
function drawPins() {
  if (!map) return;
  for (const v of S.venues) {
    if (!marks.has(v.id)) {
      const el = document.createElement('button');
      el.className = 'mk'; el.dataset.sel = v.id;
      el.innerHTML = `<span class="dot"></span><span class="pin">${esc(v.name)}</span>`;
      marks.set(v.id, new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([v.lng, v.lat]).addTo(map));
    }
    const el = marks.get(v.id).getElement(), n = free(v.id).length;
    el.classList.toggle('none', !n);
    el.classList.toggle('on', v.id === S.sel);
    el.setAttribute('aria-label', `${v.name}, ${n ? 'has space' : 'no space'} ${whenText()}`);
    el.setAttribute('aria-pressed', v.id === S.sel);
    el.dataset.rank = (v.id === S.sel ? 1e6 : 0) + (starred(v.id) ? 1e4 : 0) + (n ? 1e3 + n : 0);
  }
  tidy();
}
// Names never overlap: when two would, the sauna with more space keeps its name
// and the other shows as a dot until you zoom in or point at it.
function tidy() {
  const list = [...marks.values()].map((m) => ({ el: m.getElement(), p: map.project(m.getLngLat()) })).sort((a, b) => b.el.dataset.rank - a.el.dataset.rank);
  const kept = [];
  for (const { el, p } of list) {
    const w = el.lastChild.offsetWidth / 2 + 3, h = 17;
    const small = kept.some((k) => Math.abs(k.x - p.x) < k.w + w && Math.abs(k.y - p.y) < k.h + h);
    el.classList.toggle('small', small);
    el.style.zIndex = el.classList.contains('on') ? 9 : small ? 2 : 3;
    kept.push({ x: p.x, y: p.y, w: small ? 8 : w, h: small ? 8 : h });
  }
}
// Only move the map if the chosen sauna is hidden behind a panel or off screen.
function reveal(id) {
  const v = venueById(id);
  if (!map || !v) return;
  const p = map.project([v.lng, v.lat]), b = pad();
  if (p.x > b.left && p.x < innerWidth - b.right && p.y > b.top && p.y < innerHeight - b.bottom) return;
  map.easeTo({ center: [v.lng, v.lat], padding: b, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450 });
}

// --- events ---------------------------------------------------------------------
function draw() {
  const f = document.activeElement, key = f?.closest?.('#when, #card') && Object.entries(f.dataset)[0];
  drawWhen(); drawCard(); drawPins();
  if (key && !document.contains(f)) $(`#when [data-${key[0]}="${CSS.escape(key[1])}"], #card [data-${key[0]}="${CSS.escape(key[1])}"]`)?.focus({ preventScroll: true });
}
function select(id, via) {
  S.sel = S.sel === id ? null : id; S.pick = null;
  if (S.sel) track('venue_open', id, via);
  history.replaceState(null, '', S.sel ? `#${S.sel}` : location.pathname);
  draw();
  if (S.sel) reveal(S.sel);
}
document.addEventListener('click', (e) => {
  const out = e.target.closest('[data-book]');
  if (out) return track('book_click', out.dataset.book, out.dataset.kind);
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.sel) return select(d.sel, b.classList.contains('mk') ? 'map' : 'list');
  if (d.close) return select(S.sel);
  if (d.star) toggleStar(d.star);
  if (d.any) S.range = null;
  if (d.day) { S.date = d.day; S.pick = null; track('filter', null, `day=+${S.dates.indexOf(d.day)}`); }
  if (d.need) S.need = Math.min(8, Math.max(1, S.need + Number(d.need)));
  if (d.need) track('filter', null, `people=${S.need}`);
  if (d.hour) { tapHour(Number(d.hour)); track('filter', null, `time=${S.range ? S.range.join('-') : 'any'}`); }
  if (d.pick) S.pick = S.pick === d.pick ? null : d.pick;
  if (d.list) S.list = !S.list;
  if (Object.keys(d).length) draw();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.sel) select(S.sel); });
document.addEventListener('pointerover', (e) => {
  const id = e.pointerType === 'mouse' && e.target.closest?.('[data-sel]')?.dataset.sel;
  for (const [vid, m] of marks) m.getElement().classList.toggle('hot', vid === id);
});

track('pageview');
try {
  await load();
  S.date = S.dates.find((d) => S.venues.filter((v) => all(v.id, d).some(open)).length >= Math.min(5, S.venues.length / 3)) ?? S.dates[0];
  // /#<id>, or /?sauna=<id> from older links.
  const want = location.hash.slice(1) || landing.get('sauna');
  if (venueById(want)) S.sel = want;
  draw();
  get('/api/history').then((h) => { S.silent = new Set(Object.keys(h.venues).filter((k) => h.venues[k].silent)); drawCard(); }).catch(() => {});
  await initMap(); drawPins(); document.fonts.ready.then(tidy);
  if (S.sel) reveal(S.sel);
  // Saunas are rechecked every 15 minutes. Refresh a page left open, or come back to.
  let at = Date.now();
  const fresh = () => { if (!document.hidden && Date.now() - at > 9 * 60e3) { at = Date.now(); load().then(draw).catch(() => {}); } };
  setInterval(fresh, 60e3); document.addEventListener('visibilitychange', fresh);
} catch (e) {
  console.warn(e);
  if (!S.venues.length) $('#card').innerHTML = '<p class="note">The saunas couldn\'t be loaded. Reload the page to try again.</p>';
}
