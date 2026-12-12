import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Switch, Text, TextInput, View } from 'react-native';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Action, Body, Page, Panel, s, Title } from '../ui/common';
import { accountId, CloudProject, errorMessage, secureStorage, type StudentProfile } from './firebase';
import { fetchSetup, loadDefaultSetup, MANUAL_ORGANISATION, parseSetup, type Setup } from './setup';
import type { Role } from './results';

import { isYounger } from '../config/experience';

const SETUP_KEY = 'cognitiveaid.hosted.setup.v1';
async function connectProject(setup: Setup) {
  const project = new CloudProject(setup);
  try {
    await project.verify();
    await secureStorage.setItem(SETUP_KEY, JSON.stringify(setup));
    return project;
  } catch (error) {
    await project.close();
    throw error;
  }
}

interface HostedAccount {
  cloud: CloudProject;
  user: User;
  profile: StudentProfile;
  role: Role;
  refreshRole(): Promise<Role>;
  logout(): Promise<void>;
  updateAge(age: number, guardian: boolean): Promise<void>;
  changeOrganisation(): Promise<void>;
}
const Access = createContext<HostedAccount | null>(null);
export function useHosted() {
  const value = useContext(Access);
  if (!value) throw new Error('Sign in to an organisation first.');
  return value;
}

function profileKey(cloud: CloudProject, uid: string) {
  return 'hosted.profile.v2.' + cloud.setup.firebase.projectId + '.' + uid;
}

