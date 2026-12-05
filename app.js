import { FEEDS, normalise, makeFormatter } from './data.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pace:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pace:' + k, JSON.stringify(v)); } catch { /* unavailable */ } },
};

const state = { feed: store.get('feed', 'sandbox'), data: null, fmt: null, saved: new Set(), prefs: store.get('prefs', {}) };
const prog = { day: 'all', mode: 'session', layout: 'list', sort: 'time', q: '', type: '', limit: 60, seed: 1, onlySaved: false };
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
    $('#status').textContent = `Could not load the programme (${e.message}). Check your connection and try again.`;
    return;
  }
  state.fmt = makeFormatter(state.data.conference);
  const ids = new Set(state.data.items.map((it) => it.id));
  state.saved = new Set(store.get('saved:' + key, []).filter((id) => ids.has(id)));
  $('#status').textContent = '';
  const sessions = state.data.sessions.length;
  $('#fact-programme').textContent = `${state.data.items.length.toLocaleString('en')} items in ${sessions.toLocaleString('en')} sessions (${FEEDS[key].label})`;
  setupProgramme();
}

function toggleSave(it) {
  if (state.saved.has(it.id)) { state.saved.delete(it.id); announce(`Removed “${it.title}” from saved.`); }
  else { state.saved.add(it.id); announce(`Saved “${it.title}”.`); }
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
function itemCard(it) {
  return el('li', { class: 'card pcard' },
    el('div', { class: 'meta' },
      el('span', {}, el('strong', {}, `${state.fmt.day(it.start)} · ${state.fmt.time(it.start)}`)),
      it.room ? el('span', {}, it.room) : null,
      it.session ? el('span', {}, it.session) : null),
    el('h3', {}, it.title),
    el('div', { class: 'chips' },
      it.type ? el('span', { class: 'chip' }, it.type) : null,
      it.awards.map((a) => el('span', { class: 'chip award' }, '★ ' + a))),
    authorLine(it.authors),
    it.abstract ? el('details', {}, el('summary', {}, 'Abstract'), el('p', {}, it.abstract)) : null,
    el('div', { class: 'row' }, saveButton(it)));
}
function sessionCard(s) {
  const nSaved = s.items.filter((it) => state.saved.has(it.id)).length;
  return el('li', { class: `card pcard${nSaved ? ' planned' : ''}` },
    el('div', { class: 'meta' },
      el('span', {}, el('strong', {}, `${state.fmt.day(s.start)} · ${state.fmt.time(s.start)}–${state.fmt.time(s.end)}`)),
      s.room ? el('span', {}, s.room) : null),
    el('h3', {}, s.name),
    el('div', { class: 'chips' },
      s.type ? el('span', { class: 'chip' }, s.type) : null,
      el('span', { class: 'chip' }, `${s.items.length} item${s.items.length === 1 ? '' : 's'}`),
      nSaved ? el('span', { class: 'chip cost' }, `${nSaved} saved`) : null),
    s.chairs.length ? el('p', { class: 'authors' }, 'Chair: ' + s.chairs.join(', ')) : null,
    s.items.length ? el('details', {}, el('summary', {}, 'What is in this session'),
      el('ul', {}, s.items.map((it) => el('li', {}, el('span', {}, it.title), saveButton(it))))) : null);
}

// ---------- programme browser ----------
function setupProgramme() {
  const fmt = state.fmt;
  const keys = [...new Set(state.data.sessions.map((s) => fmt.key(s.start)))].sort();
  if (prog.day !== 'all' && !keys.includes(prog.day)) prog.day = 'all';
  const mk = (key, label) => el('button', { type: 'button', 'data-day': key, 'aria-pressed': String(prog.day === key), onclick: () => { prog.day = key; prog.limit = 60; renderProgramme(); } }, label);
  $('#pdays').replaceChildren(mk('all', 'All days'), ...keys.map((k) => mk(k, k === 'none' ? 'Unscheduled' : fmt.day(state.data.sessions.find((s) => fmt.key(s.start) === k).start))));
  const types = [...new Set([...state.data.sessions.map((s) => s.type), ...state.data.items.map((it) => it.type)].filter(Boolean))].sort();
  $('#ptype').replaceChildren(el('option', { value: '' }, 'All types'), ...types.map((t) => el('option', { value: t }, t)));
  prog.type = '';
  renderProgramme();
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
  const inDay = (ms) => prog.day === 'all' || state.fmt.key(ms) === prog.day;
  let list;
  if (prog.mode === 'session') {
    list = state.data.sessions.filter((s) => inDay(s.start) && (!prog.type || s.type === prog.type) &&
      (!prog.onlySaved || s.items.some((it) => state.saved.has(it.id))) &&
      (!words.length || words.every((w) => `${s.name} ${s.room} ${s.chairs.join(' ')} ${s.items.map((it) => it.title + ' ' + it.authors.map((a) => a.name).join(' ')).join(' ')}`.toLowerCase().includes(w))));
    sortList(list, (s) => s.name);
  } else {
    list = state.data.items.filter((it) => inDay(it.start) && (!prog.type || it.type === prog.type) &&
      (!prog.onlySaved || state.saved.has(it.id)) &&
      (!words.length || words.every((w) => `${it.title} ${it.keywords.join(' ')} ${it.authors.map((a) => a.name).join(' ')} ${it.room} ${it.session}`.toLowerCase().includes(w))));
    sortList(list, (it) => it.title);
  }
  const shown = list.slice(0, prog.limit);
  $('#pcount').textContent = `${list.length.toLocaleString('en')} ${prog.mode === 'session' ? 'sessions' : 'papers and talks'}${list.length > shown.length ? `, showing ${shown.length}` : ''}`;
  $('#plist').replaceChildren(...shown.map((x) => (prog.mode === 'session' ? sessionCard(x) : itemCard(x))));
  $('#pmore').hidden = list.length <= shown.length;
}

// ---------- wiring ----------
let ptimer;
$('#pq').addEventListener('input', (e) => { clearTimeout(ptimer); ptimer = setTimeout(() => { prog.q = e.target.value; prog.limit = 60; renderProgramme(); }, 150); });
$('#ptype').addEventListener('change', (e) => { prog.type = e.target.value; prog.limit = 60; renderProgramme(); });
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
