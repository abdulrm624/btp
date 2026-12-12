import { describe, test, expect } from '@jest/globals';
import { GameEngine, normalizeProgress } from '../src/engine/GameEngine';
import { expectedSequence, LEVELS, MODES, FULL_MODES, position, rotation, type Mode } from '../src/engine/rules';
import { summarize, continuousLapses } from '../src/engine/metrics';
import { objectArea, objectCount, objectPositions } from '../src/engine/floating';
import { harness } from './helpers';

describe('mode parity', () => {
  test.each(FULL_MODES.filter(m => m !== 'mixed') as Mode[])('%s scores correct identities in the correct order', mode => {
    const h = harness({ mode }); h.input();
    expect(h.engine.view.rotation).toBe(rotation(mode));
    expect(h.engine.expected).toEqual(expectedSequence([1, 2], mode));
    h.advance(500); h.answer();
    expect(h.engine.session.rounds_correct).toBe(1); expect(h.engine.view.score).toBe(20); expect(h.engine.view.stars).toBe(1);
    expect(h.engine.session.level_history[0].response_time_ms).toBe(500);
  });
  test.each([3, 4, 5])('clockwise mappings are bijective at size %s', size => {
    for (const degrees of [0, 90, 180, 270]) expect(new Set(Array.from({ length: size ** 2 }, (_, i) => position(i + 1, size, degrees).join(','))).size).toBe(size ** 2);
    expect(position(1, size, 90)).toEqual([0, size - 1]); expect(position(size, size, 90)).toEqual([size - 1, size - 1]);
    expect(position(1, size, 180)).toEqual([size - 1, size - 1]);
  });
  test('rotation spends 400 ms turning and 700 ms settling; input remains blocked', () => {
    const h = harness({ mode: 'rotate_90' });
    h.advance(920); h.advance(430); h.advance(920); h.advance(430);
    expect(h.engine.view.phase).toBe('rotating'); h.engine.tap(1); expect(h.engine.view.selected).toEqual([]);
    h.advance(399); expect(h.engine.view.phase).toBe('rotating'); h.advance(1); expect(h.engine.view.phase).toBe('rotatePause');
    h.advance(699); expect(h.engine.view.phase).toBe('rotatePause'); h.advance(1); expect(h.engine.view.phase).toBe('input');
  });
  test('letters hide after stimulus, require click then one alphabetic letter, and reject wrong letters', () => {
    const h = harness({ mode: 'letter_assoc' }); h.engine.letter('A'); expect(h.engine.view.selected).toEqual([]); h.input();
    expect(h.engine.view.highlight).toBeNull(); h.engine.tap(1); expect(h.engine.view.phase).toBe('letter'); h.engine.tap(2); expect(h.engine.view.selected).toEqual([1]);
    h.engine.letter('ab'); expect(h.engine.view.phase).toBe('letter');
    h.engine.letter(h.engine.view.letters[1].toLowerCase()); expect(h.engine.view.phase).toBe('input');
    h.engine.tap(2); h.engine.letter(h.engine.view.letters[2] === 'Z' ? 'Y' : 'Z'); expect(h.engine.session.rounds_correct).toBe(0); expect(h.engine.session.rounds_played).toBe(1); expect(h.engine.view.lives).toBe(2);
  });
  test('mixed reselects every round from exactly the Python pool', () => {
    let random = 0; const h = harness({ mode: 'mixed', random: () => random }); const seen = [h.engine.view.effectiveMode];
    for (const n of [0.21, 0.41, 0.61, 0.81]) { h.answer(); random = n; h.input(); seen.push(h.engine.view.effectiveMode); }
    expect(seen).toEqual(['normal', 'reverse', 'rotate_90', 'rotate_180', 'letter_assoc']); expect(h.engine.view.levelIndex).toBe(1);
  });
  test('objects supports only normal/reverse and adds 1 second breathing time', () => {
    expect(() => harness({ category: 'objects', mode: 'mixed' })).toThrow(); const h = harness({ category: 'objects' });
    h.advance(920); h.advance(430); h.advance(920); h.advance(430); expect(h.engine.view.phase).toBe('breathing');
    h.advance(999); expect(h.engine.view.phase).toBe('breathing'); h.advance(1); expect(h.engine.view.phase).toBe('input');
  });
  test('source difficulty table and non-repeating sequence generation', () => {
    expect(LEVELS.map(l => [l.count, l.showMs, l.gapMs])).toEqual([[1,1000,500],[2,920,430],[3,850,380],[4,780,330],[5,710,290],[6,650,250],[7,590,220],[8,530,200],[9,470,180]]);
    const e = new GameEngine({ id: 'id', playerKey: 'p', category: 'numbers', mode: 'normal', clock: { now: () => 0, wall: () => 0 }, progress: { levelIndex: 8, tier: 2 } });
    expect(e.view.sequence).toHaveLength(9); expect(new Set(e.view.sequence).size).toBe(9);
  });
});
describe('progression and timing', () => {
  test('five consecutive successes advance; four completed levels expand and reset to level 2', () => {
    const h = harness(); for (let i = 0; i < 20; i++) h.answer();
    expect(h.engine.view.levelIndex).toBe(5); expect(h.engine.view.highest).toBe(6);
    h.advance(1500); expect(h.engine.view.phase).toBe('expanding'); expect(h.engine.size).toBe(4); expect(h.engine.view.levelIndex).toBe(1);
    h.advance(2000); expect(h.engine.view.phase).toBe('show'); expect(h.engine.view.completed).toBe(0);
  });
  test('early error demotes, four successes recover, later error restarts same level', () => {
    const h = harness({ progress: { levelIndex: 4 } }); h.answer(false); expect(h.engine.view.levelIndex).toBe(3); expect(h.engine.view.recoveryTarget).toBe(4);
    for (let i = 0; i < 4; i++) h.answer(); expect(h.engine.view.levelIndex).toBe(4); expect(h.engine.view.recovery).toBe(false);
    h.answer(); h.answer(); h.answer(false); expect(h.engine.view.levelIndex).toBe(4); expect(h.engine.view.recovery).toBe(false); expect(h.engine.view.streak).toBe(0);
  });
  test('repeated early recovery error replaces target; third error ends without further progression', () => {
    const h = harness({ progress: { levelIndex: 5 } }); h.answer(false); h.answer(false); expect(h.engine.view.levelIndex).toBe(3); expect(h.engine.view.recoveryTarget).toBe(4);
    h.answer(false); expect(h.engine.view.phase).toBe('finished'); expect(h.engine.session.status).toBe('lives'); expect(h.engine.session.rounds_played).toBe(3);
  });
  test('level 2 floor and saved progress validation', () => {
    const h = harness(); h.answer(false); expect(h.engine.view.levelIndex).toBe(1); expect(h.engine.view.recovery).toBe(true);
    expect(normalizeProgress({ levelIndex: -8, tier: 99, completed: 7 }, 'numbers')).toEqual({ levelIndex: 1, tier: 2, completed: 3 });
    expect(normalizeProgress({ tier: 2, completed: 3 }, 'objects')).toEqual({ levelIndex: 1, tier: 0, completed: 0 });
  });
  test('four minute boundary finishes current round and stops all future state changes', () => {
    const h = harness({ development: false }); h.input(); h.advance(240000 - h.now() - 1); expect(h.engine.view.phase).toBe('input'); h.advance(1); expect(h.engine.view.remaining).toBe(0); expect(h.engine.view.phase).toBe('input');
    h.answer(); expect(h.engine.session.status).toBe('completed'); const snapshot = JSON.stringify(h.engine.session); h.engine.tap(8); h.engine.letter('Z'); h.advance(100000); expect(JSON.stringify(h.engine.session)).toBe(snapshot);
  });
  test('late timer does not skip stimuli and production ignores acceleration options', () => {
    const h = harness({ development: false, durationMs: 1, timingScale: 0.01 }); expect(h.engine.duration).toBe(240000); expect(h.engine.scale).toBe(1);
    h.advance(2000); expect(h.engine.view.phase).toBe('gap'); h.advance(430); expect(h.engine.view.phase).toBe('show'); expect(h.engine.view.highlight).not.toBeNull();
  });
  test.each(['reset', 'exited', 'interrupted'] as const)('%s finalizes once and stale tick/input cannot modify results', status => {
    const h = harness(); h.input(); h.answer(); const s = h.engine.finish(status); h.advance(100000); h.engine.tap(2); expect(h.engine.finish('completed')).toBe(s); expect(s.status).toBe(status); expect(s.rounds_played).toBe(1);
  });
});
describe('metrics and floating stimuli', () => {
  test.each([7999, 8000, 8001])('lapse threshold includes full interval at %s ms', ms => {
    const h = harness(); h.advance(ms); h.engine.activity(); expect(h.engine.session.lapses.length).toBe(ms < 8000 ? 0 : 1);
    if (ms >= 8000) expect(h.engine.session.lapses[0].duration_ms).toBe(ms);
    h.engine.activity(); expect(h.engine.session.lapses.length).toBe(ms < 8000 ? 0 : 1);
  });
  test('progress index uses whole correct rounds, lapse totals and weighted lifetime aggregation', () => {
    const h = harness(); h.input(); h.advance(1000); h.answer(); h.advance(9000); h.engine.activity(); const first = h.engine.finish('exited');
    const h2 = harness(); h2.input(); h2.advance(2000); h2.answer(false); const second = h2.engine.finish('exited');
    const stats = summarize([first, second]); expect(stats.rounds).toBe(2); expect(stats.correct).toBe(1); expect(stats.accuracy).toBe(50); expect(stats.averageResponse).toBe(1500);
    expect(stats.progressIndex).toBe(stats.duration - stats.lapseTime); expect(stats.longestLapse).toBe(9000);
  });
  test('zero denominators and no lapses display unavailable metrics', () => {
    const s = summarize([]); expect(s.accuracy).toBeNull(); expect(s.errorRate).toBeNull(); expect(s.progressIndex).toBeNull(); expect(s.averageResponse).toBeNull(); expect(s.averageLapse).toBeNull();
    const h = harness(); h.answer(false); expect(summarize([h.engine.finish('exited')]).progressIndex).toBeNull();
  });
  test('continuous lapse graph merges adjacent intervals while preserving raw totals', () => {
    const h = harness(); h.advance(8000); h.engine.activity(); h.advance(9000); h.engine.activity(); const lapses = h.engine.session.lapses;
    expect(continuousLapses(lapses)).toEqual([17000]); expect(lapses.reduce((n, l) => n + l.duration_ms, 0)).toBe(17000);
  });
  test('Objects grows from four to nine moving, separated, bounded targets', () => {
    expect([2,3,4,5,6,7,8,9].map(objectCount)).toEqual([4,5,6,7,8,9,9,9]);
    for (const [width, height] of [[260,240],[320,460],[720,800]]) {
      let areaSize = 0;
      for (let level = 2; level <= 9; level++) {
        const area = objectArea(level, width, height);
        expect(area.width * area.height).toBeGreaterThanOrEqual(areaSize);
        areaSize = area.width * area.height;
        const first = objectPositions(level, area.width, area.height, 0);
        const later = objectPositions(level, area.width, area.height, 150);
        expect(first).toHaveLength(objectCount(level));
        expect(later.map(shape => shape.id)).toEqual(first.map(shape => shape.id));
        for (const [i, shape] of later.entries()) {
          expect(Math.hypot(shape.x - first[i].x, shape.y - first[i].y)).toBeGreaterThan(0);
          expect(shape.x).toBeGreaterThanOrEqual(0);
          expect(shape.y).toBeGreaterThanOrEqual(0);
          expect(shape.x + shape.size).toBeLessThanOrEqual(area.width);
          expect(shape.y + shape.size).toBeLessThanOrEqual(area.height);
          expect(shape.size).toBeGreaterThanOrEqual(48);
          for (const next of later.slice(i + 1)) {
            expect(Math.abs(next.x - shape.x) >= shape.size || Math.abs(next.y - shape.y) >= shape.size).toBe(true);
          }
        }
      }
    }
  });
  test('Objects level two presents two of the four visible identities', () => {
    const h = harness({ category: 'objects', sequence: () => [4, 3] });
    expect(h.engine.targetCount).toBe(4);
    expect(h.engine.view.sequence).toEqual([4, 3]);
    h.input();
    h.engine.tap(5);
    expect(h.engine.view.selected).toEqual([]);
    h.answer();
    expect(h.engine.session.level_history[0]).toMatchObject({ visible_objects: 4, sequence_length: 2, correct: true });
  });
});


