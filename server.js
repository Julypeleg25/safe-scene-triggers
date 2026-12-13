import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { search, lookup } from './lib/ddd.js';
import { writeCues } from './lib/rewrite.js';
import { scrub, findTimes, splitByEpisode, toSeconds, MARK } from './lib/scrub.js';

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
  const m = /\b(?:right |just |shortly |immediately |soon )?(?:after|following|once)\b\s+([^,.;:!?()\n•]{6,120})/i.exec(masked);
  if (!m) return '';
  const end = m.index + m[0].length;
  // a clause that runs straight into a hidden word is describing the scene
  if (masked.slice(end).trimStart().startsWith(MARK)) return '';
  const clause = m[1].replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '').replace(/\s{2,}/g, ' ').trim();
  if (clause.length < 6) return '';
  return 'After ' + clause + '.';
}

// One viewer report -> one or more moments. Season, episode and time come
// from the report's own fields when present; otherwise they are read out of
// the viewer's note (which itself is never shown).
function toMoments(r, i) {
  const structured = r.season != null || r.episode != null || r.time;
  const segs = structured ? [{ season: null, episode: null, text: r.text }] : splitByEpisode(r.text);
  return segs.map((seg, j) => {
    const fromText = structured ? splitByEpisode(r.text)[0] : seg;
    return {
      id: `${i}.${j}`,
      season: r.season ?? fromText.season,
      episode: r.episode ?? fromText.episode,
      times: r.time ? [r.time] : findTimes(seg.text),
      until: r.until,
      before: r.cue,
      text: seg.text,
      throughout: r.throughout,
    };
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
  for (const m of need) m.before = cues ? cues.get(m.id) || '' : leadUp(m.text);

  // Final safety net: anything that still contains a hidden word is dropped
  // whole, so a half-hidden sentence is never shown.
  const clean = (t) => { const x = scrub(t); return x.includes(MARK) ? '' : x; };
  moments = moments.map((m) => ({
    season: m.season ?? null,
    episode: m.episode ?? null,
    times: m.times.map(clean).filter(Boolean),
    until: clean(m.until),
    before: clean(m.before),
    throughout: m.throughout,
  }));

  // Nothing is silently dropped: reports with no usable place are counted.
  const usable = (m) => m.times.length || m.before || m.season != null || m.episode != null;
  const unplaced = moments.filter((m) => !usable(m)).length;
  const throughout = moments.some((m) => m.throughout);
  moments = moments.filter(usable);

  // merge repeats: several viewers reporting the same time in the same episode
  const seen = new Map();
  for (const m of moments) {
    const key = [m.season, m.episode, m.times.join('|') || m.before].join('#');
    const have = seen.get(key);
    if (!have) seen.set(key, m);
    else {
      have.before ||= m.before;
      have.until ||= m.until;
    }
  }
  moments = [...seen.values()].sort(byPlace);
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
    json(res, err?.status || 500, { error: err?.message === 'missing-key' ? 'missing-key' : 'lookup-failed' });
  }
});

server.listen(PORT, () => console.log(`Safe Scene running on http://localhost:${PORT}`));
