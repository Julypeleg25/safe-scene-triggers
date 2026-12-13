import test from 'node:test';
import assert from 'node:assert/strict';
import { scrub, scrubNote, hasTrigger, findTimes, splitByEpisode } from '../lib/scrub.js';

const nasty = [
  'He vomits in the sink at 45:10', 'VOMITING everywhere', 'she pukes', 'puking sounds', 'he barfed',
  'hurls over the railing', 'throws up twice', 'threw up', 'throwing-up noises', 'upchucks', 'retching heard',
  'dry heaving', 'spews', 'gags a lot', 'feels nauseous', 'nausea', 'gets sick in the car', 'is sickened',
  'v*mit', 'vom1t', 'vommits', 'blows chunks', 'loses his lunch', 'regurgitates', 'emetophobia warning', '🤮',
  'queasy', 'spits up', 'Vomit.', 'projectile-vomiting', 'herling',
  'into a bucket', 'the bathroom', 'over the toilet', 'runs to the door', 'ran toward the car', 'holding her hair',
  'holds her hair back', 'one of the twins v* after', 'gets ill', 'covers her mouth', 'leans over', 'the trash can',
];
test('every trigger phrase is masked', () => {
  for (const s of nasty) {
    const out = scrub(s);
    assert.ok(out.includes('•••'), `not masked: ${s} -> ${out}`);
    assert.ok(!hasTrigger(out), `still has trigger: ${s} -> ${out}`);
  }
});
test('neutral text is left alone', () => {
  for (const s of ['After the wedding toast in the kitchen', 'They board the boat at night', 'Thursday upload'])
    assert.equal(scrub(s), s);
});
test('times and episodes', () => {
  assert.deepEqual(findTimes('at 1:02:15 and again at 45:10'), ['1:02:15', '45:10']);
  assert.deepEqual(findTimes('around 1h 12m, then 40 minutes in'), ['1h 12m', '40 minutes in']);
  const ep = (t) => splitByEpisode(t).map((x) => [x.season, x.episode]);
  assert.deepEqual(ep('S2E4 near the end'), [[2, 4]]);
  assert.deepEqual(ep('season 3, episode 10'), [[3, 10]]);
  assert.deepEqual(ep('S1E3 at 12:40. Also 2x05 at 30:10, and episode 7'), [[1, 3], [2, 5], [2, 7]]);
  assert.deepEqual(ep('no place given'), [[null, null]]);
});
test('notes hide the extra words, titles do not', () => {
  const out = scrubNote('one of them goes into a room, visual and audio, over very quick. It triggered me pretty bad');
  for (const w of ['into', 'visual', 'audio', 'quick', 'trigger', 'bad']) assert.ok(!out.toLowerCase().includes(w), w + ' -> ' + out);
  assert.equal(scrub('Breaking Bad'), 'Breaking Bad');
  assert.equal(scrub('Into the Wild'), 'Into the Wild');
});
