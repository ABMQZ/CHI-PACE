import { FEEDS, normalise, makeFormatter } from './data.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pace:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pace:' + k, JSON.stringify(v)); } catch { /* unavailable */ } },
};

const state = { feed: store.get('feed', 'sandbox'), data: null, fmt: null, saved: new Set(), prefs: store.get('prefs', {}) };
const prog = { day: 'all', mode: 'session', layout: 'list', sort: 'time', q: '', types: new Set(), limit: 60, seed: 1, onlySaved: false, soon: false, awards: false, slots: [], cursor: 0, slotOn: false };
const DOTS = ['#294270', '#d94647', '#c98f13', '#0a5794', '#2e7d4f', '#8e44ad', '#ef7424', '#d85274', '#55606b', '#1b8a8a'];
const typeColor = new Map();
const AUTHOR_LIMIT = 6;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false && c !== '') n.append(c);
  return n;
}
function announce(t) { const a = $('#announce'); a.textContent = ''; setTimeout(() => { a.textContent = t; }, 30); }

// ---------- display preferences ----------
const PREFS = ['large', 'contrast', 'readable', 'calm'];
function applyPrefs() {
  for (const k of PREFS) {
    document.documentElement.classList.toggle(k, !!state.prefs[k]);
    $('#pref-' + k).checked = !!state.prefs[k];
  }
}
for (const k of PREFS) $('#pref-' + k).addEventListener('change', (e) => { state.prefs[k] = e.target.checked; store.set('prefs', state.prefs); applyPrefs(); });
$('.aa-btn').addEventListener('click', () => $('#display').showModal());

