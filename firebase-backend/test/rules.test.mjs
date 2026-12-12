import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection, doc, documentId, getDoc, getDocs, limit, orderBy, query, setDoc, startAfter, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, connectAuthEmulator, createUserWithEmailAndPassword, EmailAuthProvider, linkWithCredential, signInAnonymously, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore as liteDb, doc as liteDoc,
  getDoc as liteGet, runTransaction } from 'firebase/firestore/lite';

const projectId = 'demo-cognitiveaid';
const student = 'student-one';
const other = 'student-two';
const specialist = 'specialist-one';
const admin = 'admin-one';
const sid = 'round-123456789012';
const startedAt = Date.now() - 10000;
const endedAt = startedAt + 8000;
const profile = { name: 'Sam', nameKey: 'sam', age: 12, generation: 2, student: true };
const summary = { id: sid, score: 20, accuracy: 1, correct: 1, attempted: 1, highest: 2, mode: 'normal',
  category: 'numbers', durationMs: 8000, startedAt, endedAt, status: 'completed' };
const detail = { owner: student, practice: false, schema: 1, appVersion: '2.0.0', mode: 'normal',
  category: 'numbers', endedAt, roundCount: 1, lapseCount: 0, payload: '{"level_history":[],"lapses":[]}' };
const progress = { sessionId: sid, endedAt, category: 'numbers', mode: 'normal', progress: { levelIndex: 1, tier: 0, completed: 0 } };

let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = writeBatch(db);
    batch.set(doc(db,'public','connection'),{accountGeneration:2,registrationOpen:true,passwordAccounts:true});
    for (const uid of [student,other,specialist,admin]) batch.set(doc(db,'profiles',uid), { ...profile, student: uid === student || uid === other });
    batch.set(doc(db,'roles',specialist),{role:'specialist'});
    batch.set(doc(db,'roles',admin),{role:'admin'});
    batch.set(doc(db,'profiles',other,'summaries',sid),summary);
    batch.set(doc(db,'profiles',other,'analytics',sid),{...detail,owner:other});
    await batch.commit();
  });
});
after(async () => { await env?.cleanup(); });

const user = uid => env.authenticatedContext(uid, {firebase:{sign_in_provider:'anonymous'}}).firestore();
const summaryRef = (db, uid, id=sid) => doc(db,'profiles',uid,'summaries',id);
const analyticsRef = (db, uid, id=sid) => doc(db,'profiles',uid,'analytics',id);
const milestone = (db, uid) => doc(db,'profiles',uid,'progress','numbers_normal');
function upload(db, uid, { result = summary, record = detail, checkpoint = progress } = {}) {
  const batch = writeBatch(db);
  batch.set(summaryRef(db, uid, result.id), result);
  batch.set(analyticsRef(db, uid, result.id), record);
  if (checkpoint) batch.set(milestone(db, uid), checkpoint);
  return batch.commit();
}

test('password registration claims normalized IDs atomically and signs in on another installation', async () => {
  const open = name => {
    const app = initializeApp({projectId,apiKey:'demo-key',appId:'1:123:web:demo'},name);
    const auth = initializeAuth(app);
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
    const db = liteDb(app);
    connectFirestoreEmulator(db,'127.0.0.1',8089);
    return {app,auth,db};
  };
  const devices = [open('first'),open('second')];
  const claim = async ({auth,db}, input) => {
    const userId = input.trim().toLowerCase();
    const {user: fresh} = await createUserWithEmailAndPassword(auth, userId + '@login.cognitiveaid.invalid', 'sample-password123');
    const account = liteDoc(db,'profiles',fresh.uid);
    const reservation = liteDoc(db,'userIds',userId);
    await runTransaction(db, async tx => {
      if ((await tx.get(reservation)).exists()) throw new Error('This user ID is already taken.');
      tx.set(reservation,{owner:fresh.uid});
      tx.set(account,{name:'Sampler',nameKey:'sampler',userId,age:12,guardian:false,student:true,generation:2});
    });
    return {fresh,db};
  };
  try {
    const claims = await Promise.allSettled([claim(devices[0],'Example_ID'),claim(devices[1],'example_id')]);
    const won = claims.find(claim => claim.status === 'fulfilled');
    const lost = claims.find(claim => claim.status === 'rejected');
    assert.ok(won && lost);
    assert.equal(lost.reason.code,'auth/email-already-in-use');
    const {fresh,db} = won.value;
    assert.equal((await liteGet(liteDoc(db,'roles',fresh.uid))).exists(),false);
    const s = liteDoc(db,'profiles',fresh.uid,'summaries',sid);
    const d = liteDoc(db,'profiles',fresh.uid,'analytics',sid);
    const write = () => runTransaction(db, async tx => {
      if ((await tx.get(s)).exists()) return 'already synced';
      tx.set(s,summary);
      tx.set(d,{...detail,owner:fresh.uid});
      return 'created';
    });
    assert.equal(await write(),'created');
    assert.equal(await write(),'already synced');
    const second = devices.find(device => device.auth.currentUser?.uid !== fresh.uid);
    await assert.rejects(signInWithEmailAndPassword(second.auth, 'example_id@login.cognitiveaid.invalid', 'incorrect-password'));
    await assertFails(liteGet(liteDoc(second.db,'profiles',fresh.uid,'summaries',sid)));
    const returning = await signInWithEmailAndPassword(second.auth, 'example_id@login.cognitiveaid.invalid', 'sample-password123');
    assert.equal(returning.user.uid,fresh.uid);
    assert.equal((await liteGet(liteDoc(second.db,'profiles',fresh.uid,'summaries',sid))).data().score,20);
    const playerProfile = liteDoc(second.db,'profiles',fresh.uid);
    const updateProfile = fields => runTransaction(second.db, async tx => { tx.update(playerProfile,fields); });
    await assertFails(updateProfile({age:8,guardian:false}));
    await assertSucceeds(updateProfile({age:8,guardian:true}));
    assert.equal((await liteGet(playerProfile)).data().age,8);
    await assertFails(updateProfile({age:8,guardian:false}));
    await assertFails(updateProfile({age:null}));
    await assertFails(updateProfile({age:8,guardian:true,student:false}));
    await assertFails(getDoc(summaryRef(env.authenticatedContext(fresh.uid,{firebase:{sign_in_provider:'password'}}).firestore(),fresh.uid)));
  } finally { await Promise.all(devices.map(({app}) => deleteApp(app))); }
});

