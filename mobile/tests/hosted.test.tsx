import React from 'react';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import { parseSetup, fetchSetup } from '../src/cloud/setup';
import { UploadQueue } from '../src/cloud/queue';
import { basicResult, readSummary } from '../src/cloud/results';
import type { Cursor, StudentDirectory } from '../src/cloud/firebase';
import type { Session } from '../src/engine/types';
import type { Sql } from '../src/data/Repository';
import { harness } from './helpers';
import Summary from '../src/app/summary';
import Analytics from '../src/app/analytics';

const mockSetup = { version: 1, organisation: 'Example School', firebase: {
  projectId: 'example-school', apiKey: 'AIza' + 'A'.repeat(35), appId: '1:123456789:web:0123456789abcd',
  authDomain: 'example-school.firebaseapp.com',
} };
const game = harness({ development: false });
game.answer();
const mockCompleted = game.engine.finish('completed');
let mockRole = 'player';
const mockStudents = jest.fn<(uid: string, options: StudentDirectory, cursor?: Cursor) =>
  Promise<{ rows: unknown[]; next?: Cursor }>>();
const mockCloud = { setup: mockSetup, auth: { currentUser: { uid: 'student' } }, students: mockStudents };
const mockRefresh = jest.fn<() => Promise<string>>();
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), push: jest.fn() } }));
jest.mock('../src/cloud/access', () => ({ useHosted: () => ({
  role: mockRole, user: { uid: 'student' }, refreshRole: mockRefresh,
  cloud: mockCloud,
}) }));
jest.mock('../src/cloud/firebase', () => ({ errorMessage: (error: Error) => error.message }));
jest.mock('../src/cloud/sync', () => ({ useSync: () => ({ queue: { status: () => 'pending' } }) }));
jest.mock('../src/ui/Model', () => ({ useModel: () => ({ engine: { session: mockCompleted } }) }));
afterEach(() => { mockRole = 'player'; jest.clearAllMocks(); });

