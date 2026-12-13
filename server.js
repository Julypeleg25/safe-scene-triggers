import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { search, lookup, trending } from './lib/ddd.js';
import { writeCues } from './lib/rewrite.js';
import { scrub, scrubNote, splitByTime, splitByEpisode, toSeconds, MARK } from './lib/scrub.js';

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');

// the only files the site serves
const STATIC = {
  '/index.html': 'text/html; charset=utf-8',
  '/icon.svg': 'image/svg+xml',
  '/apple-touch-icon.png': 'image/png',
  '/icon-192.png': 'image/png',
  '/icon-512.png': 'image/png',
  '/manifest.webmanifest': 'application/manifest+json',
};

// small in-memory cache so repeat lookups are instant and cost nothing
const cache = new Map();
const TTL = 6 * 60 * 60 * 1000;
const SLACK = 30; // seconds between two reports that still count as one scene
async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return value;
}

const num = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : null; };

// season, then episode, then time; unknowns go last
function byPlace(a, b) {
  const k = (v) => (v == null ? 1e9 : v);
  const ta = a.times[0] ? toSeconds(a.times[0]) : null;
  const tb = b.times[0] ? toSeconds(b.times[0]) : null;
  return k(a.season) - k(b.season) || k(a.episode) - k(b.episode) || k(ta) - k(tb);
}

