import { $, esc, plural, money, hh, isoDay, fmt, get, loadVenues, starred, toggleStar, star, starButton, bookingUrl, track, landing } from './common.js';

const HOURS = Array.from({ length: 16 }, (_, i) => i + 6); // 06:00 to 21:00 starts
const phone = () => innerWidth < 900;
// /areas/<slug> shows one part of London.
const { region, where } = document.body.dataset;
const S = { date: null, need: 1, sel: null, pick: null, venues: [], days: {}, dates: [], silent: new Set() };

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
const free = (id, date = S.date) => all(id, date).filter(open);
const dayWord = (d = S.date) => (d === S.dates[0] ? 'today' : d === S.dates[1] ? 'tomorrow' : fmt(d, { weekday: 'long' }));
const venueById = (id) => S.venues.find((v) => v.id === id);

// --- when bar -----------------------------------------------------------------
function drawWhen() {
  const counts = HOURS.map((h) => S.venues.filter((v) => free(v.id).some((s) => s.h === h)).length);
  const most = Math.max(1, ...counts), best = counts.indexOf(most);
  $('#when').innerHTML = `<div class="r1">
    <div class="days" role="group" aria-label="Day">${S.dates.map((d) => `<button data-day="${d}" aria-pressed="${d === S.date}" aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}"><span>${d === S.dates[0] ? 'Today' : fmt(d, { weekday: 'short' })}</span><b>${fmt(d, { day: 'numeric' })}</b></button>`).join('')}</div>
    <div class="people" role="group" aria-label="Group size"><button data-need="-1" aria-label="Fewer people" ${S.need === 1 ? 'disabled' : ''}>−</button><span>${S.need}<em> ${S.need === 1 ? 'person' : 'people'}</em><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5" r="3"/><path d="M2.5 14.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5z"/></svg></span><button data-need="1" aria-label="More people" ${S.need === 8 ? 'disabled' : ''}>+</button></div>
  </div>
  <div class="r2"><p>Saunas with <span>space, by hour</span></p>
    <div class="hours" role="img" aria-label="${best < 0 ? `No saunas with space ${dayWord()}` : `Saunas with space ${dayWord()} by start hour. Most at ${hh(HOURS[best])}, with ${most}.`}">${HOURS.map((h, i) => `<span class="${counts[i] ? '' : 'nil'}" title="${hh(h)}, ${plural(counts[i], 'sauna')} with space"><i style="height:${counts[i] ? 3 + Math.round((counts[i] / most) * 17) : 0}px"></i>${h}</span>`).join('')}</div></div>`;
}

// --- card --------------------------------------------------------------------
const tops = {};
function drawCard() {
  if (drag?.on) { redraw = true; return; } // a redraw would drop the finger's target
  const el = $('#card'), v = S.sel && venueById(S.sel), now = `${v?.id ?? ''} ${S.date}`, was = el.dataset.for;
  if (was) tops[was] = $('.scroll', el)?.scrollTop ?? 0;
  el.dataset.for = now;
  el.innerHTML = (v ? venueCard(v) : listCard()) + `<button class="grab" data-grab="1" aria-expanded="${snap !== 'low'}" aria-label="${v ? 'Session times' : 'List of saunas'}"></button>`;
  place();
  const box = $('.scroll', el);
  if (!box) return;
  // Redraws keep their place, and closing a sauna goes back to where the list was.
  if (was === now || !v) box.scrollTop = tops[now] ?? 0;
}
// Every sauna open that day: those with space, then the full ones. Choosing one shows its times.
function listCard() {
  const rows = S.venues.map((v) => ({ v, day: all(v.id), f: free(v.id) })).filter((x) => x.day.length)
    .sort((a, b) => Boolean(b.f.length) - Boolean(a.f.length) || starred(b.v.id) - starred(a.v.id) || (a.f[0] ?? a.day[0]).at - (b.f[0] ?? b.day[0]).at || b.f.length - a.f.length);
  const n = rows.filter((x) => x.f.length).length;
  const head = `<div class="ch"><div><h1>${n ? `${plural(n, 'sauna')} with space` : 'No saunas with space'}</h1><p>${region ? `${esc(where)}, ${dayWord()}` : dayWord().replace(/^./, (c) => c.toUpperCase())}${S.need > 1 ? `, for ${S.need}` : ''}${region ? '<br><a href="/">See all of London</a>' : ''}</p></div></div>`;
  if (!rows.length) return `${head}<p class="note">Try another day.</p>`;
  return `${head}<div class="scroll list">${rows.map(({ v, f }) => {
    const p = f.map((s) => s.price).filter((x) => x > 0);
    return `<button data-sel="${v.id}"${f.length ? '' : ' class="gone"'}><span><b>${esc(v.name)} ${star(v)}</b><small>${f.length ? `${f[0].start_local}${f.length > 1 ? ` and ${f.length - 1} more` : ''}` : 'Full'}</small></span><span class="p">${p.length ? `${new Set(p).size > 1 ? 'from ' : ''}${money(Math.min(...p))}` : ''}</span></button>`;
  }).join('')}</div>`;
}
function venueCard(v) {
  const day = all(v.id);
  if (!day.some((s) => s.session_id === S.pick && open(s))) S.pick = null;
  const cur = day.find((s) => s.session_id === S.pick);
  const next = S.dates.find((d) => d > S.date && all(v.id, d).some(open));
  const jump = next ? ` <button class="link" data-day="${next}">Next space ${fmt(next, { weekday: 'short', day: 'numeric', month: 'short' })}</button>` : '';
  const body = !v.last_ok && !day.length ? '<p class="note">This sauna couldn\'t be checked just now. Its own site will have the times.</p>'
    : !day.length ? `<p class="note">No sessions ${dayWord()}.${jump}</p>`
    : `<div class="rows" role="group" aria-label="Session times">${day.map((s) => {
      const pct = Math.min(100, (s.left / s.capacity) * 100), low = open(s) && (s.left <= 3 || pct < 20);
      return `<button class="row${low ? ' low' : ''}" data-pick="${esc(s.session_id)}" aria-pressed="${s === cur}" ${open(s) ? '' : 'disabled'} title="${esc(s.name)}"><b>${s.start_local}</b><span class="bar"><i style="width:${pct}%"></i></span><span>${s.left ? `${s.left} left` : 'Full'}</span><span class="p">${money(s.price)}</span></button>`;
    }).join('')}</div>`;
  return `<div class="ch"><div><h1>${esc(v.name)}${starButton(v)}</h1><p>${esc(v.address)}</p></div><button class="x" data-close="1" aria-label="Back to all saunas"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg></button></div>
    <div class="scroll">${S.silent.has(v.id) && day.length ? '<p class="warn">This sauna\'s calendar has shown no bookings for weeks, so its spaces may be wrong.</p>' : ''}${body}</div>
    <div class="cf"><a class="btn" href="${esc(bookingUrl(cur?.book_url ?? v.url, cur ? 'session' : 'venue'))}" data-book="${v.id}" data-kind="${cur ? 'session' : 'venue'}" target="_blank" rel="noopener">${cur ? `Book ${cur.start_local}${cur.price ? `, ${money(cur.price)}` : ''}` : 'Go to booking site'}</a>
    <p>${cur ? `Opens their site. ${cur.book_url ? 'Check it shows' : 'Choose'} ${dayWord()}, ${cur.start_local}${cur.book_url ? '' : ' there'}.` : `<a href="/saunas#${v.id}">See when it's usually busy</a>`}</p></div>`;
}

// --- sheet (phones) -------------------------------------------------------------
// On phones the card is a sheet, as in the iPhone app: drag it, or tap its heading.
// Low shows only the heading, full reaches up to the day bar.
let snap = 'low', before = 'low', drag = null, redraw = false;
function heights() {
  const card = $('#card'), head = $('.ch', card);
  const room = $('#map').getBoundingClientRect().bottom - $('#when').getBoundingClientRect().bottom - 8;
  const low = head ? head.offsetTop + head.offsetHeight + parseFloat(getComputedStyle(card).paddingBottom) : 0;
  return { low, mid: Math.max(low, Math.min(room, Math.max(300, room * 0.56))), full: Math.max(low, room) };
}
function place() {
  const el = $('#card');
  if (!phone() || !$('.ch', el)) { el.style.height = ''; return; }
  const h = heights();
  el.dataset.snap = snap;
  el.style.height = `${h[snap]}px`;
  document.body.style.setProperty('--low', `${h.low}px`);
  $('.grab', el)?.setAttribute('aria-expanded', snap !== 'low');
}
function setSnap(to) { snap = to; place(); }

const card = $('#card');
card.addEventListener('touchstart', (e) => {
  if (drag?.on) return;
  drag = null;
  if (!phone() || e.touches.length > 1 || !$('.grab', card)) return;
  // Fully up, the list scrolls, and only a pull down from its top moves the sheet.
  const box = snap === 'full' && e.target.closest('.scroll');
  if (box && box.scrollTop > 0) return;
  const { clientX: x, clientY: y } = e.touches[0];
  drag = { box, x, y, lastY: y, lastT: e.timeStamp, speed: 0, from: card.offsetHeight, h: heights(), on: false, held: false };
}, { passive: true });
card.addEventListener('touchmove', (e) => {
  if (!drag) return;
  const { clientX: x, clientY: y } = e.touches[0], dy = y - drag.y;
  if (!drag.on) {
    if (drag.box && (dy < 0 || !e.cancelable)) { drag = null; return; }
    // The browser starts scrolling unless the first move is stopped.
    if (drag.box && dy > 0) { e.preventDefault(); drag.held = true; }
    if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(x - drag.x)) return;
    drag.on = true; drag.y += Math.sign(dy) * 6;
    card.classList.add('drag');
  }
  if (e.cancelable) e.preventDefault();
  const dt = e.timeStamp - drag.lastT;
  if (dt > 0) drag.speed = 0.6 * ((y - drag.lastY) / dt) + 0.4 * drag.speed;
  drag.lastY = y; drag.lastT = e.timeStamp;
  card.style.height = `${Math.min(drag.h.full, Math.max(drag.h.low, drag.from - (y - drag.y)))}px`;
}, { passive: false });
function drop(e) {
  const d = drag;
  drag = null;
  if (!d) return;
  if (!d.on) {
    // A tap that wobbled: its click was stopped along with the scroll.
    if (d.held && e.type === 'touchend') { e.preventDefault(); e.target.closest('button, a')?.click(); }
    return;
  }
  if (e.cancelable) e.preventDefault();
  card.classList.remove('drag');
  // A flick carries on; a finger that stopped first doesn't.
  const speed = e.timeStamp - d.lastT > 80 ? 0 : d.speed, end = d.from - (d.lastY - d.y) - speed * 180;
  setSnap(['low', 'mid', 'full'].reduce((a, b) => (Math.abs(d.h[b] - end) < Math.abs(d.h[a] - end) ? b : a)));
  if (redraw) { redraw = false; drawCard(); }
}
card.addEventListener('touchend', drop, { passive: false });
card.addEventListener('touchcancel', drop);
addEventListener('resize', place);

// --- map ----------------------------------------------------------------------
let map;
const marks = new Map();
const pad = (at = snap === 'full' ? 'mid' : snap) => (phone() ? { top: 190, bottom: Math.round(heights()[at]) + 30, left: 30, right: 30 } : { top: 150, bottom: 40, left: 420, right: 70 });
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
  map = new maplibregl.Map({ container: 'map', style, attributionControl: { compact: false }, dragRotate: false, pitchWithRotate: false, bounds: region && S.venues.length ? around(S.venues) : phone() ? [[-0.125, 51.462], [0.005, 51.555]] : [[-0.16, 51.447], [0.02, 51.592]], fitBoundsOptions: { padding: pad('low'), maxZoom: 13.5 } });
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
    el.setAttribute('aria-label', `${v.name}, ${n ? 'has space' : 'no space'} ${dayWord()}`);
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
  const had = S.sel;
  S.sel = had === id ? null : id; S.pick = null;
  // A sauna needs room for its times. Closing it puts the sheet back where it was.
  if (S.sel && !had) before = snap;
  if (!S.sel) snap = before; else if (snap === 'low') snap = 'mid';
  if (S.sel) track('venue_open', id, via);
  history.replaceState(null, '', S.sel ? `#${S.sel}` : location.pathname);
  draw();
  if (S.sel) reveal(S.sel);
}
document.addEventListener('click', (e) => {
  const out = e.target.closest('[data-book]');
  if (out) return track('book_click', out.dataset.book, out.dataset.kind);
  const b = e.target.closest('button');
  if (phone() && (b?.dataset.grab || (!b && e.target.closest('#card .ch') && !e.target.closest('a')))) return setSnap(snap === 'low' ? 'mid' : 'low');
  if (!b) return;
  const d = b.dataset;
  if (d.sel) return select(d.sel, b.classList.contains('mk') ? 'map' : 'list');
  if (d.close) return select(S.sel);
  if (d.star) toggleStar(d.star);
  if (d.day) { S.date = d.day; S.pick = null; track('filter', null, `day=+${S.dates.indexOf(d.day)}`); }
  if (d.need) S.need = Math.min(8, Math.max(1, S.need + Number(d.need)));
  if (d.need) track('filter', null, `people=${S.need}`);
  if (d.pick) S.pick = S.pick === d.pick ? null : d.pick;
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
  if (venueById(want)) { S.sel = want; snap = 'mid'; track('venue_open', want, 'link'); }
  draw();
  get('/api/history').then((h) => { S.silent = new Set(Object.keys(h.venues).filter((k) => h.venues[k].silent)); drawCard(); }).catch(() => {});
  await initMap(); drawPins(); document.fonts.ready.then(() => { place(); tidy(); });
  if (S.sel) reveal(S.sel);
  // Saunas are rechecked every 15 minutes. Refresh a page left open, or come back to.
  let at = Date.now();
  const fresh = () => { if (!document.hidden && Date.now() - at > 9 * 60e3) { at = Date.now(); load().then(draw).catch(() => {}); } };
  setInterval(fresh, 60e3); document.addEventListener('visibilitychange', fresh);
} catch (e) {
  console.warn(e);
  if (!S.venues.length) $('#card').innerHTML = '<p class="note">The saunas couldn\'t be loaded. Reload the page to try again.</p>';
}
