export interface Setup {
  version: 1;
  organisation: string;
  firebase: { projectId: string; apiKey: string; appId: string; authDomain: string };
}

const DEFAULT_SETUP_URL = 'https://cognitiveaid.web.app/setup.json';
export const MANUAL_ORGANISATION = 'choose-organisation';

export async function loadDefaultSetup(): Promise<Setup> {
  const setup = await fetchSetup(DEFAULT_SETUP_URL);
  if (setup.firebase.projectId !== 'cognitiveaid' ||
      setup.firebase.appId !== '1:70357547792:web:acb98bb45088c962db4395') {
    throw new Error('The default CognitiveAid setup link returned a different Firebase project.');
  }
  return setup;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid setup document.');
  return value as Record<string, unknown>;
}

function exact(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).length !== keys.length || keys.some(key => !(key in value))) {
    throw new Error('Unexpected fields in the setup document.');
  }
}

export function parseSetup(value: unknown): Setup {
  const config = record(value);
  if (config.version !== 1) throw new Error('This setup version is unsupported.');
  exact(config, ['version', 'organisation', 'firebase']);
  const firebase = record(config.firebase);
  exact(firebase, ['projectId', 'apiKey', 'appId', 'authDomain']);
  const { projectId, apiKey, appId, authDomain } = firebase;
  const organisation = typeof config.organisation === 'string' ? config.organisation.trim() : '';
  if (!organisation || organisation.length > 80 || /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(organisation)) {
    throw new Error('Enter a valid organisation name.');
  }
  if (typeof projectId !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) ||
      typeof apiKey !== 'string' || !/^AIza[A-Za-z0-9_-]{35}$/.test(apiKey) ||
      typeof appId !== 'string' || !/^1:\d{4,20}:web:[a-f0-9]{8,64}$/.test(appId) ||
      authDomain !== projectId + '.firebaseapp.com') {
    throw new Error('The setup link must contain the public settings of a Firebase web app.');
  }
  return { version: 1, organisation, firebase: { projectId, apiKey, appId, authDomain } };
}

export async function fetchSetup(link: string, request = fetch): Promise<Setup> {
  let url: URL;
  try { url = new URL(link.trim()); } catch { throw new Error('Paste the HTTPS setup link from your administrator.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || link.length > 2048) {
    throw new Error('Use an HTTPS setup link without credentials.');
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    let response: Response;
    try { response = await request(url.href, { signal: abort.signal, credentials: 'omit', headers: { Accept: 'application/json' } }); }
    catch { throw new Error('Could not reach the setup link. Check your internet connection.'); }
    if (!response.ok || (response.url && !response.url.startsWith('https://'))) {
      throw new Error('The setup link is unavailable or redirected away from HTTPS.');
    }
    if (Number(response.headers.get('content-length')) > 4096) throw new Error('The setup document exceeds 4 KB.');
    const text = await response.text();
    if (text.length > 4096) throw new Error('The setup document exceeds 4 KB.');
    let value: unknown;
    try { value = JSON.parse(text); } catch { throw new Error('The link must return a setup JSON document.'); }
    return parseSetup(value);
  } finally { clearTimeout(timer); }
}
