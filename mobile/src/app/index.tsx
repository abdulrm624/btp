import React, { useState } from 'react';
import { Alert, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Action, Body, Page, Panel, s, Title } from '../ui/common';
import { useHosted } from '../cloud/access';
import { canReadAnalytics } from '../cloud/results';
import { errorMessage } from '../cloud/firebase';
import { isYounger } from '../config/experience';
import { useModel } from '../ui/Model';

export default function Home() {
  const model = useModel();
  const account = useHosted();
  const [showAge, setShowAge] = useState(false);
  const [age, setAge] = useState(account.profile.age == null ? '' : String(account.profile.age));
  const [guardian, setGuardian] = useState(account.profile.guardian === true);
  const [ageError, setAgeError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function leave(change: boolean) {
    setBusy(true); setError('');
    try {
      model.finish('exited');
      if (change) await account.changeOrganisation(); else await account.logout();
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <Page><Title playful subtitle={account.cloud.setup.organisation}>Cognitive Aid</Title>
    <Panel><Text style={s.subtitle}>Welcome, {account.profile.name}</Text>
      <Action title="Play Game" onPress={() => router.push('/choose')} />
      {canReadAnalytics(account.role) && <Action title="Student Analytics" onPress={() => router.push('/analytics')} />}
      <Action title="My Results" secondary onPress={() => router.push('/history')} />
    </Panel>
    <Action title="Player settings" secondary onPress={() => { setAgeError(''); setShowAge(value => !value); }} />
    {showAge && <Panel>
      <Text accessibilityRole="header" style={s.subtitle}>Player age</Text>
      <Body>Enter the player’s age. Children under 10 play the pyramid game.</Body>
      <TextInput accessibilityLabel="Player age" value={age} onChangeText={value => { setAge(value); setAgeError(''); }} keyboardType="number-pad"
        maxLength={3} placeholder="Age" style={s.input} />
      {isYounger(age) && <View style={s.row}>
        <Body>I am the parent or guardian managing this player.</Body>
        <Switch accessibilityLabel="Guardian manages this player" value={guardian}
          onValueChange={value => { setGuardian(value); setAgeError(''); }} />
      </View>}
      {!!ageError && <Text accessibilityRole="alert" style={s.error}>{ageError}</Text>}
      <Action title={busy ? 'Saving…' : 'Save age'} disabled={busy} onPress={() => {
        const value = Number(age);
        if (!Number.isInteger(value) || value < 1 || value > 120) {
          setAgeError('Enter an age from 1 to 120.');
          return;
        }
        if (isYounger(value) && !guardian) {
          setAgeError('Confirm that a parent or guardian manages this player.');
          return;
        }
        setBusy(true); setAgeError('');
        void account.updateAge(value, guardian).then(() => setShowAge(false))
          .catch(e => setAgeError(errorMessage(e))).finally(() => setBusy(false));
      }} />
    </Panel>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Action title="Sign out" secondary disabled={busy} onPress={() => void leave(false)} />
    <Action title="Change organisation" secondary disabled={busy} onPress={() => Alert.alert(
      'Change organisation?', 'Sign in to the current organisation again to see your account and saved games.',
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Change organisation', onPress: () => void leave(true) }])} />
  </Page>;
}
