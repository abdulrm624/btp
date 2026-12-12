import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const [projectId, operation, identity, change] = process.argv.slice(2);
if (!projectId?.match(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/) ||
    !['publish-connection','role'].includes(operation) || !identity ||
    (operation === 'role' && !['admin','specialist','player'].includes(change))) {
  console.error('Usage: node admin.mjs PROJECT publish-connection WEB_APP_ID PUBLIC_API_KEY');
  console.error('       node admin.mjs PROJECT role EXISTING_UID admin|specialist|player');
  process.exit(1);
}
const app = initializeApp({ projectId, credential: applicationDefault() });
const db = getFirestore(app);
if (operation === 'publish-connection') {
  if (!/^1:\d{4,20}:web:[a-f0-9]{8,64}$/.test(identity) || !/^AIza[A-Za-z0-9_-]{35}$/.test(change ?? '')) throw new Error('Use the web App ID and its public API key.');
  await db.doc('public/connection').set({ version: 1, projectId, appId: identity, apiKey: change }, { merge: true });
  console.log('Published the project connection marker.');
} else {
  const user = await getAuth(app).getUser(identity);
  if (user.disabled) throw new Error('Select an active CognitiveAid account.');
  const role = db.doc('roles/' + user.uid);
  const profile = db.doc('profiles/' + user.uid);
  await db.runTransaction(async tx => {
    const [previous, registered] = await Promise.all([tx.get(role), tx.get(profile)]);
    if (!registered.exists || registered.data().generation !== 2) throw new Error('This UID has no current CognitiveAid profile.');
    if (change === 'player' && !previous.exists) return;
    tx.set(role, { role: change });
    if (registered.exists) tx.update(profile, { student: false });
  });
  console.log(`${projectId}: ${user.uid} → ${change}`);
}
