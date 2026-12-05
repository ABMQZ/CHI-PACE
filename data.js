// Data loading and normalisation for PACE. No DOM here so it can be tested in Node.

export const FEEDS = {
  sandbox: { url: 'https://chidigitalexperience.org/data/sandbox/latest.json', label: 'CHI 2027 sandbox (synthetic)', year: 2027 },
  chi2026: { url: 'https://chidigitalexperience.org/data/chi2026/latest.json', label: 'CHI 2026', year: 2026 },
  chi2025: { url: 'https://chidigitalexperience.org/data/chi2025/latest.json', label: 'CHI 2025', year: 2025 },
  chi2024: { url: 'https://chidigitalexperience.org/data/chi2024/latest.json', label: 'CHI 2024', year: 2024 },
  chi2023: { url: 'https://chidigitalexperience.org/data/chi2023/latest.json', label: 'CHI 2023', year: 2023 },
};
export const HISTORY = ['chi2023', 'chi2024', 'chi2025', 'chi2026'];

const byId = (arr) => new Map((arr || []).map((x) => [x.id, x]));

export function personName(p) {
  if (!p) return '';
  return [p.firstName, p.middleInitial, p.lastName].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

function affiliationText(list) {
  const a = (list || [])[0];
  if (!a) return '';
  if (typeof a === 'string') return a;
  return [a.institution || a.name || a.dsl, a.country].filter(Boolean).join(', ');
}

// One entry per piece of content (paper, poster, workshop...), with time and place resolved.
export function normalise(raw) {
  const rooms = byId(raw.rooms);
  const tracks = byId(raw.tracks);
  const people = byId(raw.people);
  const slots = byId(raw.timeSlots);
  const events = byId(raw.events);
  const types = byId(raw.contentTypes);
  const recognitions = byId(raw.recognitions);
  const sessions = byId(raw.sessions);

  const sessionTime = (s) => {
    const slot = s.timeSlotId != null ? slots.get(s.timeSlotId) : null;
    if (slot && Number.isFinite(slot.startDate) && Number.isFinite(slot.endDate)) return [slot.startDate, slot.endDate];
    return [null, null];
  };

  const items = [];
  for (const c of raw.contents || []) {
    if (c.isBreak) continue;
    const s = (c.sessionIds || []).map((id) => sessions.get(id)).find(Boolean) || null;
    let [start, end] = s ? sessionTime(s) : [null, null];
    if (start == null) {
      const e = (c.eventIds || []).map((id) => events.get(id)).find(Boolean);
      if (e) [start, end] = [e.startDate, e.endDate];
    }
    const authors = (c.authors || []).map((a) => {
      const pid = a.personId ?? a.id;
      const p = people.get(pid);
      return { id: pid, name: personName(p) || 'Unknown author', affiliation: affiliationText(a.affiliations) || affiliationText(p?.affiliations) };
    });
    items.push({
      id: c.id,
      title: c.title || 'Untitled',
      abstract: c.abstract || '',
      keywords: [...new Set([...(c.keywords || []), ...(c.tags || [])].filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim()))],
      type: c.typeId != null ? types.get(c.typeId)?.displayName || types.get(c.typeId)?.name || '' : '',
      track: c.trackId != null ? tracks.get(c.trackId)?.name || '' : '',
      awards: (c.recognitionIds || []).map((id) => recognitions.get(id)?.name).filter(Boolean),
      authors,
      session: s ? s.name : '',
      sessionId: s ? s.id : null,
      room: s && s.roomId != null ? rooms.get(s.roomId)?.name || '' : '',
      start,
      end,
      doi: c.doi || c.addons?.doi?.url || null,
    });
  }
  const itemsById = new Map(items.map((it) => [it.id, it]));
  const sessionList = [];
  for (const s of raw.sessions || []) {
    const [start, end] = sessionTime(s);
    const its = (s.contentIds || []).map((id) => itemsById.get(id)).filter(Boolean);
    if (start == null && !its.length) continue;
    const type = s.typeId != null ? types.get(s.typeId)?.displayName || types.get(s.typeId)?.name || '' : '';
    sessionList.push({
      id: s.id,
      name: s.name || 'Untitled session',
      start, end,
      room: s.roomId != null ? rooms.get(s.roomId)?.name || '' : '',
      type: type || its[0]?.type || '',
      chairs: (s.chairIds || []).map((id) => personName(people.get(id))).filter(Boolean),
      items: its,
    });
  }
  const conf = raw.conference || {};
  return {
    conference: { name: conf.shortName || conf.name || 'CHI', year: conf.year, timeZone: conf.timeZoneName || null },
    items,
    sessions: sessionList,
    typeColors: new Map((raw.contentTypes || []).filter((t) => t.color).map((t) => [t.displayName || t.name, t.color])),
  };
}

export function makeFormatter(conf) {
  let tz = conf.timeZone;
  try { if (tz) new Intl.DateTimeFormat('en', { timeZone: tz }).format(0); } catch { tz = null; }
  const zone = tz || 'UTC';
  const f = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone });
  const fmt = (ms) => (Number.isFinite(ms) ? f.format(ms) : 'Time to be announced');
  const t = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone });
  const d = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
  const k = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone });
  fmt.time = (ms) => (Number.isFinite(ms) ? t.format(ms) : '');
  fmt.day = (ms) => (Number.isFinite(ms) ? d.format(ms) : 'Unscheduled');
  fmt.key = (ms) => (Number.isFinite(ms) ? k.format(ms) : 'none');
  return fmt;
}