// ---------- data ----------
async function load(key) {
  state.feed = key;
  store.set('feed', key);
  $('#feed').value = key;
  $('#status').textContent = 'Loading programme…';
  $('#plist').replaceChildren();
  try {
    const r = await fetch(FEEDS[key].url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    state.data = normalise(await r.json());
  } catch (e) {
    console.error('PACE load failed', key, e);
    $('#status').textContent = `Could not load ${FEEDS[key].label} (${e.message}).`;
    return;
  }
  state.fmt = makeFormatter(state.data.conference);
  const ids = new Set(state.data.items.map((it) => it.id));
  state.saved = new Set(store.get('saved:' + key, []).filter((id) => ids.has(id)));
  $('#status').textContent = '';
  const sessions = state.data.sessions.length;
  setupProgramme();
}

function toggleSave(it) {
  if (state.saved.has(it.id)) { state.saved.delete(it.id); announce(`Removed “${it.title}” from my schedule.`); }
  else { state.saved.add(it.id); announce(`Added “${it.title}” to my schedule.`); }
  store.set('saved:' + state.feed, [...state.saved]);
  renderProgramme();
}
function saveButton(it) {
  const on = state.saved.has(it.id);
  return el('button', { type: 'button', class: on ? 'add mini-btn' : 'ghost mini-btn', 'aria-pressed': String(on), 'aria-label': `${on ? 'Unsave' : 'Save'} ${it.title}`, onclick: () => toggleSave(it) }, on ? 'Saved ✓' : 'Save');
}

// ---------- cards ----------
function authorLine(authors) {
  if (!authors.length) return null;
  const names = authors.map((a) => a.name);
  if (names.length <= AUTHOR_LIMIT) return el('p', { class: 'authors' }, names.join(', '));
  const p = el('p', { class: 'authors' }, names.slice(0, AUTHOR_LIMIT).join(', ') + ' ');
  p.append(el('button', { type: 'button', class: 'linkish', 'aria-label': `Show all ${names.length} authors`, onclick: () => { p.textContent = names.join(', '); } }, `and ${names.length - AUTHOR_LIMIT} more`));
  return p;
}
function typeChip(t) {
  if (!t) return null;
  return el('span', { class: 'tchip' }, el('span', { class: 'dot', style: `background:${typeColor.get(t) || '#55606b'}`, 'aria-hidden': 'true' }), t);
}
function when(start, end) {
  if (!Number.isFinite(start)) return 'Time to be announced';
  return `${state.fmt.day(start)} | ${state.fmt.time(start)}${Number.isFinite(end) ? ' – ' + state.fmt.time(end) : ''}`;
}
function clockBtn(it) {
  const on = state.saved.has(it.id);
  return el('button', { type: 'button', class: `icon-btn${on ? ' on' : ''}`, 'aria-pressed': String(on), 'aria-label': `${on ? 'Remove from' : 'Add to'} my schedule: ${it.title}`, title: on ? 'In my schedule' : 'Add to my schedule', onclick: () => toggleSave(it) },
    el('span', { 'aria-hidden': 'true' }, on ? '✓' : '+'), el('span', { class: 'icon-label' }, on ? 'In schedule' : 'Schedule'));
}
function itemCard(it) {
  const abs = it.abstract ? (it.abstract.length > 240 ? it.abstract.slice(0, 237).trimEnd() + '…' : it.abstract) : '';
  return el('li', { class: `card pcard${state.saved.has(it.id) ? ' planned' : ''}` },
    el('div', { class: 'ctop' }, el('div', { class: 'chips' }, typeChip(it.type), it.awards.map((a) => el('span', { class: 'chip award' }, '★ ' + a))), clockBtn(it)),
    el('h3', {}, it.title),
    authorLine(it.authors),
    el('p', { class: 'when' }, when(it.start, it.end), it.room ? ` · ${it.room}` : ''),
    abs ? el('p', { class: 'abs' }, abs) : null,
    it.abstract && it.abstract.length > 240 ? el('details', {}, el('summary', {}, 'Full abstract'), el('p', {}, it.abstract)) : null);
}
function sessionCard(s) {
  const nSaved = s.items.filter((it) => state.saved.has(it.id)).length;
  return el('li', { class: `card pcard${nSaved ? ' planned' : ''}` },
    el('div', { class: 'ctop' }, el('div', { class: 'chips' }, typeChip(s.type), el('span', { class: 'chip' }, `${s.items.length} item${s.items.length === 1 ? '' : 's'}`), nSaved ? el('span', { class: 'chip cost' }, `${nSaved} in my schedule`) : null)),
    el('h3', {}, s.name),
    el('p', { class: 'when' }, when(s.start, s.end), s.room ? ` · ${s.room}` : ''),
    s.chairs.length ? el('p', { class: 'authors' }, 'Chair: ' + s.chairs.join(', ')) : null,
    s.items.length ? el('details', {}, el('summary', {}, 'What is in this session'),
      el('ul', {}, s.items.map((it) => el('li', {}, el('span', {}, it.title), clockBtn(it))))) : null);
}

// ---------- programme browser ----------
function setupProgramme() {
  const fmt = state.fmt;
  const keys = [...new Set(state.data.sessions.map((s) => fmt.key(s.start)))].sort();
  if (prog.day !== 'all' && !keys.includes(prog.day)) prog.day = 'all';
  const mk = (key, label) => el('button', { type: 'button', 'data-day': key, 'aria-pressed': String(prog.day === key), onclick: () => { prog.day = key; prog.limit = 60; renderProgramme(); } }, label);
  $('#pdays').replaceChildren(mk('all', 'All days'), ...keys.map((k) => mk(k, k === 'none' ? 'Unscheduled' : fmt.day(state.data.sessions.find((s) => fmt.key(s.start) === k).start))));
  const types = [...new Set([...state.data.sessions.map((s) => s.type), ...state.data.items.map((it) => it.type)].filter(Boolean))].sort();
  typeColor.clear();
  types.forEach((t, i) => typeColor.set(t, state.data.typeColors?.get(t) || DOTS[i % DOTS.length]));
  prog.types = new Set();
  setupDial();
  $('#ptypes').replaceChildren(...types.map((t) => el('label', { class: 'check' },
    el('input', { type: 'checkbox', value: t, onchange: (e) => { if (e.target.checked) prog.types.add(t); else prog.types.delete(t); prog.limit = 60; renderProgramme(); } }),
    el('span', { class: 'dot', style: `background:${typeColor.get(t)}`, 'aria-hidden': 'true' }), t)));
  renderProgramme();
}
function nowMs() {
  const all = state.data.sessions.map((x) => x.start).filter(Number.isFinite);
  const first = Math.min(...all); const last = Math.max(...all);
  const real = Date.now();
  if (real >= first && real <= last) { $('#soon-note').hidden = true; return real; }
  const demo = first + 90 * 60000;
  $('#soon-note').hidden = !prog.soon;
  $('#soon-note').textContent = `The conference has not started, so "Happening soon" pretends it is ${state.fmt.day(demo)}, ${state.fmt.time(demo)}.`;
  return demo;
}
function shuffleKey(id) { let x = (id * 2654435761 + prog.seed * 97) >>> 0; x ^= x >>> 15; return x; }
function sortList(list, titleOf) {
  if (prog.sort === 'title') return list.sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
  if (prog.sort === 'shuffle') return list.sort((a, b) => shuffleKey(a.id) - shuffleKey(b.id));
  return list.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity) || titleOf(a).localeCompare(titleOf(b)));
}
function renderProgramme() {
  if (!state.data) return;
  for (const b of document.querySelectorAll('#pdays button')) b.setAttribute('aria-pressed', String(b.dataset.day === prog.day));
  $('#mode-session').setAttribute('aria-pressed', String(prog.mode === 'session'));
  $('#mode-content').setAttribute('aria-pressed', String(prog.mode === 'content'));
  $('#lay-list').setAttribute('aria-pressed', String(prog.layout === 'list'));
  $('#lay-gallery').setAttribute('aria-pressed', String(prog.layout === 'gallery'));
  for (const b of document.querySelectorAll('[data-sort]')) b.setAttribute('aria-pressed', String(b.dataset.sort === prog.sort));
  $('#plist').className = 'plist ' + prog.layout;
  $('#saved-count').textContent = state.saved.size;
  $('#export').disabled = state.saved.size === 0;
  const words = prog.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const now = nowMs();
  const inDay = (ms) => (!prog.soon || (Number.isFinite(ms) && ms >= now - 15 * 60000 && ms <= now + 90 * 60000));
  const typeOk = (t) => !prog.types.size || prog.types.has(t);
  const nf = prog.types.size + (prog.soon ? 1 : 0) + (prog.onlySaved ? 1 : 0) + (prog.awards ? 1 : 0);
  $('#filter-n').hidden = nf === 0; $('#filter-n').textContent = nf;
  let list;
  if (prog.mode === 'session') {
    list = state.data.sessions.filter((s) => inDay(s.start) && typeOk(s.type) &&
      (!prog.onlySaved || s.items.some((it) => state.saved.has(it.id))) && (!prog.awards || s.items.some((it) => it.awards.length)) &&
      (!words.length || words.every((w) => `${s.name} ${s.room} ${s.chairs.join(' ')} ${s.items.map((it) => it.title + ' ' + it.authors.map((a) => a.name).join(' ')).join(' ')}`.toLowerCase().includes(w))));
    sortList(list, (s) => s.name);
  } else {
    list = state.data.items.filter((it) => inDay(it.start) && typeOk(it.type) &&
      (!prog.onlySaved || state.saved.has(it.id)) && (!prog.awards || it.awards.length) &&
      (!words.length || words.every((w) => `${it.title} ${it.keywords.join(' ')} ${it.authors.map((a) => a.name).join(' ')} ${it.room} ${it.session}`.toLowerCase().includes(w))));
    sortList(list, (it) => it.title);
  }
  const grouped = prog.sort === 'time';
  const shown = grouped ? list : list.slice(0, prog.limit);
  $('#pcount').textContent = `${list.length.toLocaleString('en')} ${prog.mode === 'session' ? 'sessions' : 'papers and talks'}${list.length > shown.length ? `, showing ${shown.length}` : ''}`;
  const rows = [];
  let last = null;
  for (const x of shown) {
    if (grouped && Number.isFinite(x.start) && x.start !== last) {
      last = x.start;
      rows.push(el('li', { class: 'slot-h', 'data-ms': String(x.start) }, el('h3', {}, state.fmt.day(x.start), ' ', el('strong', {}, state.fmt.time(x.start)))));
    }
    rows.push(prog.mode === 'session' ? sessionCard(x) : itemCard(x));
  }
  $('#plist').replaceChildren(...rows);
  if (state.data && prog.slots.length) updateDial();
  $('#pmore').hidden = list.length <= shown.length;
}

