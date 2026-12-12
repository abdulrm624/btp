import { test, expect } from '@jest/globals';
import reference from './python-reference.json';
import { expectedSequence, position, type Mode } from '../src/engine/rules';
import { harness } from './helpers';
import { summarize } from '../src/engine/metrics';
test.each(reference.answers)('Python answer reference: $mode', ({ mode, sequence, expected }) => { expect(expectedSequence(sequence, mode as Mode)).toEqual(expected); });
test.each(reference.rotations)('Python rotation reference: $size grid, $degrees degrees', ({ size, degrees, positions }) => {
  for (const [id, expected] of Object.entries(positions)) expect(position(+id, size, degrees)).toEqual(expected);
});
test.each(reference.progression)('Python progression reference: $label', ({ initial, correct, expected }) => {
  const h = harness({ progress: { levelIndex: initial.levelIndex } }); Object.assign(h.engine.view, initial); h.answer(correct);
  expect({ levelIndex: h.engine.view.levelIndex, streak: h.engine.view.streak, recovery: h.engine.view.recovery, recoveryTarget: h.engine.view.recoveryTarget }).toEqual(expected);
});
test.each(reference.progress_index)('Python progress index reference: $duration/$lapse/$correct', ({ duration, lapse, correct, expected }) => {
  const h = harness(); const session = h.engine.finish('exited');
  session.game_duration_ms = duration; session.rounds_correct = correct;
  session.lapses = lapse ? [{ start_ms: 0, started_at: '', duration_ms: lapse, trigger: 'no_input_idle' }] : [];
  expect(summarize([session]).progressIndex).toBe(expected);
});
