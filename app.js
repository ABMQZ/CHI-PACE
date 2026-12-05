import { FEEDS, HISTORY, normalise, makeFormatter } from './data.js';
import { buildIndex, recommend, tokenize, trendFor } from './recommend.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('pace:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('pace:' + k, JSON.stringify(v)); } catch { /* unavailable */ } },
};

const state = {
  feed: store.get('feed', 'sandbox'),
  data: null,
  index: null,
  fmt: null,
  view: 'interests',
  picks: new Set(),
  saved: new Set(),
  free: store.get('free', ''),
  query: '',
  prefs: store.get('prefs', {}),
  result: null,
};
const cache = new Map();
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
const PREFS = ['large', 'contrast', 'readable', 'calm', 'abstracts'];
function applyPrefs() {
  for (const k of PREFS) {
    document.documentElement.classList.toggle(k, !!state.prefs[k]);
    $('#pref-' + k).checked = !!state.prefs[k];
  }
}
for (const k of PREFS) $('#pref-' + k).addEventListener('change', (e) => { state.prefs[k] = e.target.checked; store.set('prefs', state.prefs); applyPrefs(); render(); });

// ---------- data ----------
async function fetchFeed(key) {
  if (cache.has(key)) return cache.get(key);
  const p = fetch(FEEDS[key].url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(normalise);
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}

async function load(key) {
  state.feed = key;
  store.set('feed', key);
  $('#feed').value = key;
  $('#status').textContent = 'Loading programme…';
  try {
    state.data = await fetchFeed(key);
  } catch (e) {
    $('#status').textContent = `Could not load the programme (${e.message}). Check your connection and try again.`;
    return;
  }
  state.index = buildIndex(state.data.items);
  state.fmt = makeFormatter(state.data.conference);
  const ids = new Set(state.data.items.map((it) => it.id));
  state.picks = new Set(store.get('picks:' + key, []).filter((id) => ids.has(id)));
  state.saved = new Set(store.get('saved:' + key, []).filter((id) => ids.has(id)));
  state.result = null;
  $('#status').textContent = `${state.data.conference.name}: ${state.data.items.length} papers, posters and other items.`;
  renderOverview();
  setupProgramme();
  render();
}

const itemById = (id) => state.data.items.find((it) => it.id === id);
function persist() {
  store.set('picks:' + state.feed, [...state.picks]);
  store.set('saved:' + state.feed, [...state.saved]);
}

// ---------- pieces ----------
function authorLine(authors) {
  if (!authors.length) return null;
  const names = authors.map((a) => a.name);
  if (names.length <= AUTHOR_LIMIT) return el('p', { class: 'authors' }, names.join(', '));
  const p = el('p', { class: 'authors' }, names.slice(0, AUTHOR_LIMIT).join(', ') + ' ');
  p.append(el('button', { type: 'button', class: 'linkish', 'aria-label': `Show all ${names.length} authors`, onclick: () => { p.textContent = names.join(', '); } }, `and ${names.length - AUTHOR_LIMIT} more`));
  return p;
}

function itemCard(it, opts = {}) {
  const tid = `t-${opts.prefix || 'x'}-${it.id}`;
  const picked = state.picks.has(it.id);
  const saved = state.saved.has(it.id);
  const buttons = el('div', { class: 'row' },
    opts.pick !== false ? el('button', { type: 'button', class: 'add', 'aria-pressed': String(picked), 'aria-describedby': tid, onclick: () => togglePick(it) }, picked ? 'Interests me ✓' : 'This interests me') : null,
    el('button', { type: 'button', class: saved ? 'add' : 'ghost', 'aria-pressed': String(saved), 'aria-describedby': tid, onclick: () => toggleSave(it) }, saved ? 'Saved ✓' : 'Save'));
  return el('li', { class: `card${picked ? ' planned' : ''}` },
    el('div', { class: 'meta' },
      el('span', {}, el('strong', {}, state.fmt(it.start))),
      it.room ? el('span', {}, it.room) : null,
      it.session ? el('span', {}, `Session: ${it.session}`) : null),
    el('h3', { id: tid }, it.title),
    el('div', { class: 'chips' },
      it.type ? el('span', { class: 'chip' }, it.type) : null,
      it.track && it.track !== it.type ? el('span', { class: 'chip' }, it.track) : null,
      it.awards.map((a) => el('span', { class: 'chip award' }, '★ ' + a))),
    opts.why && opts.why.length ? el('p', { class: 'why' }, el('strong', {}, opts.whyLabel || 'Connected through: '), opts.why.join(', ')) : null,
    authorLine(it.authors),
    it.abstract ? el('details', { open: !!state.prefs.abstracts }, el('summary', {}, 'Abstract'), el('p', {}, it.abstract)) : null,
    buttons);
}

function togglePick(it) {
  if (state.picks.has(it.id)) { state.picks.delete(it.id); announce(`Removed “${it.title}” from your interests.`); }
  else { state.picks.add(it.id); announce(`Added “${it.title}” to your interests. ${state.picks.size} marked.`); }
  state.result = null;
  persist();
  render();
}
function toggleSave(it) {
  if (state.saved.has(it.id)) { state.saved.delete(it.id); announce('Removed from saved.'); }
  else { state.saved.add(it.id); announce('Saved.'); }
  persist();
  render();
  if (prog.mode === 'content') renderProgramme();
}

// ---------- views ----------
function renderInterests() {
  const chips = [...state.picks].map(itemById).filter(Boolean).map((it) =>
    el('span', { class: 'chip' }, it.title.length > 60 ? it.title.slice(0, 57) + '…' : it.title,
      el('button', { type: 'button', 'aria-label': `Remove ${it.title}`, onclick: () => togglePick(it) }, '×')));
  $('#picked').replaceChildren(...chips);
  const q = state.query.trim().toLowerCase();
  let list;
  if (!q) {
    list = state.data.items.filter((it) => it.awards.length).slice(0, 12);
    if (!list.length) list = state.data.items.slice(0, 12);
    $('#result-count').textContent = 'Not sure where to start? Here are a few items. Or search above.';
  } else {
    const words = q.split(/\s+/);
    list = state.data.items.filter((it) => {
      const hay = `${it.title} ${it.keywords.join(' ')} ${it.authors.map((a) => a.name).join(' ')} ${it.session}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    $('#result-count').textContent = `${list.length} match${list.length === 1 ? '' : 'es'}${list.length > 40 ? ', showing the first 40' : ''}.`;
    list = list.slice(0, 40);
  }
  $('#search-list').replaceChildren(...list.map((it) => itemCard(it, { prefix: 's' })));
  $('#go').disabled = state.picks.size === 0 && !state.free.trim();
}

function renderDiscover() {
  const ready = state.picks.size > 0 || state.free.trim();
  $('#disc-empty').hidden = !!ready;
  $('#disc').hidden = !ready;
  if (!ready) return;
  if (!state.result) state.result = recommend(state.index, [...state.picks], state.free);
  const r = state.result;
  if (!r) { $('#disc-empty').hidden = false; $('#disc').hidden = true; return; }
  $('#terms').replaceChildren(...r.topTerms.map((t) => el('span', { class: 'chip' }, t)));
  $('#serendipity').replaceChildren(...(r.serendipity.length ? r.serendipity.map((x) => itemCard(x.it, { prefix: 'r', why: x.why, whyLabel: 'Why this might surprise you: it shares ' })) : [el('li', { class: 'muted' }, 'Mark a few more items to get surprising suggestions.')]));
  $('#niche').replaceChildren(...r.niche.map((x) => itemCard(x.it, { prefix: 'n', why: x.why })));
  $('#people').replaceChildren(...r.kindred.map((p) => el('li', { class: 'card' },
    el('h4', {}, p.name),
    p.affiliation ? el('p', { class: 'muted' }, p.affiliation) : null,
    el('p', {}, `${p.items.length} related item${p.items.length === 1 ? '' : 's'} at ${state.data.conference.name}. Find them at:`),
    el('ul', {}, p.items.slice(0, 3).map((it) => el('li', {}, `${it.title} · ${state.fmt(it.start)}${it.room ? ' · ' + it.room : ''}`))))));
}

async function loadTrend() {
  const r = state.result;
  if (!r) return;
  const terms = r.topTerms.slice(0, 3);
  const box = $('#trend');
  box.textContent = 'Loading four years of CHI programmes. This can take a moment…';
  $('#trend-btn').disabled = true;
  const years = [];
  for (const key of HISTORY) {
    try { years.push({ key, data: await fetchFeed(key) }); } catch { years.push({ key, data: null }); }
  }
  const rows = [];
  for (const term of terms) {
    const stats = years.map((y) => ({ y, t: y.data ? trendFor(y.data.items, [term]) : null }));
    const max = Math.max(0.0001, ...stats.map((s) => s.t?.share || 0));
    rows.push(el('p', { class: 'trend-term' }, `“${term}”`));
    for (const s of stats) {
      const label = FEEDS[s.y.key].label;
      rows.push(el('div', { class: 'trend-row' },
        el('span', {}, label),
        s.t ? el('span', {}, el('span', { class: 'trend-bar', style: `display:inline-block;width:${Math.round((s.t.share / max) * 70)}%` }), ` ${s.t.count} items (${(s.t.share * 100).toFixed(1)}%)`) : el('span', { class: 'muted' }, 'Not available')));
    }
    const ex = stats.filter((s) => s.t).flatMap((s) => s.t.examples.slice(0, 1).map((it) => `${FEEDS[s.y.key].label}: ${it.title}`));
    if (ex.length) rows.push(el('details', {}, el('summary', {}, `Earlier work on “${term}” to read before you go`), el('ul', {}, ex.map((e) => el('li', {}, e)))));
  }
  box.replaceChildren(...rows);
  $('#trend-btn').disabled = false;
  announce('History loaded.');
}

function renderSaved() {
  const items = [...state.saved].map(itemById).filter(Boolean).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  $('#saved-list').replaceChildren(...(items.length ? items.map((it) => itemCard(it, { prefix: 'v', pick: false })) : [el('li', { class: 'muted' }, 'Nothing saved yet.')]));
  $('#export').disabled = !items.some((it) => it.start);
  $('#export-md').disabled = !items.length;
}

function render() {
  if (!state.data) return;
  $('#pick-count').textContent = state.picks.size;
  $('#saved-count').textContent = state.saved.size;
  if (state.view === 'interests') renderInterests();
  if (state.view === 'discover') renderDiscover();
  if (state.view === 'saved') renderSaved();
}

function setView(v) {
  state.view = v;
  for (const b of document.querySelectorAll('.views button')) {
    if (b.dataset.view === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  for (const s of ['interests', 'discover', 'saved', 'settings']) $('#view-' + s).hidden = s !== v;
  render();
  $('#main').focus({ preventScroll: true });
  $('#discover').scrollIntoView({ block: 'start' });
}

function download(name, type, text) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}

// ---------- overview for first-timers ----------
function renderOverview() {
  const items = state.data.items;
  const counts = new Map();
  for (const it of items) { const k = it.type || it.track || 'Other'; counts.set(k, (counts.get(k) || 0) + 1); }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const sessions = new Set(items.map((it) => it.sessionId).filter((x) => x != null)).size;
  const label = FEEDS[state.feed].label;
  $('#fact-programme').textContent = `${items.length.toLocaleString('en')} items in ${sessions.toLocaleString('en')} sessions (${label})`;
}

// ---------- programme browser ----------
const prog = { day: 'all', mode: 'session', layout: 'list', sort: 'time', q: '', type: '', limit: 60, seed: 1 };
function setupProgramme() {
  const fmt = state.fmt;
  const keys = [...new Set(state.data.sessions.map((s) => fmt.key(s.start)))].sort();
  const days = keys.map((k) => ({ key: k, label: k === 'none' ? 'Unscheduled' : fmt.day(state.data.sessions.find((s) => fmt.key(s.start) === k).start) }));
  const mk = (key, label) => el('button', { type: 'button', 'data-day': key, 'aria-pressed': String(prog.day === key), onclick: () => { prog.day = key; prog.limit = 60; renderProgramme(); } }, label);
  if (prog.day !== 'all' && !keys.includes(prog.day)) prog.day = 'all';
  $('#pdays').replaceChildren(mk('all', 'All days'), ...days.map((d) => mk(d.key, d.label)));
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
function sessionCard(s) {
  const tid = `ps-${s.id}`;
  return el('li', { class: 'card pcard' },
    el('div', { class: 'meta' },
      el('span', {}, el('strong', {}, `${state.fmt.day(s.start)} · ${state.fmt.time(s.start)}–${state.fmt.time(s.end)}`)),
      s.room ? el('span', {}, s.room) : null),
    el('h3', { id: tid }, s.name),
    el('div', { class: 'chips' }, s.type ? el('span', { class: 'chip' }, s.type) : null, el('span', { class: 'chip' }, `${s.items.length} item${s.items.length === 1 ? '' : 's'}`)),
    s.chairs.length ? el('p', { class: 'authors' }, 'Chair: ' + s.chairs.join(', ')) : null,
    s.items.length ? el('details', {}, el('summary', {}, 'What is in this session'),
      el('ul', {}, s.items.map((it) => el('li', {},
        el('span', {}, it.title),
        el('button', { type: 'button', class: state.saved.has(it.id) ? 'add mini-btn' : 'ghost mini-btn', 'aria-pressed': String(state.saved.has(it.id)), 'aria-label': `Save ${it.title}`, onclick: () => { toggleSave(it); renderProgramme(); } }, state.saved.has(it.id) ? 'Saved ✓' : 'Save'))))) : null);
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
  const words = prog.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inDay = (ms) => prog.day === 'all' || state.fmt.key(ms) === prog.day;
  let list;
  if (prog.mode === 'session') {
    list = state.data.sessions.filter((s) => inDay(s.start) && (!prog.type || s.type === prog.type) && (!words.length || words.every((w) =>
      `${s.name} ${s.room} ${s.chairs.join(' ')} ${s.items.map((it) => it.title + ' ' + it.authors.map((a) => a.name).join(' ')).join(' ')}`.toLowerCase().includes(w))));
    sortList(list, (s) => s.name);
  } else {
    list = state.data.items.filter((it) => inDay(it.start) && (!prog.type || it.type === prog.type) && (!words.length || words.every((w) =>
      `${it.title} ${it.keywords.join(' ')} ${it.authors.map((a) => a.name).join(' ')} ${it.room} ${it.session}`.toLowerCase().includes(w))));
    sortList(list, (it) => it.title);
  }
  const shown = list.slice(0, prog.limit);
  $('#pcount').textContent = `${list.length.toLocaleString('en')} ${prog.mode === 'session' ? 'sessions' : 'papers and talks'}${list.length > shown.length ? `, showing ${shown.length}` : ''}`;
  $('#plist').replaceChildren(...shown.map((x) => (prog.mode === 'session' ? sessionCard(x) : itemCard(x, { prefix: 'pc' }))));
  $('#pmore').hidden = list.length <= shown.length;
}
let ptimer;
$('#pq').addEventListener('input', (e) => { clearTimeout(ptimer); ptimer = setTimeout(() => { prog.q = e.target.value; prog.limit = 60; renderProgramme(); }, 150); });
$('#ptype').addEventListener('change', (e) => { prog.type = e.target.value; prog.limit = 60; renderProgramme(); });
$('#mode-session').addEventListener('click', () => { prog.mode = 'session'; prog.limit = 60; renderProgramme(); });
$('#mode-content').addEventListener('click', () => { prog.mode = 'content'; prog.limit = 60; renderProgramme(); });
$('#lay-list').addEventListener('click', () => { prog.layout = 'list'; renderProgramme(); });
$('#lay-gallery').addEventListener('click', () => { prog.layout = 'gallery'; renderProgramme(); });
for (const b of document.querySelectorAll('[data-sort]')) b.addEventListener('click', () => { prog.sort = b.dataset.sort; if (prog.sort === 'shuffle') prog.seed += 1; renderProgramme(); });
$('#pmore').addEventListener('click', () => { prog.limit += 60; renderProgramme(); });

// ---------- site menu ----------
const menuBtn = $('.menu-btn');
menuBtn.addEventListener('click', () => {
  const open = menuBtn.getAttribute('aria-expanded') !== 'true';
  menuBtn.setAttribute('aria-expanded', String(open));
  $('#site-nav').classList.toggle('open', open);
});
for (const a of document.querySelectorAll('#site-nav a')) a.addEventListener('click', () => { menuBtn.setAttribute('aria-expanded', 'false'); $('#site-nav').classList.remove('open'); });

// ---------- wiring ----------
for (const [k, f] of Object.entries(FEEDS)) $('#feed').append(el('option', { value: k }, f.label));
$('#feed').addEventListener('change', (e) => load(e.target.value));
for (const b of document.querySelectorAll('.views button')) b.addEventListener('click', () => setView(b.dataset.view));
$('#free').value = state.free;
$('#free').addEventListener('input', (e) => { state.free = e.target.value; store.set('free', state.free); state.result = null; $('#go').disabled = state.picks.size === 0 && !state.free.trim(); });
let timer;
$('#q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { state.query = e.target.value; render(); }, 150); });
$('#go').addEventListener('click', () => setView('discover'));
$('#trend-btn').addEventListener('click', loadTrend);
$('#export').addEventListener('click', () => {
  const fmt = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (t) => String(t).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PACE//EN'];
  for (const id of state.saved) {
    const it = itemById(id);
    if (!it?.start) continue;
    lines.push('BEGIN:VEVENT', `UID:chi-pace-${it.id}@local`, `DTSTAMP:${fmt(Date.now())}`, `DTSTART:${fmt(it.start)}`, `DTEND:${fmt(it.end || it.start + 3600000)}`, `SUMMARY:${esc(it.title)}`, `LOCATION:${esc(it.room)}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  download('chi-pace.ics', 'text/calendar', lines.join('\r\n'));
  announce('Calendar file downloaded.');
});
$('#export-md').addEventListener('click', () => {
  const md = [`# My ${state.data.conference.name} reading list`, '', ...[...state.saved].map(itemById).filter(Boolean).map((it) => `- **${it.title}** (${it.authors.map((a) => a.name).join(', ')})${it.doi ? ' ' + it.doi : ''}`)].join('\n');
  download('chi-pace-reading-list.md', 'text/markdown', md);
  announce('Reading list downloaded.');
});

applyPrefs();
load(FEEDS[state.feed] ? state.feed : 'sandbox');
// expose for quick debugging in the console
window.pace = { state, tokenize };