// ---------- bridge dial: a time picker that drives the list ----------
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const dialGeo = { R: 900, step: 4 };
let syncing = false;
function slotLabel(ms) { return `${state.fmt.day(ms)} ${state.fmt.time(ms)}`; }
function setupDial() {
  prog.slots = [...new Set(state.data.sessions.map((x) => x.start).filter(Number.isFinite))].sort((a, b) => a - b);
  prog.cursor = 0;
  buildRotor();
  $('#dial-list').replaceChildren(...prog.slots.map((ms, i) => el('button', { type: 'button', 'data-i': i, onclick: () => pickSlot(i, true) }, slotLabel(ms))));
  updateDial();
}
function buildRotor() {
  const dial = $('#dial');
  const w = dial.clientWidth || 360;
  dialGeo.R = Math.max(w * 0.95, 520);
  dialGeo.step = (78 / dialGeo.R) * 180 / Math.PI;
  dial.style.setProperty('--R', dialGeo.R + 'px');
  const parts = [];
  prog.slots.forEach((ms, i) => {
    const newDay = i === 0 || state.fmt.key(prog.slots[i - 1]) !== state.fmt.key(ms);
    const ang = i * dialGeo.step;
    parts.push(el('div', { class: `tick${newDay ? ' day' : ''}`, 'data-i': i, style: `transform:rotate(${ang}deg) translateY(calc(-1 * var(--R)))` },
      el('span', { class: 'lbl' }, newDay ? state.fmt.day(ms) : state.fmt.time(ms)),
      newDay ? el('span', { class: 'lbl2' }, state.fmt.time(ms)) : null,
      el('span', { class: 'bar' })));
    for (const f of [1 / 3, 2 / 3]) parts.push(el('div', { class: 'tick minor', style: `transform:rotate(${ang + f * dialGeo.step}deg) translateY(calc(-1 * var(--R)))` }, el('span', { class: 'bar' })));
  });
  $('#dial-rotor').replaceChildren(...parts);
  $('#dial').setAttribute('aria-valuemax', String(Math.max(0, prog.slots.length - 1)));
}
function updateDial() {
  const ms = prog.slots[prog.cursor];
  $('#dial-rotor').style.transform = `rotate(${-prog.cursor * dialGeo.step}deg)`;
  for (const t of document.querySelectorAll('#dial-rotor .tick[data-i]')) t.classList.toggle('now', Number(t.dataset.i) === prog.cursor);
  $('#dial-day').textContent = ms != null ? state.fmt.day(ms) : '';
  $('#dial-time').textContent = ms != null ? state.fmt.time(ms) : '';
  const d = $('#dial');
  d.setAttribute('aria-valuenow', String(prog.cursor));
  d.setAttribute('aria-valuetext', ms != null ? slotLabel(ms) : 'No sessions');
  for (const b of document.querySelectorAll('#dial-list button')) b.setAttribute('aria-pressed', String(Number(b.dataset.i) === prog.cursor));
  const cur = document.querySelector(`#dial-list button[data-i="${prog.cursor}"]`);
  if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
  $('#dial-bar').classList.toggle('inactive', prog.sort !== 'time');
}
// Turn the dial: update it and scroll the programme to that time.
function pickSlot(i, scroll = true) {
  if (!prog.slots.length) return;
  prog.cursor = Math.max(0, Math.min(prog.slots.length - 1, i));
  updateDial();
  if (!scroll || prog.sort !== 'time') return;
  const ms = prog.slots[prog.cursor];
  const heads = [...document.querySelectorAll('#plist .slot-h')];
  const target = heads.find((h) => Number(h.dataset.ms) >= ms) || heads[heads.length - 1];
  if (!target) return;
  syncing = true;
  target.scrollIntoView({ block: 'start', behavior: reduceMotion.matches || document.documentElement.classList.contains('calm') ? 'auto' : 'smooth' });
  clearTimeout(pickSlot.t);
  pickSlot.t = setTimeout(() => { syncing = false; }, 700);
}
// Scroll the programme: the dial follows.
function syncFromScroll() {
  if (syncing || prog.sort !== 'time' || !prog.slots.length) return;
  const line = $('#dial-bar').getBoundingClientRect().bottom + 8;
  let ms = null;
  for (const h of document.querySelectorAll('#plist .slot-h')) {
    if (h.getBoundingClientRect().top <= line) ms = Number(h.dataset.ms); else break;
  }
  if (ms == null) return;
  const i = prog.slots.indexOf(ms);
  if (i >= 0 && i !== prog.cursor) { prog.cursor = i; updateDial(); }
}
{
  const dial = $('#dial');
  dial.addEventListener('keydown', (e) => {
    const map = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };
    if (e.key in map) { e.preventDefault(); pickSlot(prog.cursor + map[e.key]); }
    else if (e.key === 'Home') { e.preventDefault(); pickSlot(0); }
    else if (e.key === 'End') { e.preventDefault(); pickSlot(prog.slots.length - 1); }
  });
  let acc = 0;
  dial.addEventListener('wheel', (e) => {
    e.preventDefault();
    acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(acc) >= 40) { pickSlot(prog.cursor + Math.sign(acc)); acc = 0; }
  }, { passive: false });
  let dragX = null;
  dial.addEventListener('pointerdown', (e) => { dragX = e.clientX; dial.setPointerCapture(e.pointerId); dial.classList.add('dragging'); });
  dial.addEventListener('pointermove', (e) => {
    if (dragX == null) return;
    const d = e.clientX - dragX;
    if (Math.abs(d) >= 30) { pickSlot(prog.cursor - Math.sign(d)); dragX = e.clientX; }
  });
  const end = () => { dragX = null; dial.classList.remove('dragging'); };
  dial.addEventListener('pointerup', end);
  dial.addEventListener('pointercancel', end);
  let raf = 0;
  window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; syncFromScroll(); }); }, { passive: true });
  window.addEventListener('resize', () => { if (state.data) { buildRotor(); updateDial(); } });
}

