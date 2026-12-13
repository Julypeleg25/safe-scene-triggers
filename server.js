import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { search, lookup } from './lib/ddd.js';
import { rewrite } from './lib/rewrite.js';
import { scrub, findTimes, findEpisode, toSeconds, MARK } from './lib/scrub.js';

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');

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

function byTime(a, b) {
  const x = a.time ? toSeconds(a.time) : null;
  const y = b.time ? toSeconds(b.time) : null;
  if (x == null || y == null) return 0;
  return x - y;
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

// Fallback when Claude isn't configured: times plus any lead-up we can find.
function timesOnly(comments) {
  return comments.map((c) => ({ time: findTimes(c)[0] || '', moreTimes: findTimes(c).slice(1), episode: findEpisode(c), before: leadUp(c) }));
}

async function titleInfo(id) {
  const raw = await lookup(id);
  const title = scrub(raw.name);

  let verdict = 'unknown';
  if (raw.topicFound && raw.yes + raw.no > 0) verdict = raw.yes > raw.no ? 'yes' : raw.yes === raw.no ? 'mixed' : 'no';

  let moments = [];
  let mode = 'none';
  if (raw.comments.length) {
    const ai = await rewrite(raw.name, raw.comments);
    if (ai) {
      mode = 'rewritten';
      moments = ai.map((m) => ({ ...m, moreTimes: [] }));
    } else {
      mode = 'times';
      moments = timesOnly(raw.comments);
    }
  }

  // Final safety net: a lead-up that still contains any hidden word is dropped
  // whole, so a half-hidden sentence is never shown.
  const clean = (t) => { const x = scrub(t); return x.includes(MARK) ? '' : x; };
  moments = moments
    .map((m) => ({
      time: clean(m.time),
      moreTimes: (m.moreTimes || []).map(clean).filter(Boolean),
      episode: clean(m.episode),
      before: clean(m.before),
    }))
    .filter((m) => m.time || m.before);
  if (moments.every((m) => !m.episode)) moments.sort(byTime);

  return { title, year: raw.year, type: scrub(raw.type), verdict, yes: raw.yes, no: raw.no, moments, mode };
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

    if (url.pathname === '/' || url.pathname === '/index.html') {
      const html = await readFile(path.join(PUBLIC, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    json(res, 404, { error: 'not-found' });
  } catch (err) {
    console.error(err?.message);
    json(res, err?.status || 500, { error: err?.message === 'missing-key' ? 'missing-key' : 'lookup-failed' });
  }
});

server.listen(PORT, () => console.log(`Safe Scene running on http://localhost:${PORT}`));
