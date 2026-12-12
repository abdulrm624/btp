import type { Lapse, Session } from './types';
export const seconds = (ms: number | null) => ms == null ? 'N/A' : `${(ms / 1000).toFixed(1)} s`;
export const percent = (value: number | null) => value == null ? 'N/A' : `${value.toFixed(1)}%`;
export function summarize(sessions: Session[]) {
  const rounds = sessions.reduce((n, s) => n + s.rounds_played, 0);
  const correct = sessions.reduce((n, s) => n + s.rounds_correct, 0);
  const history = sessions.flatMap(s => s.level_history);
  const lapses = sessions.flatMap(s => s.lapses);
  const response = history.reduce((n, r) => n + r.response_time_ms, 0);
  const duration = sessions.reduce((n, s) => n + s.game_duration_ms, 0);
  const lapseTime = lapses.reduce((n, l) => n + l.duration_ms, 0);
  const active = Math.max(0, duration - lapseTime);
  return { sessions: sessions.length, rounds, correct, accuracy: rounds ? correct / rounds * 100 : null,
    errorRate: rounds ? (rounds - correct) / rounds * 100 : null, totalResponse: response,
    averageResponse: rounds ? response / rounds : null, duration, active, lapseCount: lapses.length,
    lapseTime, averageLapse: lapses.length ? lapseTime / lapses.length : null,
    longestLapse: lapses.length ? Math.max(...lapses.map(l => l.duration_ms)) : null,
    progressIndex: correct ? active / correct : null, best: Math.max(0, ...sessions.map(s => s.score)),
    highest: sessions.length ? Math.max(...sessions.map(s => s.highest_level_reached)) : null };
}
/** Dashboard-only merging matches Python's 1.5 second adjacency window. Raw totals stay unchanged. */
export function continuousLapses(lapses: Lapse[]): number[] {
  const intervals: [number, number][] = [], fallback: number[] = [];
  for (const l of lapses) {
    if (l.duration_ms <= 0) continue;
    const start = Number.isFinite(l.start_ms) ? l.start_ms : Date.parse(l.started_at);
    if (Number.isFinite(start)) intervals.push([start, start + l.duration_ms]); else fallback.push(l.duration_ms);
  }
  intervals.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of intervals) {
    const prev = merged[merged.length - 1];
    if (prev && start <= prev[1] + 1500) prev[1] = Math.max(prev[1], end); else merged.push([start, end]);
  }
  return [...merged.map(([start, end]) => end - start), ...fallback];
}
export function analysis(sessions: Session[]) {
  const rounds = sessions.flatMap(s => s.level_history);
  const modes = [...new Set(rounds.map(r => r.effective_mode))].map(mode => {
    const rows = rounds.filter(r => r.effective_mode === mode);
    return { mode, total: rows.length, accuracy: rows.filter(r => r.correct).length / rows.length * 100 };
  });
  const levels = [...new Set(rounds.map(r => r.level))].sort((a, b) => a - b).map(level => {
    const rows = rounds.filter(r => r.level === level);
    return { level, total: rows.length, accuracy: rows.filter(r => r.correct).length / rows.length * 100,
      average: rows.reduce((n, r) => n + r.response_time_ms, 0) / rows.length };
  });
  return { rounds, modes, levels, lapses: continuousLapses(sessions.flatMap(s => s.lapses)) };
}
