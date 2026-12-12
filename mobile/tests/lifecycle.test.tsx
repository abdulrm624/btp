import { jest, test, expect, afterEach } from '@jest/globals';
import React, { useEffect } from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { ModelProvider, useModel } from '../src/ui/Model';
import type { Repository } from '../src/data/Repository';
import type { Session } from '../src/engine/types';
jest.mock('../src/data/native', () => ({ getRepository: jest.fn() }));
jest.mock('../src/data/auth', () => ({ analyticsAuth: { lock: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'lifecycle-test' }));
afterEach(() => { jest.restoreAllMocks(); });
test('board-ready activation, foreground interruption, durable checkpoint and scheduler cleanup', async () => {
  const saves: Session[] = []; let now = 0, tick: (() => void) | undefined;
  jest.spyOn(performance, 'now').mockImplementation(() => now);
  jest.spyOn(global, 'setInterval').mockImplementation(callback => { tick = () => callback(); return 42 as unknown as ReturnType<typeof setInterval>; });
  const cancel = jest.spyOn(global, 'clearInterval').mockImplementation(() => {});
  const repo = { setting: () => 'sam__8', profiles: () => [{ key: 'sam__8', name: 'Sam', age: '12', created_at: '', progress: {} }], save: (s: Session) => saves.push(s) } as unknown as Repository;
  let model: ReturnType<typeof useModel> | undefined;
  let change: ((state: AppStateStatus) => void) | undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, callback) => { change = state => callback(state); return { remove: jest.fn() }; });
  function Probe() { const m = useModel(); useEffect(() => { model = m; }, [m]); return <Text>{m.view?.phase ?? 'idle'}</Text>; }
  const ui = await render(<ModelProvider repo={repo}><Probe /></ModelProvider>);
  await act(async () => { model!.start('numbers', 'normal'); });
  expect(model!.engine!.view.phase).toBe('ready'); await act(async () => { now = 5000; tick!(); }); expect(model!.engine!.session.game_duration_ms).toBe(0);
  await act(async () => { model!.activate(); }); expect(model!.engine!.view.phase).toBe('show');
  await act(async () => { now += 3000; tick!(); }); const elapsed = model!.engine!.session.game_duration_ms;
  await act(async () => { change!('background'); }); expect(model!.engine!.session.status).toBe('interrupted');
  await act(async () => { now += 600000; tick!(); change!('active'); });
  expect(model!.engine!.session.game_duration_ms).toBe(elapsed); expect(model!.engine!.session.lapses).toHaveLength(0); expect(saves.at(-1)?.status).toBe('interrupted');
  await act(async () => { model!.start('numbers', 'normal'); model!.activate(); });
  await act(async () => { model!.engine!.finish('lives'); tick!(); });
  expect(model!.view?.phase).toBe('finished'); expect(saves.at(-1)?.status).toBe('lives');
  await ui.unmount(); expect(cancel).toHaveBeenCalledWith(42);
});



