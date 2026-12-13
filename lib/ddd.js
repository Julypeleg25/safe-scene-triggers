// Talks to the Does the Dog Die API (v1.1) and keeps only the one topic we
// care about. Nothing from other topics ever leaves this file.

const TOPIC = /vomit|puk(e|ing)|throw(s|ing)?\s+up/i;

const BASE = process.env.DDD_BASE_URL || 'https://www.doesthedogdie.com';

async function ddd(path) {
  const key = process.env.DDD_API_KEY ?? 'ddd_290274fbd5863bb284929b45b229d1da';
  if (!key) throw Object.assign(new Error('missing-key'), { status: 500 });
  const res = await fetch(BASE + path, {
    headers: { Accept: 'application/json', 'X-API-KEY': key },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw Object.assign(new Error(`upstream-${res.status}`), { status: 502 });
  return res.json();
}

export async function search(q) {
  const data = await ddd('/dddsearch?q=' + encodeURIComponent(q));
  return (data.items || []).slice(0, 20).map((it) => ({
    id: it.id,
    name: it.name || '',
    year: it.releaseYear || '',
    type: it.itemType?.name || it.itemTypeName || '',
  }));
}

function isOurTopic(stat) {
  const t = stat.topic || {};
  // narrow on purpose: only the one topic, not e.g. illness topics
  return [t.name, t.doesName, t.notName, stat.topicName].some((s) => s && TOPIC.test(s));
}

export async function lookup(id) {
  const data = await ddd('/media/' + encodeURIComponent(id));
  const item = data.item || {};
  const stats = (data.topicItemStats || []).filter(isOurTopic);

  let yes = 0, no = 0;
  const comments = [];
  for (const s of stats) {
    yes += s.yesSum || 0;
    no += s.noSum || 0;
    const list = Array.isArray(s.comments) ? s.comments : [];
    for (const c of list) {
      const text = typeof c === 'string' ? c : c?.comment;
      if (text && text.trim()) comments.push(text.trim());
    }
    if (typeof s.comment === 'string' && s.comment.trim() && !comments.includes(s.comment.trim())) {
      comments.push(s.comment.trim());
    }
  }

  return {
    name: item.name || '',
    year: item.releaseYear || '',
    type: item.itemType?.name || '',
    topicFound: stats.length > 0,
    yes,
    no,
    comments,
  };
}