test('a device account can link a password and keep its UID, data and reserved User ID', async () => {
  const app = initializeApp({projectId,apiKey:'demo-key'},'migration-test');
  try {
    const auth = initializeAuth(app);
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
    const {user:device} = await signInAnonymously(auth);
    await env.withSecurityRulesDisabled(async context => {
      const batch = writeBatch(context.firestore());
      batch.set(doc(context.firestore(),'profiles',device.uid),{name:'legacy-qa',nameKey:'legacy-qa',age:null,generation:2,student:true});
      batch.set(doc(context.firestore(),'userIds','legacy-qa'),{owner:device.uid});
      batch.set(summaryRef(context.firestore(),device.uid),summary);
      await batch.commit();
    });
    const db = liteDb(app);
    connectFirestoreEmulator(db,'127.0.0.1',8089);
    await linkWithCredential(device,EmailAuthProvider.credential('legacy-qa@login.cognitiveaid.invalid','sample-password123'));
    const {user:linked} = await signInWithEmailAndPassword(auth,'legacy-qa@login.cognitiveaid.invalid','sample-password123');
    assert.equal(linked.uid,device.uid);
    const ref = liteDoc(db,'profiles',linked.uid);
    await runTransaction(db,async tx => { tx.update(ref,{userId:'legacy-qa',name:'Legacy QA',nameKey:'legacy qa',age:9,guardian:true}); });
    assert.equal((await liteGet(ref)).data().age,9);
    assert.equal((await liteGet(liteDoc(db,'profiles',linked.uid,'summaries',sid))).data().score,20);
  } finally { await deleteApp(app); }
});

test('signed-out reads fail, including the directory, summary and analytics', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(summaryRef(db,other)));
  await assertFails(getDoc(analyticsRef(db,other)));
  await assertFails(getDocs(query(collection(db,'profiles'), where('student','==',true),limit(20))));
});

test('a player can submit and fetch only their own basic summary and saved progress', async () => {
  const db = user(student);
  await assertSucceeds(upload(db, student));
  const result = await assertSucceeds(getDoc(summaryRef(db,student)));
  assert.deepEqual(result.data(),summary);
  await assertSucceeds(getDoc(milestone(db,student)));
  await assertSucceeds(getDocs(query(collection(db,'profiles',student,'summaries'),limit(20))));
  await assertFails(getDoc(summaryRef(db,other)));
  await assertFails(getDoc(analyticsRef(db,student)));
  await assertFails(getDoc(analyticsRef(db,other)));
  await assertFails(getDocs(query(collection(db,'profiles'),where('student','==',true),limit(20))));
  await assertFails(getDocs(query(collection(db,'profiles',student,'analytics'),where('practice','==',false),limit(20))));
});

