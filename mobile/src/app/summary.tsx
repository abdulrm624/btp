import React from 'react';
import { router } from 'expo-router';
import { useModel } from '../ui/Model';
import { Action, Body, Page, Title } from '../ui/common';
import { BasicResults } from '../ui/BasicResults';
import { basicResult } from '../cloud/results';
import { useSync } from '../cloud/sync';

export default function Summary() {
  const model = useModel();
  const sync = useSync();
  const session = (model.young ?? model.engine)?.session;
  const state = session ? sync.queue.status(session.id) : undefined;
  return <Page><Title playful subtitle={session?.status === 'interrupted' ?
    'Keep it up. Your completed rounds count.' : 'Thanks for playing. Every round is good practice.'}>Well played</Title>
    {session && <BasicResults result={basicResult(session)} />}
    {state && <Body>{state === 'synced' ? 'Synced to your organisation.' : state === 'failed' ?
      'Saved on this device. Upload needs attention.' : 'Saved on this device. Waiting to sync.'}</Body>}
    {state === 'failed' && <Action title="Retry upload" secondary onPress={sync.retry} />}
    <Action title="Play Again" onPress={() => router.replace('/choose')} />
    <Action title="Home" secondary onPress={() => router.replace('/')} />
  </Page>;
}