function database() {
  const db = new DatabaseSync(':memory:');
  const sql: Sql = {
    execSync: command => db.exec(command),
    runSync: (command, ...args) => db.prepare(command).run(...args),
    getAllSync: <T,>(command: string, ...args: (string | number | null)[]) => db.prepare(command).all(...args) as T[],
    withTransactionSync(task) { db.exec('BEGIN'); try { task(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
  return { db, sql };
}

test('setup rejects malformed links, unsupported versions, credentials and mixed projects', async () => {
  const request = jest.fn<typeof fetch>();
  await expect(fetchSetup('http://example.test/setup.json', request)).rejects.toThrow('HTTPS');
  await expect(fetchSetup('https://user:password@example.test/setup.json', request)).rejects.toThrow('HTTPS');
  expect(request).not.toHaveBeenCalled();
  expect(() => parseSetup({ ...mockSetup, version: 2 })).toThrow('unsupported');
  expect(() => parseSetup({ ...mockSetup, firebase: { ...mockSetup.firebase, privateKey: 'bad' } })).toThrow('Unexpected');
  expect(() => parseSetup({ ...mockSetup, firebase: { ...mockSetup.firebase, authDomain: 'other.firebaseapp.com' } })).toThrow('settings');
  request.mockResolvedValue(new Response(JSON.stringify(mockSetup)));
  await expect(fetchSetup('https://example.test/setup.json', request)).resolves.toEqual(mockSetup);
  const [, options] = request.mock.calls[0];
  expect(options?.credentials).toBe('omit');
  expect(options?.headers).toEqual({ Accept: 'application/json' });
});

test('player results explicitly exclude trial data, lapses and policy internals', () => {
  const summary = basicResult(mockCompleted);
  expect(Object.keys(summary).sort()).toEqual([
    'id','score','accuracy','correct','attempted','highest','mode','category','durationMs','startedAt','endedAt','status',
  ].sort());
  expect(readSummary({ ...summary, lapses: ['restricted'], level_history: ['restricted'] })).toEqual(summary);
});

test('completion renders basic results immediately while upload is pending', async () => {
  const page = await render(<Summary />);
  for (const label of ['Score','Accuracy','Correct rounds','Highest level','Session duration','Play Again','Home']) {
    expect(page.getByText(label)).toBeTruthy();
  }
  expect(page.getByText('Saved on this device. Waiting to sync.')).toBeTruthy();
  expect(page.queryByText(/lapse|response time|student analytics/i)).toBeNull();
});

test('direct staff route denies a Player and clears student data when staff access is lost', async () => {
  const page = await render(<Analytics />);
  expect(page.getByText(/access denied/i)).toBeTruthy();
  expect(mockStudents).not.toHaveBeenCalled();
  mockRole = 'specialist';
  mockStudents.mockResolvedValue({ rows: [{ uid: 'other', name: 'Test Student', age: 12 }] });
  await page.rerender(<Analytics />);
  expect(await page.findByText('Test Student · age 12')).toBeTruthy();
  mockRole = 'player';
  await page.rerender(<Analytics />);
  expect(page.queryByText('Test Student · age 12')).toBeNull();
});

test('student directory loads on open and retains search, sort and age when paging', async () => {
  mockRole = 'admin';
  const first = { uid: 'a', name: 'Asha', age: 8 };
  const second = { uid: 'b', name: 'Avery', age: 9 };
  const cursor = { id: 'a' } as Cursor;
  mockStudents.mockResolvedValue({ rows: [first, second] })
    .mockResolvedValueOnce({ rows: [first, second] })
    .mockResolvedValueOnce({ rows: [], next: undefined })
    .mockResolvedValueOnce({ rows: [first] })
    .mockResolvedValueOnce({ rows: [first], next: cursor })
    .mockResolvedValueOnce({ rows: [second] });

  const page = await render(<Analytics />);
  expect(await page.findByText('Asha · age 8')).toBeTruthy();
  expect(mockStudents).toHaveBeenLastCalledWith('student', { search: '', sort: 'name', age: 'all' }, undefined);
  const input = page.getByLabelText('Search student names');
  await fireEvent.changeText(input, '  A  ');
  await fireEvent.press(page.getByText('Search'));
  expect(await page.findByText('No students match this search or age filter.')).toBeTruthy();
  expect(mockStudents).toHaveBeenLastCalledWith('student', { search: 'A', sort: 'name', age: 'all' }, undefined);

  await fireEvent.press(page.getByRole('radio', { name: 'Youngest first' }));
  await page.findByText('Asha · age 8');
  await fireEvent.press(page.getByRole('radio', { name: 'Under 10' }));
  await fireEvent.press(await page.findByText('More students'));
  expect(await page.findByText('Avery · age 9')).toBeTruthy();
  expect(page.getByText('Asha · age 8')).toBeTruthy();
  expect(mockStudents).toHaveBeenLastCalledWith('student', { search: 'A', sort: 'youngest', age: 'under10' }, cursor);

  await fireEvent.press(page.getByText('Reset search and filters'));
  await page.findByText('Avery · age 9');
  expect(page.getByText('All students')).toBeTruthy();
  expect(page.getByLabelText('Search student names').props.value).toBe('');
  expect(mockStudents).toHaveBeenLastCalledWith('student', { search: '', sort: 'name', age: 'all' }, undefined);
});

test('offline upload survives reopening, isolates other users and projects, and deduplicates', async () => {
  const { sql, db } = database();
  let now = 0;
  try {
    const queue = new UploadQueue(sql, 'project-a/student-a', () => now);
    queue.enqueue(mockCompleted);
    queue.enqueue(mockCompleted);
    const offline = jest.fn<() => Promise<void>>().mockRejectedValue({ code: 'unavailable' });
    await queue.flush(offline, () => true);
    expect(offline).toHaveBeenCalledTimes(1);
    expect(queue.status(mockCompleted.id)).toBe('pending');
    const online = jest.fn<(session: Session) => Promise<void>>().mockResolvedValue(undefined);
    const reopened = new UploadQueue(sql, 'project-a/student-a', () => now);
    await reopened.flush(online, () => true);
    expect(online).not.toHaveBeenCalled();
    now = 5000;
    await new UploadQueue(sql, 'project-a/student-b').flush(online, () => true);
    await new UploadQueue(sql, 'project-b/student-a').flush(online, () => true);
    expect(online).not.toHaveBeenCalled();
    await reopened.flush(online, () => true);
    expect(online).toHaveBeenCalledWith(mockCompleted);
    expect(reopened.status(mockCompleted.id)).toBe('synced');
    await reopened.flush(online, () => true);
    expect(online).toHaveBeenCalledTimes(1);
  } finally { db.close(); }
});

test('lost permission keeps local data for retry and legacy imports bind to one destination', async () => {
  const { sql, db } = database();
  try {
    const queue = new UploadQueue(sql, 'project-a/student-a');
    queue.migrate('verified-legacy-owner', [mockCompleted]);
    queue.migrate('verified-legacy-owner', [mockCompleted]);
    expect(() => new UploadQueue(sql, 'project-b/student-a').migrate('verified-legacy-owner', [mockCompleted])).toThrow('different');
    await queue.flush(async () => { throw { code: 'permission-denied' }; }, () => true);
    expect(queue.status(mockCompleted.id)).toBe('failed');
    queue.retry();
    await queue.flush(async () => {}, () => true);
    expect(queue.status(mockCompleted.id)).toBe('synced');
  } finally { db.close(); }
});
