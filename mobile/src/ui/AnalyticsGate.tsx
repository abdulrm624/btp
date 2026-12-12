import React, { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { analyticsAuth as defaultAuth } from '../data/auth';
import { Action, Body, Panel, s, Title } from './common';
export function AnalyticsGate({ onUnlocked, auth = defaultAuth }: { onUnlocked(): void; auth?: typeof defaultAuth }) {
  const [configured, setConfigured] = useState<boolean | null>(null), [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [recovery, setRecovery] = useState('');
  const [reset, setReset] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [newRecovery, setNewRecovery] = useState('');
  React.useEffect(() => { auth.configured().then(setConfigured).catch(e => setError(String(e))); }, [auth]);
  const newPassword = !configured || reset;
  async function submit() {
    setBusy(true); setError('');
    try {
      if (newPassword && password !== confirm) throw new Error('The two passwords must match.');
      if (reset) setNewRecovery(await auth.reset(recovery, password));
      else if (!configured) setNewRecovery(await auth.setup(password));
      else { await auth.unlock(password); setPassword(''); onUnlocked(); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  if (newRecovery) return <Panel><Title>Save your recovery code</Title><Body>Keep this code somewhere private. It resets your analytics password without deleting player data. A new code replaces the previous one.</Body><Text selectable style={s.value}>{newRecovery}</Text><Action title="I saved the code" onPress={() => { setPassword(''); setConfirm(''); setNewRecovery(''); onUnlocked(); }} /></Panel>;
  return <Panel><Title subtitle="Results are for reviewing gameplay, with no diagnostic conclusions.">{newPassword ? 'Set up analytics access' : 'Unlock analytics'}</Title>
    {reset && <><Text style={s.label}>Recovery code</Text><TextInput accessibilityLabel="Recovery code" style={s.input} value={recovery} onChangeText={setRecovery} autoCorrect={false} autoCapitalize="none" /></>}
    <Text style={s.label}>{newPassword ? 'New password · at least 10 characters' : 'Password'}</Text><TextInput accessibilityLabel="Analytics password" testID="analytics-password" secureTextEntry autoComplete="off" autoCorrect={false} autoCapitalize="none" style={s.input} value={password} onChangeText={setPassword} maxLength={256} />
    {newPassword && <><Text style={s.label}>Repeat password</Text><TextInput accessibilityLabel="Repeat password" secureTextEntry autoComplete="off" autoCorrect={false} autoCapitalize="none" style={s.input} value={confirm} onChangeText={setConfirm} /></>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Action title={busy ? 'Checking…' : newPassword ? 'Save password' : 'Unlock'} disabled={busy || configured === null} onPress={submit} />
    {!!configured && <Action secondary title={reset ? 'Back to password' : 'Reset using recovery code'} onPress={() => { setReset(!reset); setPassword(''); setConfirm(''); setError(''); }} />}
    {!configured && <Body>The supervising adult should set this up before handing the phone to a child. There is no preset password.</Body>}
  </Panel>;
}
