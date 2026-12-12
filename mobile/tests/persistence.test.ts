import { test, expect } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';
import { Repository, type Sql } from '../src/data/Repository';
import { harness } from './helpers';
function database() {
  const db = new DatabaseSync(':memory:');
  const adapter: Sql = { execSync: sql => db.exec(sql), runSync: (sql, ...args) => db.prepare(sql).run(...args), getAllSync: <T,>(sql: string, ...args: (string | number | null)[]) => db.prepare(sql).all(...args) as T[],
    withTransactionSync(fn) { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
  return { db, adapter, repo: new Repository(adapter) };
}
test('profile identity matches Python; progression and results remain isolated by player/category/mode', () => {
  const { repo } = database(); const a = repo.createPlayer(' Sam ', '8'), b = repo.createPlayer('Lee', '9');
  expect(a.key).toBe('sam__8'); expect(repo.createPlayer('SAM', '8').key).toBe(a.key); expect(repo.profiles()).toHaveLength(2);
  const h = harness({ playerKey: a.key, development: false }); h.answer(); repo.save(h.engine.finish('exited'));
  expect(repo.sessions(a.key)).toHaveLength(1); expect(repo.sessions(b.key)).toHaveLength(0);
  expect(repo.profiles().find(p => p.key === a.key)?.progress['numbers:normal']).toBeDefined(); expect(repo.profiles().find(p => p.key === b.key)?.progress).toEqual({});
});
test('checkpoint upsert, terminal save and database reload never duplicate or regress a session', () => {
  const { repo, adapter } = database(); repo.createPlayer('Sam', '8'); const h = harness();
  repo.save(h.engine.session); h.answer(); repo.save(h.engine.session); const checkpoint = h.engine.session; repo.save(h.engine.finish('exited')); repo.save(checkpoint);
  expect(repo.sessions()).toHaveLength(1); expect(repo.sessions()[0].status).toBe('exited'); expect(repo.sessions()[0].rounds_played).toBe(1);
  const reopened = new Repository(adapter); expect(reopened.recoverInterrupted()).toBe(0); expect(reopened.sessions()).toHaveLength(1);
});
test('process death marks the last checkpoint interrupted without counting suspended time or partial input', () => {
  const { repo, adapter } = database(); repo.createPlayer('Sam', '8'); const h = harness(); h.input(); h.engine.tap(1); repo.save(h.engine.session);
  const duration = h.engine.session.game_duration_ms; h.advance(3600000);
  const reopened = new Repository(adapter); expect(reopened.recoverInterrupted()).toBe(1); expect(reopened.recoverInterrupted()).toBe(0);
  expect(reopened.sessions()[0]).toMatchObject({ status: 'interrupted', game_duration_ms: duration, rounds_played: 0, lapses: [] });
});
test('SQLite rolls back session and progression together if the profile update fails', () => {
  const { repo, adapter } = database(); repo.createPlayer('Sam', '8'); const h = harness(); h.answer();
  const run = adapter.runSync; adapter.runSync = (sql, ...args) => { if (sql.startsWith('UPDATE profiles')) throw new Error('disk full'); return run(sql, ...args); };
  expect(() => repo.save(h.engine.session)).toThrow('disk full'); expect(repo.sessions()).toHaveLength(0); expect(repo.profiles()[0].progress).toEqual({});
});
test('malformed records are retained, warned about, and present in raw backup', () => {
  const { repo, db } = database(); repo.createPlayer('Sam', '8'); const h = harness(); repo.save(h.engine.finish('exited'));
  db.prepare('INSERT INTO sessions(id,player,body) VALUES (?,?,?)').run('broken', 'sam__8', '{bad');
  expect(repo.sessions()).toHaveLength(1); expect(repo.warnings).toHaveLength(1); expect(repo.backup()).toContain('{bad'); expect(db.prepare('SELECT * FROM sessions').all()).toHaveLength(2);
});
test('backup merge validates all rows before writing, preserves existing work, and is idempotent', () => {
  const { repo } = database(); repo.createPlayer('Sam', '8'); const h = harness(); h.answer(); repo.save(h.engine.finish('exited')); const backup = repo.backup();
  const target = database().repo; target.restore(backup); target.restore(backup); expect(target.sessions()).toHaveLength(1); expect(target.profiles()).toHaveLength(1);
  const corrupt = JSON.parse(backup); corrupt.sessions.push({ id: 'x', player: 'sam__8', body: '{}' });
  const empty = database().repo; expect(() => empty.restore(JSON.stringify(corrupt))).toThrow(); expect(empty.profiles()).toHaveLength(0);
  expect(() => target.restore('{broken')).toThrow(); expect(target.sessions()).toHaveLength(1);
});
test('deletion cascades only the selected player; future schema is rejected without clearing data', () => {
  const { repo, db, adapter } = database(); repo.createPlayer('Sam', '8'); repo.createPlayer('Lee', '9'); const h = harness(); repo.save(h.engine.finish('exited'));
  repo.deletePlayer('sam__8'); expect(repo.sessions()).toHaveLength(0); expect(repo.profiles().map(p => p.name)).toEqual(['Lee']);
  db.exec('PRAGMA user_version = 99'); expect(() => new Repository(adapter)).toThrow('newer'); expect(db.prepare('SELECT * FROM profiles').all()).toHaveLength(1);
});



test('accelerated development records cannot change production saved progression', () => {
  const { repo } = database(); repo.createPlayer('Sam', '8'); const h = harness(); for (let i = 0; i < 5; i++) h.answer(); repo.save(h.engine.finish('exited'));
  expect(repo.profiles()[0].progress['numbers:normal']).toBeUndefined(); expect(repo.profiles()[0].progress['numbers:normal:development'].levelIndex).toBe(2);
});

test('creating a player cannot overwrite an unreadable record with the same identity', () => {
  const { repo, db } = database(); db.prepare('INSERT INTO profiles(key,body) VALUES (?,?)').run('sam__8', '{damaged');
  expect(() => repo.createPlayer('Sam', '8')).toThrow('preserved'); expect(repo.backup()).toContain('{damaged');
});
