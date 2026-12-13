// Talks to the Does the Dog Die API and keeps only the one topic we care
// about. Nothing from other topics ever leaves this file.
//
// Search and title details use the v1.1 endpoints; the individual viewer
// reports (with season, episode, timestamp and cue) come from the v3
// ratings endpoint.

const TOPIC = /vomit|puk(e|ing)|throw(s|ing)?\s+up/i;
const BASE = process.env.DDD_BASE_URL || 'https://www.doesthedogdie.com';

async function ddd(path) {
  const key = process.env.DDD_API_KEY || 'ddd_290274fbd5863bb284929b45b229d1da';
  if (!key) throw Object.assign(new Error('missing-key'), { status: 500 });
  const res = await fetch(BASE + path, {
    headers: { Accept: 'application/json', 'X-API-KEY': key },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw Object.assign(new Error(`upstream-${res.status}`), { status: 502, upstream: res.status });
  return res.json();
}

// Cover art: the API gives either a full URL or a TMDB image path.
function poster(it) {
  const p = it.posterImage || it.poster || it.posterPath || it.poster_path || '';
  if (!p || typeof p !== 'string') return '';
  if (/^https:\/\//.test(p)) return p;
  return 'https://image.tmdb.org/t/p/w342/' + p.replace(/^\/+/, '');
}

export async function search(q) {
  const data = await ddd('/dddsearch?q=' + encodeURIComponent(q));
  return (data.items || []).slice(0, 50).map((it) => ({
    id: it.id,
    name: it.name || '',
    year: it.releaseYear || '',
    type: it.itemType?.name || it.itemTypeName || '',
    poster: poster(it),
  }));
}

// What people are looking up right now: films and shows only.
export async function trending() {
  const data = await ddd('/trending');
  return (Array.isArray(data) ? data : data?.items || [])
    .map((it) => ({
      id: it.id,
      name: it.name || '',
      year: it.releaseYear || '',
      type: it.itemType?.name || it.ItemType?.name || '',
      poster: poster(it),
      adult: it.adult === true,
    }))
    .filter((it) => it.id && it.name && it.poster && !it.adult && /^(movie|tv show)$/i.test(it.type))
    .map(({ adult, ...it }) => it);
}

function isOurTopic(stat) {
  const t = stat.topic || {};
  // narrow on purpose: only the one topic, not e.g. illness topics
  return [t.name, t.doesName, t.notName, stat.topicName].some((s) => s && TOPIC.test(s));
}

const list = (data) =>
  Array.isArray(data) ? data : data?.ratings || data?.items || data?.data || data?.results || [];
const pos = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// h/m/s parts -> "1:02:15" or "24:40"; '' when no time was given
function clock(h, m, s) {
  if ([h, m, s].every((v) => !(Number.isFinite(+v) && +v > 0))) return '';
  const [H, M, S] = [h, m, s].map((v) => Math.max(0, +v || 0));
  const two = (n) => String(n).padStart(2, '0');
  return H > 0 ? `${H}:${two(M)}:${two(S)}` : `${M}:${two(S)}`;
}

async function ratings(id, topicId) {
  try {
    const data = await ddd(`/api/v3/items/${encodeURIComponent(id)}/ratings?topicId=${encodeURIComponent(topicId)}`);
    return { ok: true, raw: data, rows: list(data) };
  } catch (err) {
    console.error('Viewer reports could not be loaded:', err.message);
    return { ok: false, raw: null, rows: [] };
  }
}

export async function lookup(id, { debug = false } = {}) {
  const data = await ddd('/media/' + encodeURIComponent(id));
  const item = data.item || {};
  const stats = (data.topicItemStats || []).filter(isOurTopic);

  let yes = 0, no = 0;
  const reports = [];
  const rawRatings = [];
  let reportsOk = true;

  for (const s of stats) {
    yes += s.yesSum || 0;
    no += s.noSum || 0;
    const topicId = s.topic?.id ?? s.TopicId ?? s.topicId;
    let rows = [];
    if (topicId != null) {
      const r = await ratings(id, topicId);
      reportsOk &&= r.ok;
      rows = r.rows;
      if (debug) rawRatings.push(r.raw);
    }
    for (const r of rows) {
      // a "it doesn't happen" report: the real rows carry yes/no as 1/0
      if (r.isYes === false || r.no === 1 || r.yes === 0) continue;
      reports.push({
        season: pos(r.index1),
        episode: pos(r.index2),
        time: clock(r.position1, r.position2, r.position3),
        until: clock(r.safePosition1, r.safePosition2, r.safePosition3),
        cue: str(r.cueDescription),
        // free text is only ever mined for times and lead-ups, never shown
        text: [str(r.comment), str(r.triggerDescription)].filter(Boolean).join(' '),
        throughout: r.isRampant === true,
      });
    }
    // If the detailed reports are unavailable, fall back to the notes that
    // come with the title itself (usually just the top one).
    if (rows.length === 0) {
      const notes = new Set();
      for (const c of Array.isArray(s.comments) ? s.comments : []) notes.add(str(typeof c === 'string' ? c : c?.comment));
      notes.add(str(s.comment));
      for (const text of notes) if (text) reports.push({ season: null, episode: null, time: '', until: '', cue: '', text, throughout: false });
    }
  }

  return {
    name: item.name || '',
    year: item.releaseYear || '',
    type: item.itemType?.name || '',
    poster: poster(item),
    topicFound: stats.length > 0,
    yes,
    no,
    reports,
    reportsOk,
    ...(debug ? { raw: { topicItemStats: stats, ratings: rawRatings } } : {}),
  };
}
