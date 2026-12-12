import React, { useCallback, useState } from 'react';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { accountOwner } from '../data/AccountManager';
import { getRepository, ModelProvider, useModel } from '../ui/Model';
import { Action, Body, Page, Panel, Title } from '../ui/common';
import { HostedGate, useHosted } from '../cloud/access';
import { UploadQueue } from '../cloud/queue';
import { saveWithQueue, SyncProvider } from '../cloud/sync';

function SaveError() {
  const model = useModel();
  return model.error ? <Panel><Body>{model.error} Your saved data has been preserved.</Body>
    <Action title="Retry local save" onPress={model.retrySave} />
  </Panel> : null;
}

function Screens({ repo }: { repo: ReturnType<typeof getRepository> }) {
  const { refresh } = useModel();
  return <SyncProvider repo={repo} onProgress={refresh}>
    <SaveError />
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false, animation: 'none' }} />
  </SyncProvider>;
}

function AccountData() {
  const { cloud, user, profile } = useHosted();
  return <SignedIn key={cloud.setup.firebase.projectId + '/' + user.uid + '/' + profile.age + '/' + profile.name}
    owner={accountOwner('firebase-v2:' + cloud.setup.firebase.projectId, user.uid)}
    name={profile.name} age={profile.age} />;
}

function SignedIn({ owner, name, age }: { owner: string; name: string; age: number | null }) {
  const [state] = useState(() => {
    try {
      const repo = getRepository(owner);
      const profile = repo.profiles()[0] ?? repo.createPlayer(name, age === null ? '' : String(age), true);
      if (profile.name !== name || profile.age !== (age === null ? '' : String(age))) {
        repo.db.runSync('UPDATE profiles SET body=? WHERE key=? AND owner=?',
          JSON.stringify({ ...profile, name, age: age === null ? '' : String(age) }), profile.key, owner);
      }
      if (!repo.setting('lastPlayer')) repo.setting('lastPlayer', profile.key);
      const queue = new UploadQueue(repo.db, owner);
      for (const session of repo.sessions()) queue.enqueue(session);
      return { repo, queue, error: '' };
    } catch (error) { return { repo: null, queue: null, error: String(error) }; }
  });
  const save = useCallback((session: import('../engine/types').Session) => {
    if (state.repo && state.queue) saveWithQueue(state.repo, state.queue, session);
  }, [state]);
  return state.repo ? <ModelProvider repo={state.repo} persist={save}><Screens repo={state.repo} /></ModelProvider> :
    <Page><Title>Unable to open local data</Title><Body>{state.error}</Body>
      <Body>Existing data has been preserved. Check free space and restart the app.</Body></Page>;
}

export default function Layout() {
  const [loaded, error] = useFonts({
    'Nunito-Regular': require('../../assets/fonts/Nunito-Regular.ttf'),
    'Nunito-Bold': require('../../assets/fonts/Nunito-Bold.ttf'),
    'Nunito-ExtraBold': require('../../assets/fonts/Nunito-ExtraBold.ttf'),
  });
  if (!loaded && !error) return null;
  return <SafeAreaProvider><StatusBar style="dark" /><HostedGate><AccountData /></HostedGate></SafeAreaProvider>;
}

export function ErrorBoundary({ error, retry }: { error: Error; retry(): void }) {
  return <SafeAreaProvider><Page><Title>Something interrupted the app</Title><Body>{error.message}</Body>
    <Action title="Try again" onPress={retry} /></Page></SafeAreaProvider>;
}
