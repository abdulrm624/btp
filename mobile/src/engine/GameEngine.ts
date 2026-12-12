import { allowedModes, expectedSequence, isLetter, LEVELS, LAPSE_MS, MIXED_POOL, MODES, rotation, SESSION_MS, TIERS, type Category, type Mode } from './rules';
import { OBJECT_LAYOUT, objectCount } from './floating';
import type { GameView, Progress, Session, Status } from './types';
export interface Clock { now(): number; wall(): number }
export interface EngineOptions {
  id: string; playerKey: string; category: Category; mode: Mode; progress?: Partial<Progress>;
  clock: Clock; random?: () => number; durationMs?: number; timingScale?: number;
  deferStart?: boolean; sequence?: (count: number, cells: number) => number[]; development?: boolean;
}
const clamp = (v: unknown, min: number, max: number, fallback: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : fallback;
export function normalizeProgress(p: Partial<Progress> = {}, category: Category): Progress {
  p = p && typeof p === 'object' ? p : {};
  return { levelIndex: clamp(p.levelIndex, 1, 8, 1), tier: category === 'numbers' ? clamp(p.tier, 0, 2, 0) : 0, completed: category === 'numbers' ? clamp(p.completed, 0, 3, 0) : 0 };
}
export function sample<T>(items: T[], count: number, random: () => number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.min(i, Math.max(0, Math.floor(random() * (i + 1)))); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, count);
}
/** One monotonic state machine. No React effects, timers, storage, or animation callbacks. */
export class GameEngine {
  readonly options: EngineOptions;
  startedMono: number;
  startedWall: number;
  readonly duration: number;
  readonly scale: number;
  readonly random: () => number;
  view: GameView;
  private deadline = 0;
  private step = 0;
  private inputStarted = 0;
  private lastActivity: number;
  private history: Session['level_history'] = [];
  private lapses: Session['lapses'] = [];
  private final: Session | null = null;
  private expandPending = false;
  private activated = false;
  private finishAfterFeedback: "completed" | "lives" | null = null;
  constructor(options: EngineOptions) {
    if (!allowedModes(options.category).includes(options.mode)) throw new Error('Unsupported category/mode');
    this.options = options;
    this.startedMono = options.clock.now(); this.startedWall = options.clock.wall();
    this.lastActivity = this.startedMono;
    // Accelerated scenarios require an explicit development flag. Release callers never set it.
    this.duration = options.development ? (options.durationMs ?? SESSION_MS) : SESSION_MS;
    this.scale = options.development ? (options.timingScale ?? 1) : 1;
    this.random = options.random ?? Math.random;
    const p = normalizeProgress(options.progress, options.category);
    this.view = { ...p, phase: 'ready', sequence: [], selected: [], letters: {}, highlight: null,
      effectiveMode: options.mode, rotation: 0, streak: 0, recovery: false, recoveryTarget: 0,
      score: 0, stars: 0, lives: 3, highest: p.levelIndex + 1, remaining: this.duration,
      message: '', trial: 0, revision: 0 };
    if (!options.deferStart) this.start();
  }
  start() {
    if (this.activated || this.final) return;
    this.activated = true; this.startedMono = this.options.clock.now(); this.startedWall = this.options.clock.wall(); this.lastActivity = this.startedMono; this.beginRound();
  }
  private changed() { this.view = { ...this.view, revision: this.view.revision + 1 }; }
  private after(ms: number) { this.deadline = this.options.clock.now() + ms * this.scale; }
  get size() { return this.options.category === 'objects' ? 3 : TIERS[this.view.tier]; }
  get targetCount() { return this.options.category === 'objects' ? objectCount(this.view.levelIndex + 1) : this.size ** 2; }
  get expected() { return expectedSequence(this.view.sequence, this.view.effectiveMode); }
  get progress(): Progress { const { levelIndex, tier, completed } = this.view; return { levelIndex, tier, completed }; }
  get session(): Session {
    if (this.final) return this.final;
    const now = this.options.clock.now();
    return { id: this.options.id, playerKey: this.options.playerKey, started_at: new Date(this.startedWall).toISOString(),
      ended_at: new Date(this.startedWall + now - this.startedMono).toISOString(), status: 'running',
      mode: this.options.mode, category: this.options.category, score: this.view.score, stars: this.view.stars,
      lives: this.view.lives, starting_level: normalizeProgress(this.options.progress, this.options.category).levelIndex + 1,
      highest_level_reached: this.view.highest, stopped_level: this.view.levelIndex + 1, stopped_grid_size: this.size,
      game_duration_ms: this.activated ? Math.max(0, now - this.startedMono) : 0, wall_duration_ms: this.activated ? Math.max(0, this.options.clock.wall() - this.startedWall) : 0,
      rounds_played: this.history.length, rounds_correct: this.history.filter(r => r.correct).length,
      level_history: [...this.history], lapses: [...this.lapses],
      ...(this.options.category === 'objects' ? { object_layout: OBJECT_LAYOUT } : {}), progress: this.progress, development: !!this.options.development };
  }
  private closeLapse(now: number) {
    const duration = this.activated ? now - this.lastActivity : 0;
    if (duration >= LAPSE_MS) this.lapses.push({ start_ms: this.startedWall + this.lastActivity - this.startedMono,
      started_at: new Date(this.startedWall + this.lastActivity - this.startedMono).toISOString(), duration_ms: duration, trigger: 'no_input_idle' });
  }
  activity() {
    if (this.final) return;
    const now = this.options.clock.now(); this.closeLapse(now); this.lastActivity = now;
  }
  private beginRound() {
    if (this.final) return;
    const v = this.view;
    v.rotation = 0; v.turnAngle = undefined; v.selected = []; v.letters = {}; v.enteredLetters = {}; this.step = 0;
    v.effectiveMode = this.options.mode === 'mixed' ? MIXED_POOL[Math.min(MIXED_POOL.length - 1, Math.floor(this.random() * MIXED_POOL.length))] : this.options.mode;
    const count = Math.min(LEVELS[v.levelIndex].count, this.targetCount);
    v.sequence = this.options.development && this.options.sequence ? this.options.sequence(count, this.targetCount) : sample(Array.from({ length: this.targetCount }, (_, i) => i + 1), count, this.random);
    if (v.sequence.length !== count || new Set(v.sequence).size !== count || v.sequence.some(n => n < 1 || n > this.targetCount)) throw new Error('Invalid development sequence');
    if (isLetter(v.effectiveMode)) {
      const letters = sample('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), count, this.random);
      v.sequence.forEach((cell, index) => { v.letters[cell] = letters[index]; });
    }
    v.phase = 'show'; v.highlight = v.sequence[0]; v.trial++;
    v.roundLevelIndex = v.levelIndex;
    v.message = `Watch ${count} ${this.options.category === 'objects' ? 'shapes' : 'cells'}.`;
    this.after(LEVELS[v.levelIndex].showMs); this.changed();
  }
  /** Call from a single scheduler. A delayed frame never skips a stimulus. */
  tick() {
    if (this.final || !this.activated) return;
    const v = this.view, now = this.options.clock.now();
    v.remaining = Math.max(0, this.duration - (now - this.startedMono));
    if (v.phase === 'result' && this.finishAfterFeedback) {
      if (now >= this.deadline) this.finish(this.finishAfterFeedback);
      return;
    }
    if (v.phase === 'rotating' && now < this.deadline) {
      v.turnAngle = rotation(v.effectiveMode) * (1 - (this.deadline - now) / (400 * this.scale));
      this.changed();
      return;
    }
    if (v.remaining === 0 && ['result', 'expanding'].includes(v.phase)) { this.finish('completed'); return; }
    if (now < this.deadline || ['input', 'letter'].includes(v.phase)) return;
    switch (v.phase) {
      case 'show': v.highlight = null; v.phase = 'gap'; this.after(LEVELS[v.levelIndex].gapMs); break;
      case 'gap':
        this.step++;
        if (this.step < v.sequence.length) { v.phase = 'show'; v.highlight = v.sequence[this.step]; this.after(LEVELS[v.levelIndex].showMs); }
        else if (this.options.category === 'objects') { v.phase = 'breathing'; this.after(1000); }
        else this.afterPresentation();
        break;
      case 'breathing': this.enterInput(); break;
      case 'rotating': v.rotation = rotation(v.effectiveMode); v.turnAngle = undefined; v.phase = 'rotatePause'; this.after(700); break;
      case 'rotatePause': this.enterInput(); break;
      case 'result':
        if (this.expandPending) { this.expandPending = false; v.tier++; v.levelIndex = 1; v.completed = 0; v.streak = 0; v.phase = 'expanding'; v.message = `The board is now ${this.size} × ${this.size}.`; this.after(2000); }
        else this.beginRound();
        break;
      case 'expanding': this.beginRound(); break;
    }
    this.changed();
  }
  private afterPresentation() {
    const v = this.view;
    if (rotation(v.effectiveMode)) { v.phase = 'rotating'; v.message = `The grid turns ${rotation(v.effectiveMode)}° clockwise.`; this.after(400); }
    else this.enterInput();
  }
  private enterInput() {
    const v = this.view; v.phase = 'input'; this.inputStarted = this.options.clock.now();
    v.message = `${isLetter(v.effectiveMode) ? 'Tap a cell, then enter its letter' : (v.rotation ? 'Tap the moved cells' : 'Tap the sequence')}${['reverse', 'reverse_rot90', 'reverse_rot180', 'letter_reverse'].includes(v.effectiveMode) ? ' in reverse order.' : ' in the same order.'}`;
  }
  tap(cell: number, trial = this.view.trial) {
    if (this.final) return;
    this.tick(); this.activity(); const v = this.view;
    if (trial !== v.trial || v.phase !== 'input' || !Number.isInteger(cell) || cell < 1 || cell > this.targetCount || v.selected.includes(cell)) return;
    v.selected = [...v.selected, cell];
    if (cell !== this.expected[v.selected.length - 1]) this.evaluate(false);
    else if (isLetter(v.effectiveMode)) { v.phase = 'letter'; v.message = 'Which letter appeared here?'; }
    else if (v.selected.length === v.sequence.length) this.evaluate(true);
    this.changed();
  }
  letter(value: string, trial = this.view.trial) {
    if (this.final) return;
    this.tick(); this.activity(); const v = this.view;
    if (trial !== v.trial || v.phase !== 'letter' || !/^[a-z]$/i.test(value)) return;
    const cell = v.selected[v.selected.length - 1];
    const entered = value.toUpperCase();
    v.enteredLetters = { ...v.enteredLetters, [cell]: entered };
    if (entered !== v.letters[cell]) { v.selected = [...v.selected, -1]; this.evaluate(false); }
    else if (v.selected.length === v.sequence.length) this.evaluate(true);
    else { v.phase = 'input'; v.message = 'Good. Tap the next cell.'; }
    this.changed();
  }
  private evaluate(correct: boolean) {
    const v = this.view, level = v.levelIndex + 1;
    this.history.push({ level, correct, response_time_ms: Math.max(0, this.options.clock.now() - this.inputStarted),
      sequence_length: v.sequence.length, mode: this.options.mode, effective_mode: v.effectiveMode,
      game_type_label: MODES[v.effectiveMode], expected_sequence: this.expected, shown_sequence: [...v.sequence],
      player_sequence: [...v.selected], grid_rotation_degrees: v.rotation, grid_size: this.size,
      consecutive_correct_before: v.streak,
      ...(this.options.category === 'objects' ? { visible_objects: this.targetCount } : {}) });
    v.phase = 'result'; v.highlight = null; v.highest = Math.max(v.highest, level);
    if (correct) { v.score += LEVELS[v.levelIndex].count * 10; v.stars++; } else v.lives--;
    const endStatus = !v.lives ? 'lives' : this.options.clock.now() - this.startedMono >= this.duration ? 'completed' : null;
    if (endStatus) {
      if (v.enteredLetters && Object.keys(v.enteredLetters).length > 0) {
        this.finishAfterFeedback = endStatus;
        v.message = correct ? 'Well done! Round complete.' : 'That answer did not match. Round complete.';
        this.after(1500);
      } else {
        if (endStatus === 'lives') v.message = 'Session complete. Thank you for playing.';
        this.finish(endStatus);
      }
      return;
    }
    if (correct) {
      v.streak++; const required = v.recovery ? 4 : 5;
      v.message = `Well done! ${v.streak}/${required} ${v.recovery ? 'to recover' : 'toward the next level'}.`;
      if (v.streak >= required) {
        v.streak = 0;
        if (v.recovery) { v.recovery = false; v.levelIndex = Math.min(8, v.recoveryTarget); v.recoveryTarget = 0; v.message = `Recovery complete. Back to level ${v.levelIndex + 1}.`; }
        else if (v.levelIndex < 8) {
          v.levelIndex++; v.completed++; v.highest = Math.max(v.highest, v.levelIndex + 1);
          this.expandPending = this.options.category === 'numbers' && v.completed >= 4 && v.tier < 2;
          v.message = `Level ${level} complete. ${this.expandPending ? 'A larger board is next.' : `Next is level ${v.levelIndex + 1}.`}`;
        } else v.message = 'Well done! Keep going at level 9.';
      }
    } else {
      const trial = v.streak + 1; v.streak = 0;
      if (trial >= 3) v.message = `Let's try level ${level} again.`;
      else {
        v.recovery = true; v.recoveryTarget = v.levelIndex; v.levelIndex = Math.max(1, v.levelIndex - 1);
        v.message = `Let's practise at level ${v.levelIndex + 1}. Four correct rounds bring you back.`;
      }
    }
    this.after(1500);
  }
  finish(status: Exclude<Status, 'running'> = 'exited') {
    if (this.final) return this.final;
    this.closeLapse(this.options.clock.now());
    this.final = { ...this.session, status };
    this.view.phase = 'finished'; this.view.highlight = null; this.changed();
    return this.final;
  }
}


