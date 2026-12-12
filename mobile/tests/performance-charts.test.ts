import { expect, jest, test } from '@jest/globals';
import { initialAdaptive } from '../src/younger/policy';
import { YoungerEngine } from '../src/younger/YoungerEngine';
import { analysis } from '../src/engine/metrics';
import { chartCsv, performanceCharts } from '../src/engine/performanceCharts';

test('six charts and CSV use the same observations from a younger-player session', () => {
  let now = 0;
  const engine = new YoungerEngine({
    id: 'young-chart-test', playerKey: 'student', clock: { now: () => now, wall: () => 1700000000000 + now },
    progress: { ...initialAdaptive(), length: 2 }, development: true, sequence: () => [1, 2],
  });
  engine.start();
  for (let steps = 0; engine.view.phase !== 'input' && steps < 300; steps++) {
    if (engine.view.audioRequest) engine.audioDone(engine.view.audioRequest.id);
    now += 20;
    engine.tick();
  }
  expect(engine.view.phase).toBe('input');
  now += 1250;
  engine.tap(1);
  engine.tap(2);
  const sessions = [engine.finish()];
  const charts = performanceCharts(sessions, analysis(sessions));
  expect(charts.map(chart => chart.id)).toEqual([
    'response-time', 'level-progression', 'mode-accuracy', 'peak-level', 'lapse-duration', 'response-by-level',
  ]);
  expect(new Set(charts.map(chart => chart.color)).size).toBe(6);
  expect(charts[0].points).toEqual([{ label: '1', value: 1.25 }]);
  expect(charts[2].points).toEqual([{ label: 'Normal', value: 100 }]);
  expect(charts[4].points).toHaveLength(0);
  const csv = chartCsv(charts);
  expect(csv).toContain('"Response time by round","Round","1",1.25,"s"\r\n');
  expect(csv).toContain('"Average response time by level","Level","2",1.25,"s"\r\n');
  expect(csv).not.toContain('student');
});

const mockRequestDirectory = jest.fn<() => Promise<{ granted: boolean; directoryUri?: string }>>();
const mockCreateFile = jest.fn<(directory: string, name: string, mimeType: string) => Promise<string>>();
const mockWrite = jest.fn<(uri: string, content: string) => Promise<void>>();
jest.mock('expo-file-system/legacy', () => ({
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: (...args: []) => mockRequestDirectory(...args), createFileAsync: (...args: [string, string, string]) => mockCreateFile(...args),
  },
  writeAsStringAsync: (...args: [string, string]) => mockWrite(...args),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo-sharing', () => ({}));

test('Android export writes the CSV after folder selection and blocks it if staff access is revoked', async () => {
  const { exportChartCsv } = jest.requireActual<typeof import('../src/data/chartExport')>('../src/data/chartExport');
  mockRequestDirectory.mockResolvedValue({ granted: true, directoryUri: 'content://folder' });
  mockCreateFile.mockResolvedValue('content://file');
  const checkAccess = jest.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('Access revoked'));
  await expect(exportChartCsv('chart rows', checkAccess)).rejects.toThrow('Access revoked');
  expect(mockCreateFile).not.toHaveBeenCalled();
  const name = await exportChartCsv('chart rows', checkAccess);
  expect(name).toMatch(/^CognitiveAid-graphs-.+\.csv$/);
  expect(mockCreateFile).toHaveBeenCalledWith('content://folder', name!.slice(0, -4), 'text/csv');
  expect(mockWrite).toHaveBeenCalledWith('content://file', '\uFEFFchart rows');
  mockRequestDirectory.mockResolvedValueOnce({ granted: false });
  await expect(exportChartCsv('chart rows', checkAccess)).resolves.toBeUndefined();
  expect(mockCreateFile).toHaveBeenCalledTimes(1);
});

