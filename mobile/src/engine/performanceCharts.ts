import { analysis } from './metrics';
import { MODES } from './rules';
import type { Session } from './types';

export interface ChartSeries {
  id: string;
  title: string;
  type: 'line' | 'bar';
  color: string;
  unit: 's' | 'level' | '%';
  axis: string;
  points: { label: string; value: number }[];
  limit?: number;
  maximum?: number;
}

export function performanceCharts(sessions: Session[], data: ReturnType<typeof analysis>): ChartSeries[] {
  const recent = data.rounds.slice(-150);
  const roundPoints = (value: (round: Session['level_history'][number]) => number) =>
    recent.map((round, index) => ({ label: String(data.rounds.length - recent.length + index + 1), value: value(round) }));
  const lapses = data.lapses.slice(-50);
  const peaks = sessions.slice(-25);
  return [
    { id: 'response-time', title: 'Response time by round', type: 'line', color: '#236aa1', unit: 's', axis: 'Round',
      points: roundPoints(round => round.response_time_ms / 1000), limit: data.rounds.length > 150 ? 150 : undefined },
    { id: 'level-progression', title: 'Level progression', type: 'line', color: '#ba392b', unit: 'level', axis: 'Round',
      points: roundPoints(round => round.level), limit: data.rounds.length > 150 ? 150 : undefined },
    { id: 'mode-accuracy', title: 'Accuracy by game mode', type: 'bar', color: '#247a43', unit: '%', axis: 'Game mode',
      points: data.modes.map(row => ({ label: MODES[row.mode], value: row.accuracy })), maximum: 100 },
    { id: 'peak-level', title: 'Peak level per session', type: 'bar', color: '#6c58a2', unit: 'level', axis: 'Session',
      points: peaks.map((session, index) => ({
        label: String(sessions.length - peaks.length + index + 1), value: session.highest_level_reached,
      })), limit: sessions.length > 25 ? 25 : undefined },
    { id: 'lapse-duration', title: 'Attention lapse durations', type: 'bar', color: '#bc480f', unit: 's', axis: 'Lapse',
      points: lapses.map((value, index) => ({ label: String(data.lapses.length - lapses.length + index + 1), value: value / 1000 })),
      limit: data.lapses.length > 50 ? 50 : undefined },
    { id: 'response-by-level', title: 'Average response time by level', type: 'bar', color: '#157a81', unit: 's', axis: 'Level',
      points: data.levels.map(row => ({ label: String(row.level), value: row.average / 1000 })) },
  ];
}

export function chartCsv(charts: ChartSeries[]) {
  const rows: (string | number)[][] = [['Chart', 'Measure', 'Label', 'Value', 'Unit']];
  for (const chart of charts) {
    for (const point of chart.points) {
      rows.push([chart.title, chart.axis, point.label, Number(point.value.toFixed(9)), chart.unit]);
    }
  }
  const cell = (value: string | number) => typeof value === 'number' ? String(value) : '"' + value.replaceAll('"', '""') + '"';
  return rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