test('players cannot grant roles, fake identities, add fields, or modify existing sessions', async () => {
  const db = user(student);
  await assertFails(setDoc(doc(db,'roles',student),{role:'admin'}));
  await assertFails(updateDoc(doc(db,'profiles',student),{role:'specialist'}));
  const id='bogus-123456789012';
  await assertFails(upload(db,other,{result:{...summary,id},record:{...detail,owner:other},checkpoint:null}));
  await assertFails(upload(db,student,{result:{...summary,id,lapses:[]},record:detail,checkpoint:null}));
  await assertFails(upload(db,student,{result:{...summary,id,attempted:0},record:detail,checkpoint:null}));
  await assertFails(upload(db,student,{result:{...summary,id},record:{...detail,owner:other},checkpoint:null}));
  await assertFails(upload(db,student,{result:{...summary,id},record:{...detail,practice:true},checkpoint:null}));
  await assertFails(setDoc(summaryRef(db,student,id),{...summary,id}));
  await assertFails(setDoc(analyticsRef(db,student,id),detail));
  await assertFails(upload(db,student,{result:{...summary,id},record:{...detail,lapseCount:257},checkpoint:null}));
  await assertFails(upload(db,student,{result:{...summary,id},record:{...detail,roundCount:0},checkpoint:null}));
  await assertFails(updateDoc(summaryRef(db,student),{score:900}));
  await assertFails(updateDoc(milestone(db,student),{endedAt:endedAt-1000}));
});

test('staff can see another device’s submitted detail via bounded queries and cannot self-grant', async () => {
  for (const uid of [specialist, admin]) {
    const db = user(uid);
    const result = await assertSucceeds(getDoc(analyticsRef(db,student)));
    assert.equal(result.data().owner,student);
    const directory = await assertSucceeds(getDocs(query(collection(db,'profiles'),where('student','==',true),limit(20))));
    assert.deepEqual(directory.docs.map(row => row.id).filter(id => id.startsWith('student-')),[student,other]);
    await assertSucceeds(getDocs(query(collection(db,'profiles',student,'analytics'),where('practice','==',false),limit(20))));
    await assertFails(getDocs(collection(db,'profiles')));
    await assertFails(getDoc(summaryRef(db,student)));
    await assertFails(setDoc(doc(db,'roles',other),{role:'specialist'}));
  }
});

test('staff can combine directory search and age sorting across pages', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const [uid, name, age, isStudent] of [
      ['directory-01', 'Tara', 9, true], ['directory-02', 'Tara', 9, true], ['directory-03', 'Tara', 8, true],
      ['directory-04', 'Tariq', 10, true], ['directory-05', 'Tanya', 7, true], ['directory-06', 'Tara', 9, false],
    ]) {
      batch.set(doc(db, 'profiles', uid), { name, nameKey: name.toLowerCase(), age, guardian: age < 10, student: isStudent });
    }
    await batch.commit();
  });
  const criteria = [
    where('student', '==', true), where('age', '<', 10),
    where('nameKey', '>=', 'tar'), where('nameKey', '<=', 'tar\uf8ff'),
    orderBy('age', 'desc'), orderBy('nameKey'), orderBy(documentId()), limit(2),
  ];
  const profiles = collection(user(admin), 'profiles');
  const first = await assertSucceeds(getDocs(query(profiles, ...criteria)));
  const second = await assertSucceeds(getDocs(query(profiles, ...criteria, startAfter(first.docs[1]))));
  assert.deepEqual(first.docs.map(row => row.id), ['directory-01', 'directory-02']);
  assert.deepEqual(second.docs.map(row => row.id), ['directory-03']);
  await assertFails(getDocs(query(collection(user(student), 'profiles'), ...criteria)));
});

test('practice uploads are required to be labelled and never appear in student queries', async () => {
  const db = user(specialist);
  await assertFails(upload(db,specialist,{record:{...detail,owner:specialist},checkpoint:null}));
  await assertSucceeds(upload(db,specialist,{record:{...detail,owner:specialist,practice:true},checkpoint:null}));
  await assertFails(getDoc(analyticsRef(user(admin),specialist)));
});

test('revocation denies the next server request even with the same signed-in client', async () => {
  const db = user(specialist);
  await assertSucceeds(getDoc(analyticsRef(db,student)));
  await env.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(),'roles',specialist),{role:'player'}));
  await assertFails(getDoc(analyticsRef(db,student)));
  await assertFails(getDocs(query(collection(db,'profiles'),where('student','==',true),limit(20))));
});

test('auth tokens from a different Firebase project cannot read this organisation', async () => {
  const app = initializeApp({ projectId: 'demo-other-organisation', apiKey: 'other-key', appId: '1:456:web:other' }, 'foreign-auth');
  try {
    const auth = initializeAuth(app);
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
    const credentials = await createUserWithEmailAndPassword(auth,'test@example.test','sample-password123');
    const token = await credentials.user.getIdToken();
    const response = await fetch('http://127.0.0.1:8089/v1/projects/demo-cognitiveaid/databases/(default)/documents/profiles/' +
      student + '/analytics/' + sid, { headers:{Authorization:'Bearer '+token} });
    assert.ok([401,403].includes(response.status),String(response.status));
  } finally { await deleteApp(app); }
});
