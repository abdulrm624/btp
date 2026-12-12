import { GameEngine, type EngineOptions } from '../src/engine/GameEngine';
import type { Category, Mode } from '../src/engine/rules';
export function harness(options: Partial<EngineOptions> = {}) {
  let now = 0;
  const engine = new GameEngine({ id: 's1', playerKey: 'sam__8', category: 'numbers' as Category, mode: 'normal' as Mode,
    clock: { now: () => now, wall: () => 1700000000000 + now }, development: true, durationMs: 1e9,
    sequence: count => Array.from({ length: count }, (_, i) => i + 1), random: () => 0.2, ...options });
  const advance = (ms: number) => { now += ms; engine.tick(); };
  const input = () => { let guard = 0; while (!['input', 'letter', 'finished'].includes(engine.view.phase)) { advance(20); if (++guard > 20000) throw new Error('State did not reach input'); } };
  const answer = (correct = true) => {
    input(); const expected = engine.expected;
    if (correct) for (const cell of expected) { engine.tap(cell); if (engine.view.phase === 'letter') engine.letter(engine.view.letters[cell]); }
    else engine.tap(Array.from({ length: engine.size ** 2 }, (_, i) => i + 1).find(n => n !== expected[0])!);
  };
  return { engine, advance, input, answer, now: () => now };
}