// ---------- wiring ----------
let ptimer;
$('#pq').addEventListener('input', (e) => { clearTimeout(ptimer); ptimer = setTimeout(() => { prog.q = e.target.value; prog.limit = 60; renderProgramme(); }, 150); });
const fp = $('#filters'), fb = $('#filters-btn');
const setFilters = (open) => { fp.hidden = !open; fb.setAttribute('aria-expanded', String(open)); };
fb.addEventListener('click', () => setFilters(fp.hidden));
$('#close-filters').addEventListener('click', () => { setFilters(false); fb.focus(); });
$('#types-all').addEventListener('click', () => { for (const c of document.querySelectorAll('#ptypes input')) { c.checked = true; prog.types.add(c.value); } renderProgramme(); });
$('#types-none').addEventListener('click', () => { for (const c of document.querySelectorAll('#ptypes input')) c.checked = false; prog.types.clear(); renderProgramme(); });
$('#soon').addEventListener('change', (e) => { prog.soon = e.target.checked; prog.limit = 60; renderProgramme(); });
$('#awards-only').addEventListener('change', (e) => { prog.awards = e.target.checked; prog.limit = 60; renderProgramme(); });
$('#clear-filters').addEventListener('click', () => {
  for (const c of document.querySelectorAll('#filters input')) c.checked = false;
  prog.types.clear(); prog.soon = false; prog.onlySaved = false; prog.awards = false; prog.limit = 60; renderProgramme();
});
$('#mode-session').addEventListener('click', () => { prog.mode = 'session'; prog.limit = 60; renderProgramme(); });
$('#mode-content').addEventListener('click', () => { prog.mode = 'content'; prog.limit = 60; renderProgramme(); });
$('#lay-list').addEventListener('click', () => { prog.layout = 'list'; renderProgramme(); });
$('#lay-gallery').addEventListener('click', () => { prog.layout = 'gallery'; renderProgramme(); });
for (const b of document.querySelectorAll('[data-sort]')) b.addEventListener('click', () => { prog.sort = b.dataset.sort; if (prog.sort === 'shuffle') prog.seed += 1; renderProgramme(); });
$('#pmore').addEventListener('click', () => { prog.limit += 60; renderProgramme(); });
$('#only-saved').addEventListener('change', (e) => { prog.onlySaved = e.target.checked; prog.limit = 60; renderProgramme(); });
$('#export').addEventListener('click', () => {
  const fmt = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (t) => String(t).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PACE//EN'];
  for (const it of state.data.items) {
    if (!state.saved.has(it.id) || !it.start) continue;
    lines.push('BEGIN:VEVENT', `UID:pace-${it.id}@local`, `DTSTAMP:${fmt(Date.now())}`, `DTSTART:${fmt(it.start)}`, `DTEND:${fmt(it.end || it.start + 3600000)}`, `SUMMARY:${esc(it.title)}`, `LOCATION:${esc(it.room)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const a = el('a', { href: URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' })), download: 'pace-chi2027.ics' });
  document.body.append(a); a.click(); a.remove();
  announce('Calendar file downloaded.');
});
for (const [k, f] of Object.entries(FEEDS)) $('#feed').append(el('option', { value: k }, f.label));
$('#feed').addEventListener('change', (e) => load(e.target.value));
const menuBtn = $('.menu-btn');
menuBtn.addEventListener('click', () => {
  const open = menuBtn.getAttribute('aria-expanded') !== 'true';
  menuBtn.setAttribute('aria-expanded', String(open));
  $('#site-nav').classList.toggle('open', open);
});
for (const a of document.querySelectorAll('#site-nav a')) a.addEventListener('click', () => { menuBtn.setAttribute('aria-expanded', 'false'); $('#site-nav').classList.remove('open'); });

applyPrefs();
load(FEEDS[state.feed] ? state.feed : 'sandbox');
