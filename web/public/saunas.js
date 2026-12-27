import { $, esc, plural, hh, fmt, get, loadVenues, starred, toggleStar, star, starButton, track } from './common.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const pct = (x) => `${Math.round(x * 100)}%`;
const MIN = 20; // sessions needed before an average means much
const S = { sel: null, sort: 'busy', venues: [], h: null };

const hist = (v) => { const o = S.h.venues[v.id]; return o && o.sessions >= MIN ? o : null; };
// Average share booked for a day and hour, ignoring slots seen only once or twice.
const slots = (o) => o.cells.filter((c) => c[4] >= 3);
const best = (o, dir) => slots(o).reduce((a, c) => (!a || dir * (c[2] - a[2]) > 0 ? c : a), null);
const slot = (c) => `${DAYS[c[0]]} ${hh(c[1])}`;
const ended = (o) => Date.parse(S.h.to) - Date.parse(o.to) > 14 * 864e5;

function spark(o) {
  return `<span class="spark" aria-hidden="true">${o.weeks.slice(-12).map((w) => `<i class="${w ? '' : 'gap'}" style="height:${w ? Math.max(6, w[0] * 100) : 6}%"></i>`).join('')}</span>`;
}
function drawList() {
  const val = (v) => { const o = hist(v); return !o || o.silent ? null : o.fill; };
  const by = { busy: (a, b) => val(b) - val(a), quiet: (a, b) => val(a) - val(b), name: () => 0 }[S.sort];
  const vs = [...S.venues].sort((a, b) => (S.sort !== 'name' && (val(a) == null) - (val(b) == null)) || (val(a) != null && by(a, b)) || a.name.localeCompare(b.name));
  $('#rows').innerHTML = `<div class="lh"><h1>Saunas</h1><label class="pickwrap"><span class="sr">Sort by</span><select id="sort"><option value="busy">Busiest first</option><option value="quiet">Quietest first</option><option value="name">A to Z</option></select></label></div>
    <p class="sub">Share of places booked by the time sessions start, and how that has moved each week since ${fmt(S.h.from, { day: 'numeric', month: 'long' })}.</p>
    <div class="rowsv">${vs.map((v) => { const o = hist(v); return `<a href="#${v.id}" ${v.id === S.sel ? 'aria-current="true"' : ''}><span class="nm"><b>${esc(v.name)} ${star(v)}</b>${v.name.endsWith(v.area) ? '' : `<small>${esc(v.area)}</small>`}</span>${o && !o.silent ? `${spark(o)}<span class="big">${pct(o.fill)}</span>` : '<span class="na">Not enough data</span>'}</a>`; }).join('')}</div>`;
  $('#sort').value = S.sort;
}

