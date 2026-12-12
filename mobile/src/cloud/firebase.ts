import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, initializeAuth, linkWithCredential,
  signInWithEmailAndPassword, signOut, type Persistence, type User,
} from 'firebase/auth';
import * as firebaseAuth from 'firebase/auth';
import {
  collection, doc, documentId, getDoc, getDocs, getFirestore, limit, orderBy, query,
  runTransaction, startAfter, updateDoc, where, type QueryConstraint, type QueryDocumentSnapshot,
} from 'firebase/firestore/lite';

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { Setup } from './setup';
import { analyticsRecord, APP_VERSION, basicResult, DATA_VERSION, readAnalytics, readSummary, type Role } from './results';
import type { Session } from '../engine/types';
import type { Mode, Category } from '../engine/rules';
import type { AdaptiveProgress } from '../younger/policy';

interface AsyncStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

// Firebase exposes this at runtime in the React Native entry point. Its general
// TypeScript declaration omits that platform-specific export.
const nativeAuth = firebaseAuth as typeof firebaseAuth & {
  getReactNativePersistence(storage: AsyncStorage): Persistence;
};
export const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  }),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};
const authStorage: AsyncStorage = {
  getItem: key => secureStorage.getItem(('hosted.v2.' + key).replaceAll(':', '.')),
  setItem: (key, value) => secureStorage.setItem(('hosted.v2.' + key).replaceAll(':', '.'), value),
  removeItem: key => secureStorage.removeItem(('hosted.v2.' + key).replaceAll(':', '.')),
};

export interface StudentProfile { name: string; age: number | null; userId?: string; guardian?: boolean }
export interface Registration { name: string; age: number; guardian: boolean }

const AUTH_DOMAIN = '@login.cognitiveaid.invalid';
export function normalizeUserId(value: string) {
  const id = value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{2,23}$/.test(id)) {
    throw new Error('Use 3–24 characters. Start with a letter or number, then use letters, numbers, underscores or hyphens.');
  }
  return id;
}
export function accountId(user: User) {
  return user.email?.endsWith(AUTH_DOMAIN) ? user.email.slice(0, -AUTH_DOMAIN.length) : undefined;
}
class IdTaken extends Error {
  constructor() { super('This user ID is already taken.'); }
}
export interface ProgressRecord {
  category: Category;
  mode: Mode;
  sessionId: string;
  endedAt: number;
  progress: Record<string, unknown>;
}
export type Cursor = QueryDocumentSnapshot;
export interface StudentDirectory {
  search: string;
  sort: 'name' | 'youngest' | 'oldest';
  age: 'all' | 'under10' | '10plus';
}
export interface StaffFilters { mode?: Mode; category?: Category; from?: number; through?: number }
const PAGE = 20;
function validateProfile(value: Record<string, unknown>): StudentProfile {
  const { name, age } = value;
  if (value.generation !== 2 || typeof name !== 'string' ||
      (age !== null && (typeof age !== 'number' || !Number.isInteger(age) || age < 1 || age > 120))) {
    throw new Error('This account profile could not be read.');
  }
  return { name, age, userId: typeof value.userId === 'string' ? value.userId : undefined, guardian: value.guardian === true };
}
export function newer(a: Pick<ProgressRecord, 'endedAt' | 'sessionId'>,
  b: Pick<ProgressRecord, 'endedAt' | 'sessionId'> | undefined) {
  return !b || a.endedAt > b.endedAt || (a.endedAt === b.endedAt && a.sessionId > b.sessionId);
}

export class CloudProject {
  readonly app;
  readonly db;
  readonly auth;
  private closed = false;

