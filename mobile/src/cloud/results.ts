import type { Session } from '../engine/types';
import { MODES } from '../engine/rules';
import { validSession } from '../data/Repository';

export const DATA_VERSION = 1;
export const APP_VERSION = '2.0.7';
export type Role = 'player' | 'specialist' | 'admin';
export const canReadAnalytics = (role: Role) => role === 'specialist' || role === 'admin';

export interface Summary {
  id: string;
  score: number;
  accuracy: number | null;
  correct: number;
  attempted: number;
  highest: number;
  mode: Session['mode'];
  category: Session['category'];
  durationMs: number;
  startedAt: number;
  endedAt: number;
  status: Exclude<Session['status'], 'running'>;
}

export function basicResult(session: Session): Summary {
  const { id, score, rounds_played: attempted, rounds_correct: correct, highest_level_reached: highest, mode, category } = session;
  return { id, score, accuracy: attempted ? correct / attempted : null, correct, attempted, highest, mode, category,
    durationMs: Math.round(session.game_duration_ms), startedAt: Date.parse(session.started_at),
    endedAt: Date.parse(session.ended_at), status: session.status === 'running' ? 'interrupted' : session.status };
}

// Treat server values as untrusted. Do not copy unknown fields into player views.
export function readSummary(value: Record<string, unknown>): Summary {
  const { id, score, accuracy, correct, attempted, highest, mode, category, durationMs, startedAt, endedAt, status } = value;
  const integers = [score, correct, attempted, highest, durationMs, startedAt, endedAt];
  if (integers.some(n => typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) ||
      typeof id !== 'string' || typeof mode !== 'string' || !Object.hasOwn(MODES, mode) ||
      !['numbers', 'objects', 'pyramid'].includes(String(category)) ||
      !['completed', 'exited', 'interrupted', 'reset', 'lives', 'imported'].includes(String(status)) ||
      (accuracy !== null && (typeof accuracy !== 'number' || accuracy < 0 || accuracy > 1))) {
    throw new Error('A saved summary could not be read.');
  }
  return { id, score, accuracy, correct, attempted, highest, mode, category, durationMs, startedAt, endedAt, status } as Summary;
}

export function analyticsRecord(session: Session) {
  // Engines produce bounded values. A byte cap protects the Firestore document budget
  // even when an old local record is imported.
  if (!validSession(session) || session.level_history.length > 256 || session.lapses.length > 256) throw new Error('The session does not match the gameplay schema.');
  const detail = {
    id: session.id, started_at: session.started_at, ended_at: session.ended_at, status: session.status,
    category: session.category, mode: session.mode, score: session.score, stars: session.stars, lives: session.lives,
    starting_level: session.starting_level, highest_level_reached: session.highest_level_reached,
    stopped_level: session.stopped_level, stopped_grid_size: session.stopped_grid_size,
    game_duration_ms: session.game_duration_ms, wall_duration_ms: session.wall_duration_ms,
    rounds_played: session.rounds_played, rounds_correct: session.rounds_correct,
    level_history: session.level_history, lapses: session.lapses, progress: session.progress, object_layout: session.object_layout,
    development: session.development, experience: session.experience,
    adaptive_policy_version: session.adaptive_policy_version, adaptive_policy: session.adaptive_policy,
    adaptive_progress: session.adaptive_progress, guidance_duration_ms: session.guidance_duration_ms,
    unscored_trials: session.unscored_trials,
  };
  const payload = JSON.stringify(detail);
  if (new TextEncoder().encode(payload).length > 180000) throw new Error('This saved session is too large to upload.');
  return { payload, mode: session.mode, category: session.category, endedAt: Date.parse(session.ended_at),
    roundCount: session.level_history.length, lapseCount: session.lapses.length };
}

export function readAnalytics(id: string, uid: string, payload: unknown): Session {
  if (typeof payload !== 'string' || payload.length > 180000) throw new Error('Invalid analytics document.');
  const value: unknown = JSON.parse(payload);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid analytics record.');
  const session = { ...value, playerKey: uid } as Session;
  if (session.id !== id || !validSession(session) || session.level_history.length > 256 || session.lapses.length > 256) {
    throw new Error('Invalid analytics record.');
  }
  const finite = (n: unknown, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
  const sequence = (values: number[]) => values.length <= 10 && values.every(v => Number.isInteger(v) && v >= -1 && v <= 25);
  if (!finite(session.game_duration_ms, 86400000) || !finite(session.score, 25000) ||
      session.level_history.some(row => !finite(row.response_time_ms, 86400000) || !finite(row.level, 9) ||
        !Object.hasOwn(MODES, row.effective_mode) || !sequence(row.expected_sequence) ||
        !sequence(row.shown_sequence) || !sequence(row.player_sequence)) ||
      session.lapses.some(lapse => !finite(lapse.duration_ms, 86400000) || !Number.isFinite(Date.parse(lapse.started_at)))) {
    throw new Error('Analytics measurements are outside the supported bounds.');
  }
  return session;
}