test('deferred start ignores navigation delay and starts the first full stimulus on activation', () => {
  const h = harness({ deferStart: true }); h.advance(100000); expect(h.engine.view.phase).toBe('ready'); expect(h.engine.session.game_duration_ms).toBe(0);
  h.engine.start(); h.advance(919); expect(h.engine.view.phase).toBe('show'); h.advance(1); expect(h.engine.view.phase).toBe('gap'); expect(h.engine.session.game_duration_ms).toBe(920);
});
test('grid expands through 5×5 and objects never expand', () => {
  const h = harness(); for (let i = 0; i < 40; i++) h.answer(); h.input(); expect(h.engine.size).toBe(5); expect(h.engine.view.levelIndex).toBe(1);
  const objects = harness({ category: 'objects' }); for (let i = 0; i < 20; i++) objects.answer(); objects.input(); expect(objects.engine.size).toBe(3); expect(objects.engine.view.levelIndex).toBe(5);
});

test('a touch or letter callback captured in an older trial cannot answer the current one', () => {
  const h = harness({ mode: 'letter_assoc' }); const oldTrial = h.engine.view.trial; h.answer(); h.input();
  h.engine.tap(h.engine.expected[0], oldTrial); expect(h.engine.view.selected).toEqual([]);
  h.engine.tap(h.engine.expected[0]); const phase = h.engine.view.phase; h.engine.letter(h.engine.view.letters[h.engine.expected[0]], oldTrial); expect(h.engine.view.phase).toBe(phase);
});
test('incomplete or null saved progress safely uses the original initial difficulty', () => {
  expect(normalizeProgress(null as unknown as {}, 'numbers')).toEqual({ levelIndex: 1, tier: 0, completed: 0 });
});
