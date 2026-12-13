// Everything the visitor sees passes through scrub(). It replaces every trigger
// word (and close spellings) with a neutral mark. It over-matches on purpose:
// hiding an innocent word is fine, showing a trigger word is not.

export const MARK = '•••';

const L = {
  o: '[o0*@]',
  i: '[i1!*]',
  u: '[u*]',
  a: '[a@*]',
  e: '[e3*]',
};

const PATTERNS = [
  // the main word, including censored / misspelled forms (v*mit, vom1t, vommit)
  `v${L.o}m+${L.i}t+\\w*`,
  `v${L.o}m\\b`,
  `p${L.u}k(?:e[sdy]?|ing|ey)\\w*`,
  `b${L.a}rf\\w*`,
  `h${L.u}rl\\w*`,
  `herl\\w*`,
  `(?:throw|threw|thrown|throws|throwing|chuck|chucks|chucked|chucking)[\\s-]*up\\w*`,
  `up[\\s-]*chuck\\w*`,
  `(?:throw|throws|threw|thrown|throwing|bring|brings|brought|bringing|cough|coughs|coughed|coughing|come|comes|came|coming)\\s+(?:\\w+\\s+){0,3}?(?:back\\s+)?up`,
  `t\\*+\\s*u\\*+`,
  `p\\*+k\\w*`,
  `be(?:en|ing)?\\s+s\\*+k?`,
  `retch\\w*`,
  `wretch(?:es|ed|ing)`,
  `regurgitat\\w*`,
  `spew\\w*`,
  `(?:dry[\\s-]*)?heav(?:e|es|ed|ing)`,
  `gag(?:s|ged|ging)?`,
  `nause\\w*`,
  `queas\\w*`,
  `sick\\w*`,
  `emesis`,
  `emet\\w*`,
  `bulimi\\w*`,
  `purg(?:e|es|ed|ing)`,
  `chund\\w*`,
  `ya[ck]k?(?:s|ed|ing)?`,
  `ralph(?:s|ed|ing)`,
  `spit(?:s|ting)?[\\s-]*up`,
  `spit\\w*`,
  `spat`,
  `saliva\\w*`,
  `drool\\w*`,
  `slobber\\w*`,
  `spat[\\s-]*up`,
  `(?:blow|blows|blew|blowing)[\\s-]*chunks`,
  `chunks`,
  `(?:toss|tosses|tossed|tossing|lose|loses|lost|losing)\\s+(?:his|her|their|my|your|its|the)\\s+(?:cookies|lunch|dinner|breakfast)`,
  `stomach\\s+contents`,
  `bile`,
  `technicolou?r\\s+yawn`,
  `🤮|🤢`,
  `v\\*+`, // a viewer's own censoring: "v*"
  `ill(?:ness)?`,
  `unwell`,
  `burp\\w*`,
  `belch\\w*`,
  `stomach\\w*`,
  `tumm(?:y|ies)`,
  `mouth\\w*`,
  `(?:come|comes|came|coming)\\s+(?:back\\s+)?(?:out|up)`,
  // places and things that give the scene away
  `buckets?`,
  `bath[\\s-]*rooms?`,
  `rest[\\s-]*rooms?`,
  `wash[\\s-]*rooms?`,
  `lavator(?:y|ies)`,
  `toilets?`,
  `sinks?`,
  `basins?`,
  `(?:trash|garbage|rubbish|waste)(?:[\\s-]*(?:cans?|bins?|baskets?|bags?))?`,
  `bins?`,
  // the run-up
  `(?:run|runs|ran|running|rush|rushes|rushed|rushing|dash|dashes|dashed|dashing|bolt|bolts|bolted|bolting|sprint|sprints|sprinted|sprinting|hurry|hurries|hurried|hurrying)\\s+(?:off\\s+|out\\s+|over\\s+)?(?:to|towards?|into|for)`,
  `(?:hold|holds|held|holding|pull|pulls|pulled|pulling)\\s+(?:\\w+\\s+){0,3}hair(?:\\s+back)?`,
  `hair[\\s-]*(?:hold\\w*|back)`,
  `(?:cover|covers|covered|covering)\\s+(?:\\w+\\s+){0,2}mouth`,
  `(?:lean|leans|leaned|leaning|bend|bends|bent|bending|double|doubles|doubled|doubling|hunch|hunches|hunched|hunching)\\s+over`,
];

const RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PATTERNS.join('|')})(?![\\p{L}\\p{N}])`, 'giu');

// Extra words hidden only inside viewers' notes: how it looks or sounds, how
// strong it is, how the viewer felt. They are ordinary words, so they are
// left alone in titles and in the "just before" line.
const NOTE_PATTERNS = [
  'into', 'onto',
  'foam\\w*', 'froth\\w*', 'chok\\w*', 'cough\\w*', 'convuls\\w*', 'gargl\\w*', 'splutter\\w*', 'sputter\\w*', 'swallow\\w*',
  // what it is and where it comes from or goes
  'liquid\\w*', 'fluid\\w*', 'substance\\w*', 'stuff', 'mess\\w*', 'puddle\\w*', 'stain\\w*', 'wet',
  'spill\\w*', 'spilt', 'pour\\w*', 'splash\\w*', 'splatter\\w*', 'drip\\w*', 'drool\\w*', 'leak\\w*', 'gush\\w*', 'erupt\\w*', 'expel\\w*', 'eject\\w*',
  '(?:(?:come|comes|came|coming|pours?|flows?|goes|went)\\s+)?(?:out|up)\\s+(?:of|from)\\s+(?:him|her|them|his|their|hers|it|its|my|your|the)(?:sel(?:f|ves))?(?:\\s+(?:nose|body|lips|face))?',
  '(?:all\\s+)?(?:over|on|down)\\s+(?:him|her|them|his|their|it|the)(?:sel(?:f|ves))?\\s*(?:self|selves|shirt|clothes|dress|face|lap|floor|ground|bed|table|shoes|front|chin|hands?)?',
  '(?:make|makes|made|making|force|forces|forced|forcing|get|gets|got|getting|let|lets|letting)\\s+(?:him|her|them|my|your|it|one|their)\\s*(?:self|selves)',
  'induc\\w*', 'self[\\s-]*induc\\w*', 'throat\\w*', '(?:finger|fingers|hand|toothbrush)\\s+(?:down|in)',
  // how long it goes on
  '(?:it\\s+|that\\s+|which\\s+|scene\\s+)?(?:only\\s+|just\\s+)?(?:last|lasts|lasted|lasting|goes\\s+on|went\\s+on|keeps\\s+going|continu\\w*|drags?\\s+on)',
  "(?:it[’']?s\\s+|is\\s+|was\\s+)?(?:(?:very|really|pretty|quite|rather|fairly|so|too|not)\\s+)*(?:long\\w*|short\\w*|length\\w*|fast\\w*|slow\\w*|instant\\w*|drawn[\\s-]*out)",
  '(?:for\\s+|about\\s+|around\\s+|maybe\\s+|like\\s+|only\\s+|just\\s+)*(?:a|an|one|two|three|four|five|ten|few|a\\s+few|a\\s+couple(?:\\s+of)?|couple(?:\\s+of)?|several|some|\\d+(?:\\s*[-–]\\s*\\d+)?)\\s*(?:split[\\s-]*)?(?:seconds?|secs?|s|minutes?|mins?|moments?|whiles?|bit|beat)',
  'duration\\w*', 'ongoing', 'repeated\\w*', 'multiple\\s+times', 'several\\s+times', 'a\\s+lot',
  // what can or can't be seen
  "(?:(?:you|u|we|i|one)\\s+)?(?:(?:just|only|really|actually|mostly|never|still|even|can|could|will|do|does|did|not|no|can[’']?t|cannot|couldn[’']?t|don[’']?t|doesn[’']?t|didn[’']?t|won[’']?t)\\s+){0,4}(?:see|sees|seeing|saw|seen|watch|watches|watching|notice|notices|glimpse\\w*|view\\w*)",
  '(?:(?:it|scene|camera|shot)\\s+)?(?:(?:only|just|mostly|never|not|no|doesn[’\']?t|don[’\']?t|didn[’\']?t|actually|really)\\s+){0,3}(?:show|shows|showed|showing|shown|depict\\w*|display\\w*|reveal\\w*)',
  '(?:no|not|nothing)\\s+actual\\w*', 'actual\\w*', 'visibl\\w*', 'invisibl\\w*', 'obscur\\w*', 'blurr\\w*', 'implied', 'impl(?:y|ies)',
  '(?:in|out\\s+of|off|on)[\\s-]*(?:view|frame|shot|camera|sight)', 'camera\\w*', 'cuts?\\s+away', 'pans?\\s+away',
  // what is about to happen
  "(?:is|are|was|were|she[’']s|he[’']s|they[’']re|i[’']m|it[’']s)?\\s*(?:gonna|going\\s+to|about\\s+to)(?:\\s+be)?",
  '(?:look|looks|looked|seem|seems|seemed|sound|sounds|sounded)\\s+(?:like|as\\s+if|as\\s+though)',
  '(?:start|starts|started|starting|begin|begins|began|beginning|try|tries|tried|trying)\\s+to',
  'almost', 'nearly', 'momentar\\w*', 'sudden\\w*',
  'over\\s+(?:\\w+\\s+){0,2}(?:quick\\w*|fast|soon)',
  'quick\\w*', 'brief\\w*', 'flash\\w*', 'short', 'long', 'prolonged', 'extended',
  'visual\\w*', 'audio\\w*', 'audibl\\w*', 'sounds?', 'nois\\w*', 'hear(?:s|d|ing)?', 'loud\\w*',
  'graphic\\w*', 'explicit\\w*', 'detail\\w*', 'close[\\s-]*ups?', '(?:on|off)[\\s-]*screen', 'shown', 'shows?', 'seen',
  'trigger\\w*', 'bad', 'badly', 'worse', 'worst', 'gross\\w*', 'disgust\\w*', 'nast\\w*', 'awful\\w*', 'horribl\\w*',
  'terribl\\w*', 'intense\\w*', 'sever\\w*', 'rough', 'hard', 'upsetting', 'disturb\\w*',
  'fear\\w*', 'phobi\\w*', 'scar(?:e|es|ed|y|ing)', 'panic\\w*', 'anxi\\w*', 'aware', 'warn\\w*', 'careful',
];
const NOTE_RE = new RegExp('(?<![\\p{L}\\p{N}])(?:' + NOTE_PATTERNS.concat(PATTERNS).join('|') + ')(?![\\p{L}\\p{N}])', 'giu');

function mask(text, re) {
  if (text == null) return '';
  return String(text)
    .replace(re, MARK)
    // collapse runs like "••• and •••" / "•••, •••" into one mark
    .replace(new RegExp(MARK + '(?:\\s*(?:,|/|-|and|or|but|very|really|so|pretty|rather|quite|a|an|the|&)?\\s*' + MARK + ')+', 'g'), MARK)
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export const scrub = (text) => mask(text, RE);
// for viewers' notes: the trigger words plus the extra list above
export const scrubNote = (text) => mask(text, NOTE_RE);

export function hasTrigger(text) {
  RE.lastIndex = 0;
  return RE.test(String(text ?? ''));
}

// ---- timestamps -----------------------------------------------------------

const CLOCK = /\b\d{1,2}:\d{2}(?::\d{2})?\b/g; // 1:23:45, 45:10
const HOUR_MIN = /\b\d{1,2}\s*(?:h|hr|hrs|hour|hours)\s*(?:and\s*)?\d{1,2}(?:\s*(?:m|min|mins|minute|minutes)\b)?(?!\d)/gi; // 1h 12m, 01h17
const MINUTES = /\b\d{1,3}\s*(?:min|mins|minute|minutes)\b(?:\s*(?:mark|in))?/gi; // 47mins, 40 minutes in

// A bare "N minutes" is only a place in the film when it isn't a length of
// time ("came back 2 minutes later", "lasts 5 minutes").
const LENGTH_BEFORE = /(?:\bfor|\bafter|\blast\w*|\bthan|\bwithin|\bevery|\bback|\bto|\d[-–—~])\s*(?:about\s+|around\s+|like\s+|maybe\s+|roughly\s+)?$/i;
const LENGTH_AFTER = /^\s*(?:or\s+(?:so|two|more)\s+)?(?:later|after|long|ago|before|each|of\b|or\b|total)/i;

// Every time mentioned in a note, in order, with where it sits in the text.
export function findTimeSpans(text) {
  const s = String(text ?? '');
  const found = [];
  const free = (a, b) => !found.some((f) => a < f.end && b > f.at);
  for (const re of [CLOCK, HOUR_MIN, MINUTES]) {
    for (const m of s.matchAll(re)) {
      const at = m.index, end = at + m[0].length;
      if (!free(at, end)) continue;
      if (re === MINUTES && (LENGTH_BEFORE.test(s.slice(Math.max(0, at - 24), at)) || LENGTH_AFTER.test(s.slice(end, end + 16)))) continue;
      found.push({ at, end, text: m[0].trim() });
    }
  }
  return found.sort((p, q) => p.at - q.at);
}

export const findTimes = (text) => findTimeSpans(text).map((f) => f.text);

// "01h17" / "47mins" / "1:02:15" -> one tidy clock form: 1:17:00, 47:00
export function toClock(t) {
  const secs = toSeconds(t);
  if (secs == null) return t;
  const two = (n) => String(n).padStart(2, '0');
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), sec = secs % 60;
  return h ? h + ':' + two(m) + ':' + two(sec) : m + ':' + two(sec);
}

// Splits a note into one piece per scene it gives a time for. "3:30 to 3:50"
// is one scene with an end; "Scene 1 – 47mins ... Scene 2 – 01h17 ..." is two.
// Each piece carries the lines written about that time.
export function splitByTime(text) {
  const s = String(text ?? '');
  const spans = findTimeSpans(s);
  const scenes = [];
  for (let i = 0; i < spans.length; i++) {
    const t = spans[i], next = spans[i + 1];
    const scene = { at: t.at, time: toClock(t.text), until: '' };
    if (next && /^\s*(?:to|until|till|til|through|thru|-|–|—)\s*(?:about\s+|around\s+)?$/i.test(s.slice(t.end, next.at))) {
      scene.until = toClock(next.text);
      i++;
    }
    scenes.push(scene);
  }
  if (scenes.length < 2) return scenes.map((sc) => ({ time: sc.time, until: sc.until, text: s }));
  // each scene's text runs from the start of its own line or sentence to the next scene's
  const lineStart = (at) => {
    const cut = Math.max(s.lastIndexOf('\n', at - 1), s.lastIndexOf('. ', at - 1) + 1, s.lastIndexOf('! ', at - 1) + 1);
    return cut < 0 ? 0 : cut + 1;
  };
  const starts = scenes.map((sc) => lineStart(sc.at));
  return scenes.map((sc, i) => {
    let end = s.length;
    for (let j = i + 1; j < scenes.length; j++) if (starts[j] > starts[i]) { end = starts[j]; break; }
    return { time: sc.time, until: sc.until, text: s.slice(starts[i], end).trim() };
  });
}

export function toSeconds(t) {
  let m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t);
  if (m) return m[3] ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2];
  m = /(\d{1,2})\s*h[a-z]*\s*(?:and\s*)?(\d{1,2})/i.exec(t);
  if (m) return +m[1] * 3600 + +m[2] * 60;
  m = /(\d{1,3})\s*min/i.exec(t);
  if (m) return +m[1] * 60;
  return null;
}

// Every season/episode mention in a note, in order. An "episode 5" with no
// season inherits the season mentioned before it in the same note.
export function findEpisodes(text) {
  const s = String(text ?? '');
  const re = /\bS(?:eason)?\s*(\d{1,2})\s*[,:.\-–]?\s*E(?:p(?:isode)?)?\.?\s*(\d{1,3})\b|\b(\d{1,2})x(\d{2,3})\b|\bseason\s*(\d{1,2})\b|\bep(?:isode)?\.?\s*#?(\d{1,3})\b/gi;
  const out = [];
  let season = null;
  for (const m of s.matchAll(re)) {
    if (m[1]) { season = +m[1]; out.push({ at: m.index, season, episode: +m[2] }); }
    else if (m[3]) { season = +m[3]; out.push({ at: m.index, season, episode: +m[4] }); }
    else if (m[5]) {
      season = +m[5];
      out.push({ at: m.index, season, episode: null });
    } else {
      const last = out[out.length - 1];
      // "season 2 ... episode 4": fill in the season-only mention just before
      if (last && last.episode == null && m.index - last.at < 40) last.episode = +m[6];
      else out.push({ at: m.index, season, episode: +m[6] });
    }
  }
  return out;
}

// Splits a note into one piece per episode it mentions.
export function splitByEpisode(text) {
  const s = String(text ?? '');
  const eps = findEpisodes(s);
  if (eps.length === 0) return [{ season: null, episode: null, text: s }];
  return eps.map((e, i) => ({
    season: e.season,
    episode: e.episode,
    text: s.slice(i === 0 ? 0 : e.at, i + 1 < eps.length ? eps[i + 1].at : s.length),
  }));
}
