import type { Sql } from '../data/Repository';
import type { Session } from '../engine/types';

export type UploadStatus = 'pending' | 'synced' | 'failed';
interface UploadRow {
  id: string;
  body: string | null;
  attempts: number;
  status: UploadStatus;
  retry_at: number;
}

export class UploadQueue {
  constructor(private db: Sql, private scope: string, private now = Date.now) {
    db.execSync(`CREATE TABLE IF NOT EXISTS hosted_uploads (
      scope TEXT NOT NULL, id TEXT NOT NULL, body TEXT, attempts INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending', retry_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(scope,id));
      CREATE INDEX IF NOT EXISTS hosted_uploads_due ON hosted_uploads(scope,status,retry_at);
      CREATE TABLE IF NOT EXISTS hosted_imports (old_owner TEXT PRIMARY KEY, destination TEXT NOT NULL);`);
  }
  enqueue(session: Session) {
    if (session.status === 'running' || session.development) return;
    this.db.runSync('INSERT OR IGNORE INTO hosted_uploads(scope,id,body) VALUES (?,?,?)',
      this.scope, session.id, JSON.stringify(session));
  }
  status(id: string): UploadStatus | undefined {
    return this.db.getAllSync<Pick<UploadRow, 'status'>>(
      'SELECT status FROM hosted_uploads WHERE scope=? AND id=?', this.scope, id)[0]?.status;
  }
  retry() {
    this.db.runSync("UPDATE hosted_uploads SET status='pending', attempts=0, retry_at=0 WHERE scope=? AND status IN ('pending','failed')", this.scope);
  }
  async flush(send: (session: Session) => Promise<void>, active: () => boolean) {
    const rows = this.db.getAllSync<UploadRow>(
      "SELECT id,body,attempts,status,retry_at FROM hosted_uploads WHERE scope=? AND status='pending' AND retry_at<=? ORDER BY rowid LIMIT 5",
      this.scope, this.now());
    for (const row of rows) {
      if (!active()) return;
      try {
        await send(JSON.parse(row.body!) as Session);
        if (!active()) return;
        this.db.runSync("UPDATE hosted_uploads SET status='synced',body=NULL WHERE scope=? AND id=?", this.scope, row.id);
      } catch (error) {
        if (!active()) return;
        const attempts = row.attempts + 1;
        const code = (error as { code?: string } | null)?.code;
        const failed = !code || ['permission-denied', 'invalid-argument', 'failed-precondition'].includes(code);
        this.db.runSync('UPDATE hosted_uploads SET status=?,attempts=?,retry_at=? WHERE scope=? AND id=?',
          failed ? 'failed' : 'pending', attempts,
          this.now() + Math.min(300000, 2000 * 2 ** Math.min(attempts, 8)), this.scope, row.id);
      }
    }
    return rows.length;
  }
  migrate(oldOwner: string, sessions: Session[]) {
    this.db.withTransactionSync(() => {
      const existing = this.db.getAllSync<{ destination: string }>(
        'SELECT destination FROM hosted_imports WHERE old_owner=?', oldOwner)[0];
      if (existing && existing.destination !== this.scope) throw new Error('These local records were linked to a different account or organisation.');
      this.db.runSync('INSERT OR IGNORE INTO hosted_imports(old_owner,destination) VALUES (?,?)', oldOwner, this.scope);
      for (const session of sessions) this.enqueue(session);
    });
  }
}