// Pulls a neutral "after ..." lead-up out of a viewer note, or '' if none.
// The clause stops at the first punctuation mark or hidden word, so the
// scene itself is never included.
function leadUp(comment) {
  const masked = scrub(comment);
  const re = /\b(?:right |just |shortly |immediately |soon )?(after|following|once|when|while|as soon as)\b\s+([^,.;:!?()\n•]{6,120})/gi;
  for (const m of masked.matchAll(re)) {
    const end = m.index + m[0].length;
    // a clause that runs straight into a hidden word is describing the scene
    if (masked.slice(end).trimStart().startsWith(MARK)) continue;
    const clause = m[2].replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '').replace(/\s{2,}/g, ' ').trim();
    // the lead-up line follows the stricter list used for notes
    if (clause.length < 6 || scrubNote(clause).includes(MARK)) continue;
    if (/^(when|while)$/i.test(m[1])) {
      // "when ..." only counts as a lead-up at the start of a sentence, and
      // never when it is the viewer talking about themselves
      // (a short run before it is just a heading such as "Scene 2 – 01h17")
      if (m.index > 30 && !/[.!?\n]\s*$/.test(masked.slice(0, m.index))) continue;
      if (/\b(?:i|i[’']m|my|me|u|you|your)\b/i.test(clause)) continue;
    }
    const lead = /^(when|while)$/i.test(m[1]) ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : 'After';
    return lead + ' ' + clause + '.';
  }
  return '';
}

// One viewer report -> one or more moments. Season, episode and time come
// from the report's own fields when present; otherwise they are read out of
// the viewer's note. A note that times several scenes becomes several moments.
function toMoments(r, i) {
  const structured = r.season != null || r.episode != null || r.time;
  const segs = structured ? [{ season: null, episode: null, text: r.text }] : splitByEpisode(r.text);
  return segs.flatMap((seg, j) => {
    const fromText = structured ? splitByEpisode(r.text)[0] : seg;
    const base = { season: r.season ?? fromText.season, episode: r.episode ?? fromText.episode, before: r.cue, throughout: r.throughout };
    if (r.time) return [{ ...base, id: i + '.' + j, times: [r.time], until: r.until, text: seg.text }];
    const scenes = splitByTime(seg.text);
    if (scenes.length === 0) return [{ ...base, id: i + '.' + j, times: [], until: r.until, text: seg.text }];
    return scenes.map((sc, k) => ({ ...base, id: i + '.' + j + '.' + k, times: [sc.time], until: sc.until || r.until, text: sc.text }));
  });
}

async function titleInfo(id) {
  const raw = await lookup(id);
  const title = scrub(raw.name);

  let verdict = 'unknown';
  if (raw.topicFound && raw.yes + raw.no > 0) verdict = raw.yes > raw.no ? 'yes' : raw.yes === raw.no ? 'mixed' : 'no';

  let moments = raw.reports.flatMap(toMoments);

  // Fill in missing cues: Claude if configured, else a simple "after ..." phrase.
  const need = moments.filter((m) => !m.before && m.text);
  const cues = await writeCues(raw.name, need.map((m) => ({ id: m.id, text: m.text })));
  for (const m of need) m.before = cues ? cues.get(m.id) || '' : (m.times.length || m.text.length < 300 ? leadUp(m.text) : '');

  // Final safety net: anything that still contains a hidden word is dropped
  // whole, so a half-hidden sentence is never shown.
  // a note that is nothing but hidden words says nothing, so it is left out
  const note = (t) => { const x = scrubNote(t); return /[\p{L}\p{N}]/u.test(x.replaceAll(MARK, '')) ? x : ''; };
  const clean = (t) => { const x = scrub(t); return x.includes(MARK) ? '' : x; };
  moments = moments.map((m) => ({
    season: m.season ?? null,
    episode: m.episode ?? null,
    times: m.times.map(clean).filter(Boolean),
    until: clean(m.until),
    before: clean(m.before),
    // the viewer's own words, hidden words masked; the page keeps these
    // covered until the visitor asks to see them
    notes: [note(m.text)].filter(Boolean),
    throughout: m.throughout,
  }));

  // Nothing is silently dropped: reports with no usable place are counted.
  const usable = (m) => m.times.length || m.before || m.season != null || m.episode != null;
  // Reports with a note but no place are kept together as one last entry, so
  // their words can still be uncovered; the rest are only counted.
  const loose = moments.filter((m) => !usable(m) && m.notes.length).flatMap((m) => m.notes);
  const unplaced = moments.filter((m) => !usable(m) && !m.notes.length).length;
  const throughout = moments.some((m) => m.throughout);
  moments = moments.filter(usable);

  // Merge repeats. Several viewers often report the same scene with slightly
  // different times, so within one episode (or one film) windows that overlap
  // or sit within SLACK seconds of each other become a single moment.
  const inSeries = moments.some((m) => m.season != null || m.episode != null);
  const addNotes = (into, from) => { for (const n of from.notes) if (!into.notes.includes(n)) into.notes.push(n); };
  const groups = new Map();
  for (const m of moments) {
    const g = [m.season, m.episode].join('#');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(m);
  }
  moments = [];
  for (const group of groups.values()) {
    const placed = !inSeries || group[0].episode != null; // do we know which episode this is?
    const timed = group.filter((m) => m.times.length === 1).sort((x, y) => toSeconds(x.times[0]) - toSeconds(y.times[0]));
    const rest = group.filter((m) => m.times.length !== 1);
    const windows = [];
    for (const m of timed) {
      const start = toSeconds(m.times[0]);
      const end = m.until ? Math.max(toSeconds(m.until), start) : start;
      const last = windows.at(-1);
      const same = last && (placed ? start <= last.end + SLACK : start === last.start);
      if (!same) { windows.push({ m, start, end }); continue; }
      if (end > last.end) { last.end = end; if (m.until) last.m.until = m.until; }
      last.m.before ||= m.before;
      last.m.throughout ||= m.throughout;
      addNotes(last.m, m);
    }
    // A report with no time, in an episode with exactly one known moment, is
    // taken to be about that moment.
    const seen = new Map();
    for (const m of rest) {
      if (placed && !m.times.length && windows.length === 1) {
        windows[0].m.before ||= m.before;
        windows[0].m.throughout ||= m.throughout;
        addNotes(windows[0].m, m);
        continue;
      }
      const key = m.times.join('|') || m.before;
      const have = seen.get(key);
      if (!have) seen.set(key, m);
      else { have.before ||= m.before; have.until ||= m.until; have.throughout ||= m.throughout; addNotes(have, m); }
    }
    moments.push(...windows.map((w) => w.m), ...seen.values());
  }
  moments.sort(byPlace);
  if (loose.length) moments.push({ season: null, episode: null, times: [], until: '', before: '', notes: [...new Set(loose)], throughout: false, loose: true });
  const series = moments.some((m) => m.season != null || m.episode != null);

  return {
    title, source: 'https://www.doesthedogdie.com/media/' + encodeURIComponent(id), year: raw.year, type: scrub(raw.type), poster: raw.poster, verdict, yes: raw.yes, no: raw.no,
    reports: raw.reports.length, reportsOk: raw.reportsOk, unplaced, throughout, series, moments,
  };
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
      if (!q) return json(res, 200, { items: [] });
      const items = await cached('s:' + q.toLowerCase(), () => search(q));
      return json(res, 200, { items: items.map((i) => ({ ...i, name: scrub(i.name), type: scrub(i.type) })) });
    }
    if (url.pathname === '/api/popular') {
      const items = await cached('popular', trending);
      // a title that itself contains a hidden word is left off the home screen
      const safe = items.map((i) => ({ ...i, name: scrub(i.name), type: scrub(i.type) })).filter((i) => !i.name.includes(MARK));
      return json(res, 200, { items: safe.slice(0, 18) });
    }
    const m = /^\/api\/title\/(\d+)$/.exec(url.pathname);
    if (m) return json(res, 200, await cached('t:' + m[1], () => titleInfo(m[1])));

    // Troubleshooting only (start with DEBUG=1): the raw data for one title.
    const dbg = /^\/api\/debug\/(\d+)$/.exec(url.pathname);
    if (dbg && process.env.DEBUG === '1') return json(res, 200, (await lookup(dbg[1], { debug: true })).raw);

    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (STATIC[file]) {
      res.writeHead(200, { 'Content-Type': STATIC[file] });
      return res.end(await readFile(path.join(PUBLIC, file)));
    }
    json(res, 404, { error: 'not-found' });
  } catch (err) {
    console.error(err?.message);
    // the upstream status (a bare number) is passed along to make a failed setup easy to diagnose
    json(res, err?.status || 500, { error: err?.message === 'missing-key' ? 'missing-key' : 'lookup-failed', ...(err?.upstream ? { upstream: err.upstream } : {}) });
  }
});

server.listen(PORT, () => console.log(`Safe Scene running on http://localhost:${PORT}`));
