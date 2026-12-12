import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { Body } from '../ui/common';
import type { Repository } from '../data/Repository';
import type { Profile, Session } from '../engine/types';
import { normalizeProgress } from '../engine/GameEngine';
import { normalizeAdaptive } from '../younger/policy';
import { basicResult } from './results';
import type { ProgressRecord } from './firebase';
import { newer } from './firebase';
import { UploadQueue } from './queue';
import { useHosted } from './access';

function restoreProgress(repo: Repository, profile: Profile, checkpoints: ProgressRecord[]) {
  const sessions = repo.sessions(profile.key);
  const next = { ...profile, progress: { ...profile.progress } };
  const updates: [string, string][] = [];
  for (const record of checkpoints) {
    const key = record.category + ':' + record.mode;
    const slot = 'cloud-progress.' + key;
    const saved = repo.setting(slot);
    const last = saved ? JSON.parse(saved) as ProgressRecord : undefined;
    if (!newer(record, last)) continue;
    const localNewer = sessions.some(session => !session.development &&
      session.mode === record.mode && session.category === record.category &&
      (session.status === 'running' || newer({ endedAt: Date.parse(session.ended_at), sessionId: session.id }, record)));
    if (localNewer) continue;
    if (record.category === 'pyramid') {
      const recent = typeof record.progress.recent === 'string' ? Array.from(record.progress.recent, c => c === '1') : [];
      next.adaptive = normalizeAdaptive({ ...record.progress, recent });
    } else {
      next.progress[key] = normalizeProgress(record.progress, record.category);
    }
    updates.push([slot, JSON.stringify({ endedAt: record.endedAt, sessionId: record.sessionId })]);
  }
  if (!updates.length) return false;
  repo.db.withTransactionSync(() => {
    repo.db.runSync('UPDATE profiles SET body=? WHERE key=? AND owner=?', JSON.stringify(next), next.key, repo.owner);
    for (const [slot, value] of updates) repo.setting(slot, value);
  });
  return true;
}

interface SyncState { queue: UploadQueue; revision: number; retry(): void }
const Sync = createContext<SyncState | null>(null);
export function useSync() {
  const state = useContext(Sync);
  if (!state) throw new Error('Gameplay sync is unavailable.');
  return state;
}

export function SyncProvider({ repo, children, onProgress }: {
  repo: Repository; children: React.ReactNode; onProgress(): void;
}) {
  const { cloud, user } = useHosted();
  const [error, onError] = useState<unknown>();
  const queue = useMemo(() => new UploadQueue(repo.db, repo.owner), [repo]);
  const [revision, setRevision] = useState(0);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    let busy = false;
    const active = () => mounted && cloud.auth.currentUser?.uid === user.uid;
    const flush = async () => {
      if (busy || !active() || AppState.currentState === 'background') return;
      busy = true;
      try {
        const processed = await queue.flush(session => cloud.upload(user.uid, session), active);
        if (processed && active()) setRevision(n => n + 1);
      } catch (error) { onError(error); }
      finally { busy = false; }
    };
    const pull = async () => {
      try {
        const checkpoints = await cloud.progress(user.uid);
        pendingProgress = false;
        if (!active()) return;
        const profile = repo.profiles()[0];
        if (profile && restoreProgress(repo, profile, checkpoints)) onProgress();
      } catch { /* Play continues with progress already saved on this device. */ }
    };
    let pendingProgress = true;
    let nextPull = Date.now() + 30000;
    const timer = setInterval(() => {
      void flush();
      if (pendingProgress && Date.now() >= nextPull) {
        nextPull = Date.now() + 30000;
        void pull();
      }
    }, 5000);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') { void flush(); void pull(); }
    });
    void flush(); void pull();
    return () => { mounted = false; clearInterval(timer); sub.remove(); };
  }, [cloud, user.uid, queue, repo, onProgress, retryCount]);

  return <Sync.Provider value={{ queue, revision, retry: () => { queue.retry(); setRetryCount(n => n + 1); } }}>
    {error == null ? null : <Body>Your results are saved. The upload queue needs attention.</Body>}
    {children}
  </Sync.Provider>;
}

export function localResults(repo: Repository, queue: UploadQueue) {
  return repo.sessions().filter(session => session.status !== 'running' && !session.development)
    .map(session => ({ summary: basicResult(session), status: queue.status(session.id) ?? 'pending' as const }));
}

export function saveWithQueue(repo: Repository, queue: UploadQueue, session: Session) {
  // Repository writes first. Boot recovery scans unsynced completed rows, which
  // also covers process death between these two synchronous operations.
  repo.save(session);
  queue.enqueue(session);
}
