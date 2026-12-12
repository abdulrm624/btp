import React, { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useHosted } from '../cloud/access';
import { errorMessage, type Cursor } from '../cloud/firebase';
import { localResults, useSync } from '../cloud/sync';
import type { Summary } from '../cloud/results';
import { useModel } from '../ui/Model';
import { BasicResults } from '../ui/BasicResults';
import { Action, Body, Page, Title } from '../ui/common';

export default function History() {
  const { cloud, user } = useHosted();
  const { repo } = useModel();
  const sync = useSync();
  const [rows, setRows] = useState<Summary[]>([]);
  const [cursor, setCursor] = useState<Cursor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load(after?: Cursor) {
    setBusy(true); setError('');
    try {
      const page = await cloud.summaries(user.uid, after);
      setRows(previous => after ? [...previous, ...page.rows] : page.rows);
      setCursor(page.next);
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => { const initial = setTimeout(() => void load(), 0); return () => clearTimeout(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloud, user.uid]);

  const own = new Map(rows.map(summary => [summary.id, { summary, status: 'synced' as const } as ReturnType<typeof localResults>[number]]));
  for (const item of localResults(repo, sync.queue)) if (!own.has(item.summary.id)) own.set(item.summary.id, item);
  const results = [...own.values()].sort((a, b) => b.summary.endedAt - a.summary.endedAt);
  const [shown, setShown] = useState(20);
  return <Page><Action title="Home" secondary onPress={() => router.replace('/')} /><Title>My Results</Title>
    {busy && <Body>Loading results…</Body>}
    {!!error && <><Body>{error} Results saved on this device are still shown.</Body>
      <Action title="Refresh from organisation" secondary disabled={busy} onPress={() => void load()} /></>}
    {!busy && !results.length && <Body>No sessions yet. Play a game to see your results.</Body>}
    {results.slice(0, shown).map(({ summary, status }) => <React.Fragment key={summary.id}>
      <Body>{new Date(summary.endedAt).toLocaleString()} · {status}</Body><BasicResults result={summary} />
    </React.Fragment>)}
    {(cursor || shown < results.length) && <Action title="More results" secondary disabled={busy} onPress={() => {
      setShown(n => n + 20);
      if (cursor) void load(cursor);
    }} />}
    {results.some(item => item.status === 'failed') && <Action title="Retry failed uploads" secondary onPress={sync.retry} />}
  </Page>;
}
