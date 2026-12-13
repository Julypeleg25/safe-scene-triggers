import test from 'node:test';
import assert from 'node:assert/strict';
import { scrub, hasTrigger, findTimes, findEpisode } from '../lib/scrub.js';

const nasty = [
  'He vomits in the sink at 45:10', 'VOMITING everywhere', 'she pukes', 'puking sounds', 'he barfed',
  'hurls over the railing', 'throws up twice', 'threw up', 'throwing-up noises', 'upchucks', 'retching heard',
  'dry heaving', 'spews', 'gags a lot', 'feels nauseous', 'nausea', 'gets sick in the car', 'is sickened',
  'v*mit', 'vom1t', 'vommits', 'blows chunks', 'loses his lunch', 'regurgitates', 'emetophobia warning', '🤮',
  'queasy', 'spits up', 'Vomit.', 'projectile-vomiting', 'herling',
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
  assert.equal(findEpisode('S2E4 near the end'), 'Season 2, episode 4');
  assert.equal(findEpisode('season 3, episode 10'), 'Season 3, episode 10');
});