export function HostedGate({ children }: { children: React.ReactNode }) {
  const [cloud, setCloud] = useState<CloudProject>();
  const [pending, setPending] = useState<Setup>();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<StudentProfile>();
  const [role, setRole] = useState<Role>('player');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  
  const [link, setLink] = useState('');
  const [userId, setUserId] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [guardian, setGuardian] = useState(false);
  const [password, setPassword] = useState('');
  const [profileChecked, setProfileChecked] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const saved = await secureStorage.getItem(SETUP_KEY);
        if (!active) return;
        if (saved === MANUAL_ORGANISATION) {
          setLoading(false);
        } else if (saved) {
          setCloud(new CloudProject(parseSetup(JSON.parse(saved))));
        } else {
          const setup = await loadDefaultSetup();
          if (!active) return;
          const project = await connectProject(setup);
          if (active) setCloud(project);
          else await project.close();
        }
      } catch (error) {
        if (active) { setError(errorMessage(error)); setLoading(false); }
      }
    }
    void restore();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!cloud) return;
    let live = true;
    let generation = 0;
    const unsubscribe = onAuthStateChanged(cloud.auth, next => {
      const run = ++generation;
      const current = () => live && generation === run && cloud.auth.currentUser?.uid === next?.uid;
      setUser(next); setProfile(undefined); setRole('player'); setProfileChecked(false);
      if (!next) { setLoading(false); return; }
      if (!busyRef.current) { setError(''); setLoading(true); }
      const key = profileKey(cloud, next.uid);
      let serverProfileArrived = false;
      // Only basic profile fields are cached. Staff access is always fetched from the server.
      secureStorage.getItem(key).then(cached => {
        if (current() && !serverProfileArrived && cached) { setProfile(JSON.parse(cached)); setLoading(false); }
      }).catch(() => {});
      void Promise.allSettled([cloud.profile(next), cloud.role(next.uid)]).then(async ([student, grant]) => {
        if (!current()) return;
        if (grant.status === 'fulfilled' && AppState.currentState !== 'background' && AppState.currentState !== 'inactive') setRole(grant.value.role);
        serverProfileArrived = student.status === 'fulfilled';
        setProfileChecked(serverProfileArrived);
        if (student.status === 'fulfilled' && student.value) {
          const value = student.value;
          setProfile(value);
          await secureStorage.setItem(key, JSON.stringify(value)).catch(() => {});
        } else if (student.status === 'fulfilled') setProfile(undefined);
        else setError(errorMessage(student.reason));
        if (current()) setLoading(false);
      });
    }, e => { if (live) { setError(errorMessage(e)); setLoading(false); } });
    return () => { live = false; unsubscribe(); };
  }, [cloud, reload]);

  const refreshRole = React.useCallback(async () => {
    if (!cloud || !user) return 'player' as const;
    try {
      const access = await cloud.role(user.uid);
      if (cloud.auth.currentUser?.uid === user.uid && AppState.currentState !== 'background' && AppState.currentState !== 'inactive') {
        setRole(access.role);
        return access.role;
      }
    } catch { /* Fail closed when the organisation is unreachable. */ }
    if (cloud.auth.currentUser?.uid === user.uid) setRole('player');
    return 'player' as const;
  }, [cloud, user]);

  useEffect(() => {
    if (!cloud || !user) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshRole(); else setRole('player');
    });
    return () => sub.remove();
  }, [cloud, user, refreshRole]);

  async function work(task: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setError('');
    try { await task(); }
    catch (e) { setError(errorMessage(e)); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function changeOrganisation() {
    await secureStorage.setItem(SETUP_KEY, MANUAL_ORGANISATION);
    if (cloud) await cloud.close();
    setCloud(undefined); setPending(undefined); setUser(null); setProfile(undefined);
    setRole('player'); setUserId(''); setPassword(''); setCreating(false); setError('');
  }
  async function showChange() { await work(changeOrganisation); }
  async function accept(setup: Setup) {
    const next = await connectProject(setup);
    setLoading(true); setCloud(next); setPending(undefined); setLink('');
  }

  if (loading) return <Page><Title>Opening Cognitive Aid…</Title></Page>;
  if (!cloud) return <Page><Title>Connect to your organisation</Title><Panel>
    {pending ? <>
      <Body>Organisation: {pending.organisation}</Body>
      <Body>Firebase project: {pending.firebase.projectId}</Body>
      <Action title={busy ? 'Checking project…' : 'Confirm organisation'} disabled={busy} onPress={() => void work(() => accept(pending))} />
      <Action title="Use another link" secondary disabled={busy} onPress={() => { setPending(undefined); setError(''); }} />
    </> : <>
      <Action title="Connect to CognitiveAid" disabled={busy}
        onPress={() => void work(async () => accept(await loadDefaultSetup()))} />
      <Body>To use another organisation, paste its setup link.</Body>
      <TextInput accessibilityLabel="Setup link" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} />
      <Action title={busy ? 'Checking link…' : 'Connect'} disabled={busy || !link.trim()} onPress={() => void work(async () => setPending(await fetchSetup(link)))} />
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </Panel></Page>;
  const upgrading = !!user && !profile?.userId && (!!profile || profileChecked);
  if (user && profile?.userId) {
    return <Access.Provider value={{ cloud, user, profile, role, refreshRole,
      logout: async () => { await cloud.logout(); setPassword(''); setCreating(false); setError(''); },
      updateAge: async (age, guardian) => {
        await cloud.updateAge(user.uid, age, guardian);
        const updated = { ...profile, age, guardian };
        await secureStorage.setItem(profileKey(cloud, user.uid), JSON.stringify(updated)).catch(() => {});
        setProfile(updated);
      },
      changeOrganisation }}>{children}</Access.Provider>;
  }

  const registration = creating || upgrading;
  const fixedId = upgrading ? accountId(user!) ?? profile?.name : undefined;
  const currentId = fixedId ?? userId;
  const currentAge = age || (upgrading && profile?.age ? String(profile.age) : '');
  const needPassword = !upgrading || user?.isAnonymous;
  if (user && !profile && !profileChecked && !busy) {
    return <Page><Title>Could not open your account</Title><Panel>
      <Body>{error || 'Check your connection and try again.'}</Body>
      <Action title="Try again" onPress={() => setReload(value => value + 1)} />
      <Action title="Sign out" secondary onPress={() => void work(() => cloud.logout())} />
    </Panel></Page>;
  }
  return <Page>
    <Title playful subtitle={cloud.setup.organisation}>{upgrading ? 'Finish setting up your account' : creating ? 'Create an account' : 'Sign in'}</Title>
    <Panel>
      {upgrading && <Body>Complete your profile to use this account on another device. Your saved progress stays with this account.</Body>}
      {registration && <>
        <Text style={s.label}>Player name</Text>
        <TextInput accessibilityLabel="Player name" value={name} onChangeText={setName} maxLength={80} style={s.input} />
        <Text style={s.label}>Player age</Text>
        <TextInput accessibilityLabel="Player age" value={currentAge} onChangeText={setAge} keyboardType="number-pad" maxLength={3} style={s.input} />
        {isYounger(currentAge) && <View style={s.row}><Body>I am the parent or guardian managing this player</Body>
          <Switch accessibilityLabel="Guardian manages this account" value={guardian} onValueChange={setGuardian} />
        </View>}
      </>}
      <Text style={s.label}>User ID</Text>
      <TextInput accessibilityLabel="User ID" value={currentId} onChangeText={setUserId} maxLength={24}
        editable={!fixedId && !busy} autoCapitalize="none" autoCorrect={false} style={s.input} />
      {registration && !fixedId && <Body>3–24 letters, numbers, hyphens or underscores. Start with a letter or number.</Body>}
      {needPassword && <>
        <Text style={s.label}>{registration ? 'Password (at least 8 characters)' : 'Password'}</Text>
        <TextInput accessibilityLabel="Password" value={password} onChangeText={setPassword} maxLength={128}
          editable={!busy} secureTextEntry autoCapitalize="none" autoCorrect={false} style={s.input} />
      </>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <Action title={busy ? 'Working…' : upgrading ? 'Save account' : creating ? 'Create account' : 'Sign in'}
        disabled={busy || !currentId.trim() || (needPassword && !password)}
        onPress={() => void work(async () => {
          if (registration) {
            await cloud.register(currentId, password, { name, age: Number(currentAge), guardian });
            setReload(value => value + 1);
          } else await cloud.login(currentId, password);
          setPassword('');
        })} />
      {!upgrading && <Action title={creating ? 'Back to sign in' : 'Create an account'} secondary disabled={busy}
        onPress={() => { setCreating(!creating); setPassword(''); setError(''); }} />}
      {upgrading && !user?.isAnonymous && <Action title="Sign out" secondary disabled={busy} onPress={() => void work(() => cloud.logout())} />}
      <Action title="Change organisation" secondary disabled={busy} onPress={() => void showChange()} />
    </Panel>
  </Page>;
}
