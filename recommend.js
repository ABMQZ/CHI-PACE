// On-device recommendation: TF-IDF over titles, abstracts and keywords. Nothing leaves the browser.

const STOP = new Set(('a an and are as at be but by for from has have how in into is it its of on or our that the their this to we with which while what when who why can using use used via based study studies paper work new these those than also more most such through across between both each over under about toward towards users user people participants participant findings finding results result designing exploring evaluating evaluate examine examining investigate investigating show shows shown benefit benefits discuss discussion find found provide provides insight insights implication implications conducted contribute contribution contributions article during after before around further well need needs design designs research approach approaches system systems present propose show explore explores exploring understanding understand however may might one two three while within without not no do does did been being were was they them we us you your i').split(' '));

export function tokenize(text) {
  return (text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) || [])
    .filter((t) => t.length > 2 && !STOP.has(t))
    .map((t) => t.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1'));
}

export function buildIndex(items) {
  const docs = items.map((it) => {
    const tf = new Map();
    const add = (text, w) => { for (const t of tokenize(text)) tf.set(t, (tf.get(t) || 0) + w); };
    add(it.title, 3);
    add(it.abstract, 1);
    for (const k of it.keywords) { add(k, 3); tf.set('kw:' + k.toLowerCase(), (tf.get('kw:' + k.toLowerCase()) || 0) + 4); }
    return tf;
  });
  const df = new Map();
  for (const d of docs) for (const t of d.keys()) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length;
  const idf = (t) => Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
  const vectors = docs.map((d) => normaliseVec(new Map([...d].map(([t, f]) => [t, (1 + Math.log(f)) * idf(t)]))));
  return { items, vectors, idf, df, N };
}

function normaliseVec(v) {
  let n = 0;
  for (const x of v.values()) n += x * x;
  n = Math.sqrt(n) || 1;
  for (const [k, x] of v) v.set(k, x / n);
  return v;
}

function dot(a, b) {
  if (a.size > b.size) [a, b] = [b, a];
  let s = 0;
  for (const [k, x] of a) { const y = b.get(k); if (y) s += x * y; }
  return s;
}

// The user's interest profile: the centroid of the picked items plus free-text interests.
export function profileVector(index, pickedIds, freeText = '') {
  const v = new Map();
  const pos = new Map(index.items.map((it, i) => [it.id, i]));
  for (const id of pickedIds) {
    const i = pos.get(id);
    if (i == null) continue;
    for (const [k, x] of index.vectors[i]) v.set(k, (v.get(k) || 0) + x);
  }
  for (const t of tokenize(freeText)) v.set(t, (v.get(t) || 0) + 1.5 * index.idf(t) / 5);
  return v.size ? normaliseVec(v) : null;
}

// Terms that make two vectors similar, as human-readable reasons.
function sharedTerms(a, b, n = 3) {
  const out = [];
  for (const [k, x] of a) { const y = b.get(k); if (y) out.push([k, x * y]); }
  out.sort((p, q) => q[1] - p[1]);
  const seen = new Set();
  const res = [];
  for (const [k] of out) {
    const label = k.startsWith('kw:') ? k.slice(3) : k;
    const stem = tokenize(label).join(' ') || label;
    if (seen.has(stem)) continue;
    seen.add(stem);
    res.push(label);
    if (res.length >= n) break;
  }
  return res;
}

export function recommend(index, pickedIds, freeText = '') {
  const prof = profileVector(index, pickedIds, freeText);
  if (!prof) return null;
  const picked = new Set(pickedIds);
  const pickedItems = index.items.filter((it) => picked.has(it.id));
  const pickedSessions = new Set(pickedItems.map((it) => it.sessionId));
  const pickedTracks = new Set(pickedItems.map((it) => it.track).filter(Boolean));

  const scored = index.items.map((it, i) => ({ it, i, score: dot(prof, index.vectors[i]) }))
    .filter((r) => !picked.has(r.it.id) && r.score > 0.02)
    .sort((a, b) => b.score - a.score);

  const withWhy = (r) => ({ ...r, why: sharedTerms(prof, index.vectors[r.i]) });

  // Your niche: the closest matches.
  const niche = scored.slice(0, 8).map(withWhy);
  const nicheIds = new Set(niche.map((r) => r.it.id));

  // Serendipity: related, but from a different session/track and connected mainly through a rarer shared term.
  const serendipity = scored
    .filter((r) => !nicheIds.has(r.it.id) && !pickedSessions.has(r.it.sessionId) && r.score < (scored[0]?.score || 1) * 0.75)
    .map((r) => {
      const differentTrack = r.it.track && !pickedTracks.has(r.it.track) ? 1.3 : 1;
      return { ...r, surprise: r.score * differentTrack };
    })
    .sort((a, b) => b.surprise - a.surprise)
    .slice(0, 40)
    .filter((r, k, arr) => arr.findIndex((x) => x.it.sessionId === r.it.sessionId) === k) // one per session, for variety
    .slice(0, 6)
    .map(withWhy);

  // Your people: authors whose work sits closest to your interests.
  const people = new Map();
  for (const r of scored.slice(0, 120)) {
    for (const a of r.it.authors) {
      const key = a.id ?? a.name;
      const p = people.get(key) || { name: a.name, affiliation: a.affiliation, score: 0, items: [] };
      p.score += r.score;
      p.items.push(r.it);
      people.set(key, p);
    }
  }
  const pickedAuthors = new Set(pickedItems.flatMap((it) => it.authors.map((a) => a.id ?? a.name)));
  const kindred = [...people.entries()]
    .filter(([k, p]) => !pickedAuthors.has(k) && p.name !== 'Unknown author')
    .map(([, p]) => p)
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  const topTerms = [...prof.entries()].filter(([k]) => !k.startsWith('kw:')).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
  return { niche, serendipity, kindred, topTerms };
}

// How often a set of terms appears in a given year's programme, as a share of all items.
export function trendFor(items, terms) {
  if (!items.length) return { count: 0, share: 0, examples: [] };
  const hits = items.filter((it) => {
    const toks = new Set(tokenize(`${it.title} ${it.abstract} ${it.keywords.join(' ')}`));
    return terms.some((t) => toks.has(t));
  });
  return { count: hits.length, share: hits.length / items.length, examples: hits.slice(0, 3) };
}