function trend(o) {
  const last = o.weeks.length - 1, step = Math.ceil(o.weeks.length / 6);
  const label = (i) => fmt(S.h.weeks[i], { day: 'numeric', month: 'short' });
  return `<div class="trend" style="--n:${o.weeks.length}"><div class="grid" aria-hidden="true"><span style="bottom:100%">100%</span><span style="bottom:50%">50%</span><span style="bottom:0">0%</span></div>
    <div class="cols">${o.weeks.map((w, i) => (w
      ? `<button class="col" data-tip="${pct(w[0])} booked|Week of ${label(i)}${i === last ? ', so far' : ''}|About ${Math.round(w[1])} people a session, ${plural(w[2], 'session')}" aria-label="Week of ${label(i)}: ${pct(w[0])} booked"><i style="height:${Math.max(1, w[0] * 100)}%"></i></button>`
      : `<span class="col miss" title="No data"></span>`)).join('')}</div>
    <div class="ticks" aria-hidden="true">${o.weeks.map((_, i) => `<span>${i % step ? '' : label(i)}</span>`).join('')}</div></div>`;
}
function heat(o) {
  const hs = [...new Set(o.cells.map((c) => c[1]))].sort((a, b) => a - b), at = new Map(o.cells.map((c) => [`${c[0]}|${c[1]}`, c]));
  const lo = hs[0], hours = Array.from({ length: hs.at(-1) - lo + 1 }, (_, i) => lo + i);
  return `<div class="heat" style="--n:${hours.length}"><span></span>${hours.map((h) => `<span class="hl">${h}</span>`).join('')}${DAYS.map((d, i) => `<span class="dl">${d.slice(0, 3)}</span>${hours.map((h) => {
    const c = at.get(`${i}|${h}`);
    return c ? `<button class="c l${Math.min(4, Math.floor(c[2] * 5))}" data-tip="${pct(c[2])} booked|${d} ${hh(h)}|About ${Math.round(c[3])} people, from ${plural(c[4], 'session')}" aria-label="${d} ${hh(h)}: ${pct(c[2])} booked"></button>` : '<span class="c"></span>';
  }).join('')}`).join('')}</div>
  <p class="key" aria-hidden="true">Empty ${[0, 1, 2, 3, 4].map((l) => `<i class="l${l}"></i>`).join('')} Full</p>`;
}
function drawDetail() {
  const v = S.venues.find((x) => x.id === S.sel), o = v && hist(v);
  document.body.classList.toggle('has', Boolean(v));
  if (!v) { $('#detail').innerHTML = ''; return; }
  const head = `<a class="back" href="#">All saunas</a><div class="dh"><div><h2>${esc(v.name)}${starButton(v)}</h2><p>${esc(v.address)}. <a href="/saunas/${v.slug}">Prices and this week's times</a></p></div><a class="btn" href="/#${v.id}">See times</a></div>`;
  if (!o || o.silent) {
    $('#detail').innerHTML = `${head}<p class="warn">${o ? `This sauna's calendar has listed sessions but shown no bookings for weeks. That could be how its site works now, so there's no fair average to show.` : `There aren't enough past sessions here yet to show an average.`}</p>`;
    return;
  }
  const hi = best(o, 1), lo = best(o, -1);
  $('#detail').innerHTML = `${head}
    ${ended(o) ? `<p class="warn">These averages stop at ${fmt(o.to, { day: 'numeric', month: 'long' })}. Its sessions couldn't be read after that, or none were running.</p>` : ''}
    <dl class="facts"><div><dt>Usually booked</dt><dd>${pct(o.fill)}</dd><dd class="s">About ${Math.round(o.people)} people a session</dd></div>
    ${hi && lo ? `<div><dt>Busiest</dt><dd>${slot(hi)}</dd><dd class="s">${pct(hi[2])} booked</dd></div><div><dt>Quietest</dt><dd>${slot(lo)}</dd><dd class="s">${pct(lo[2])} booked</dd></div>` : ''}</dl>
    <h3>Through the week</h3>${heat(o)}
    <h3>Week by week</h3>${trend(o)}
    <p class="sub">From ${plural(o.sessions, 'session')} the public could book. Members' and private sessions aren't counted.</p>`;
}

// --- tooltip ----------------------------------------------------------------------
const tip = $('#tip');
function showTip(el) {
  const [a, b, c] = el.dataset.tip.split('|');
  tip.replaceChildren(...[['b', a], ['span', b], ['span', c]].map(([t, x]) => Object.assign(document.createElement(t), { textContent: x })));
  tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8}px`;
}
for (const ev of ['pointerover', 'focusin', 'click']) document.addEventListener(ev, (e) => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el); else if (ev !== 'focusin') tip.hidden = true; });
document.addEventListener('focusout', () => { tip.hidden = true; });
document.addEventListener('scroll', () => { tip.hidden = true; }, true);

function route() {
  const id = location.hash.slice(1), known = S.venues.some((v) => v.id === id);
  const busiest = [...S.venues].filter((v) => hist(v) && !hist(v).silent).sort((a, b) => hist(b).fill - hist(a).fill)[0];
  S.sel = known ? id : innerWidth < 900 ? null : (S.venues.find((v) => starred(v.id)) ?? busiest)?.id;
  const y = $('#list').scrollTop;
  drawList(); drawDetail();
  $('#list').scrollTop = y; $('#detail').scrollTop = 0;
  if (innerWidth < 900) scrollTo(0, 0);
}
addEventListener('hashchange', () => { route(); if (S.sel) track('venue_open', S.sel, 'saunas'); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-star]');
  if (!b) return;
  toggleStar(b.dataset.star); drawList(); drawDetail(); $('.fav')?.focus();
});
document.addEventListener('change', (e) => { if (e.target.id === 'sort') { S.sort = e.target.value; drawList(); $('#sort').focus(); } });

track('pageview');
try {
  [S.venues, S.h] = await Promise.all([loadVenues(), get('/api/history')]);
  route();
  if (S.sel && S.sel === location.hash.slice(1)) track('venue_open', S.sel, 'link');
} catch (e) { console.warn(e); $('#rows').innerHTML = '<p class="note">The saunas couldn\'t be loaded. Reload the page to try again.</p>'; }