  constructor(readonly setup: Setup) {
    this.app = initializeApp(setup.firebase, 'cognitiveaid-' + setup.firebase.projectId);
    this.db = getFirestore(this.app);
    this.auth = initializeAuth(this.app, {
      persistence: Platform.OS === 'web' ? firebaseAuth.browserLocalPersistence : nativeAuth.getReactNativePersistence(authStorage),
    });
  }
  async verify() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Could not connect to the Firebase project. Try again online.')), 10000);
    });
    const marker = await Promise.race([getDoc(doc(this.db, 'public', 'connection')), timeout])
      .then(value => value.data()).finally(() => clearTimeout(timer));
    if (marker?.version !== 1 || marker.accountGeneration !== 2 || marker.projectId !== this.setup.firebase.projectId || marker.appId !== this.setup.firebase.appId || marker.apiKey !== this.setup.firebase.apiKey) {
      throw new Error('This Firebase project is not configured for CognitiveAid. Ask your administrator for a current setup link.');
    }
    return marker;
  }
  private requireUser(uid: string) {
    if (this.closed || this.auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
  }
  async close() {
    this.closed = true;
    await deleteApp(this.app);
  }
  async login(rawId: string, password: string) {
    await signInWithEmailAndPassword(this.auth, normalizeUserId(rawId) + AUTH_DOMAIN, password);
  }
  async logout() { await signOut(this.auth); }
  async register(rawId: string, password: string, input: Registration) {
    const id = normalizeUserId(rawId);
    const name = input.name.trim();
    const { age, guardian } = input;
    if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) throw new Error('Enter a valid player name.');
    if (!Number.isInteger(age) || age < 1 || age > 120) throw new Error('Enter an age from 1 to 120.');
    if (age < 10 && !guardian) throw new Error('A parent or guardian must manage this younger player.');


    const marker = await this.verify();
    if (marker.passwordAccounts !== true) throw new Error('User ID and password registration has not been enabled for this organisation.');
    await this.auth.authStateReady();
    const previous = this.auth.currentUser;
    if ((!previous || previous.isAnonymous) && (password.length < 8 || password.length > 128)) {
      throw new Error('Use a password of 8 to 128 characters.');
    }
    const email = id + AUTH_DOMAIN;
    let user: User;
    if (previous?.isAnonymous) {
      const existing = await this.profile(previous);
      if (existing && existing.name !== id) throw new Error('Use the original user ID to keep your account.');
      await linkWithCredential(previous, EmailAuthProvider.credential(email, password));
      user = (await signInWithEmailAndPassword(this.auth, email, password)).user;
    } else if (previous) {
      if (accountId(previous) !== id) throw new Error('Sign out before creating a different account.');
      user = previous;
    } else {
      user = (await createUserWithEmailAndPassword(this.auth, email, password)).user;
    }

    const account = doc(this.db, 'profiles', user.uid);
    const reservation = doc(this.db, 'userIds', id);
    try {
      await runTransaction(this.db, async tx => {
        this.requireUser(user.uid);
        const [existing, claimed] = await Promise.all([tx.get(account), tx.get(reservation)]);
        if (existing.data()?.userId === id) return;
        if (claimed.exists() && claimed.data().owner !== user.uid) throw new IdTaken();
        if (!claimed.exists()) tx.set(reservation, { owner: user.uid });
        const fields = { userId: id, name, nameKey: name.toLowerCase(), age, guardian };
        if (existing.exists()) tx.update(account, fields);
        else tx.set(account, { ...fields, student: true, generation: 2 });
      });
    } catch (error) {
      if (!previous && error instanceof IdTaken) {
        await deleteUser(user).catch(() => signOut(this.auth));
      }
      throw error;
    }
  }
  async role(uid: string): Promise<{ role: Role; practice: boolean }> {
    this.requireUser(uid);
    const grant = await getDoc(doc(this.db, 'roles', uid));
    this.requireUser(uid);
    const value: unknown = grant.data()?.role;
    return { role: value === 'admin' || value === 'specialist' ? value : 'player', practice: grant.exists() };
  }
  async profile(user: User): Promise<StudentProfile | undefined> {
    this.requireUser(user.uid);
    const value = (await getDoc(doc(this.db, 'profiles', user.uid))).data();
    this.requireUser(user.uid);
    return value && validateProfile(value);
  }
  async updateAge(uid: string, age: number, guardian: boolean) {
    this.requireUser(uid);
    if (!Number.isInteger(age) || age < 1 || age > 120) throw new Error('Enter an age from 1 to 120.');
    if (age < 10 && !guardian) throw new Error('A parent or guardian must confirm this change.');
    await updateDoc(doc(this.db, 'profiles', uid), { age, guardian });
    this.requireUser(uid);
  }
  async upload(uid: string, session: Session) {
    this.requireUser(uid);
    const summary = basicResult(session);
    const detail = analyticsRecord(session);
    const profile = doc(this.db, 'profiles', uid);
    const summaryRef = doc(collection(profile, 'summaries'), session.id);
    const detailRef = doc(collection(profile, 'analytics'), session.id);
    const checkpoint = doc(collection(profile, 'progress'), session.category + '_' + session.mode);
    const roleRef = doc(this.db, 'roles', uid);
    const adaptive = session.adaptive_progress as AdaptiveProgress | undefined;
    const progress = session.category === 'pyramid' && adaptive ?
      { ...adaptive, recent: adaptive.recent.map(correct => correct ? '1' : '0').join('') } : session.progress;

    await runTransaction(this.db, async tx => {
      this.requireUser(uid);
      const previous = await tx.get(summaryRef);
      if (previous.exists()) {
        const existing = readSummary(previous.data());
        if (Object.keys(summary).some(key => existing[key as keyof typeof summary] !== summary[key as keyof typeof summary])) {
          throw new Error('A different session already uses this ID.');
        }
        // Rules only allow the original summary and analytics to be created together.
        return;
      }
      const [oldProgress, grant] = await Promise.all([tx.get(checkpoint), tx.get(roleRef)]);
      this.requireUser(uid);
      const next = { category: session.category, mode: session.mode, sessionId: session.id, endedAt: summary.endedAt, progress };
      tx.set(summaryRef, summary);
      tx.set(detailRef, { ...detail, owner: uid, practice: grant.exists(), schema: DATA_VERSION, appVersion: APP_VERSION });
      if (!session.development && newer(next, oldProgress.data() as ProgressRecord | undefined)) tx.set(checkpoint, next);
    });
    this.requireUser(uid);
  }
  async summaries(uid: string, cursor?: Cursor) {
    this.requireUser(uid);
    const rows = await getDocs(query(collection(this.db, 'profiles', uid, 'summaries'),
      orderBy('endedAt', 'desc'), orderBy(documentId(), 'asc'), ...(cursor ? [startAfter(cursor)] : []), limit(PAGE)));
    this.requireUser(uid);
    return { rows: rows.docs.map(row => readSummary(row.data())), next: rows.size === PAGE ? rows.docs.at(-1) : undefined };
  }
  async progress(uid: string) {
    this.requireUser(uid);
    const rows = await getDocs(query(collection(this.db, 'profiles', uid, 'progress'), limit(15)));
    this.requireUser(uid);
    return rows.docs.map(row => row.data() as ProgressRecord);
  }
  async students(uid: string, { search, sort, age }: StudentDirectory, cursor?: Cursor) {
    this.requireUser(uid);
    const prefix = search.trim().toLowerCase();
    const clauses: QueryConstraint[] = [where('student', '==', true)];
    if (prefix) clauses.push(where('nameKey', '>=', prefix), where('nameKey', '<=', prefix + '\uf8ff'));
    if (age === 'under10') clauses.push(where('age', '>=', 1), where('age', '<', 10));
    if (age === '10plus') clauses.push(where('age', '>=', 10));

    if (sort !== 'name') clauses.push(orderBy('age', sort === 'youngest' ? 'asc' : 'desc'));
    clauses.push(orderBy('nameKey'));
    if (sort === 'name' && age !== 'all') clauses.push(orderBy('age'));
    clauses.push(orderBy(documentId()));

    const students = await getDocs(query(collection(this.db, 'profiles'), ...clauses,
      ...(cursor ? [startAfter(cursor)] : []), limit(PAGE + 1)));
    this.requireUser(uid);
    return {
      rows: students.docs.slice(0, PAGE).map(row => ({ uid: row.id, ...validateProfile(row.data()) })),
      next: students.size > PAGE ? students.docs[PAGE - 1] : undefined,
    };
  }
  async analytics(uid: string, student: string, filters: StaffFilters, cursor?: Cursor) {
    this.requireUser(uid);
    const clauses: QueryConstraint[] = [where('practice', '==', false)];
    if (filters.category) clauses.push(where('category', '==', filters.category));
    if (filters.mode) clauses.push(where('mode', '==', filters.mode));
    if (filters.from !== undefined) clauses.push(where('endedAt', '>=', filters.from));
    if (filters.through !== undefined) clauses.push(where('endedAt', '<=', filters.through));
    const rows = await getDocs(query(collection(this.db, 'profiles', student, 'analytics'),
      ...clauses, orderBy('endedAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(PAGE)));
    this.requireUser(uid);
    return { rows: rows.docs.map(row => readAnalytics(row.id, student, row.data().payload)),
      next: rows.size === PAGE ? rows.docs.at(-1) : undefined };
  }
}

export function errorMessage(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'permission-denied': return 'Access denied. Ask your organisation administrator to check your access.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found': return 'The user ID or password is incorrect.';
    case 'auth/email-already-in-use':
    case 'auth/credential-already-in-use': return 'This user ID is already taken. Sign in to continue.';
    case 'auth/network-request-failed':
    case 'unavailable': return 'Could not reach the organisation. Check your connection and try again.';
    case 'resource-exhausted':
    case 'auth/too-many-requests': return 'The service limit was reached. Try again later.';
    case 'auth/invalid-email': return 'Enter a valid user ID.';
    case 'auth/weak-password':
    case 'auth/password-does-not-meet-requirements': return 'This password does not meet the organisation’s password requirements.';
    default: return error instanceof Error ? error.message : 'The request failed. Try again.';
  }
}
