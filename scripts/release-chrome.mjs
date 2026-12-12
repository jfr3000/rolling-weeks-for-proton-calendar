// Tests, packages and uploads a new version to the Chrome Web Store, then submits it for review.
// Google reviews it before it goes live; this script doesn't wait for that, check your email
// or the Developer Dashboard.
// One-time setup (see https://developer.chrome.com/docs/webstore/service-accounts):
//   1. Google Cloud Console: create a project, enable the "Chrome Web Store API", create a
//      service account (no roles needed) and a JSON key for it.
//   2. Chrome Web Store Developer Dashboard → Account: enter the service account's email.
//   3. Store the key and your publisher ID (Dashboard → Account) in the macOS keychain,
//      then delete the downloaded key file:
//        security add-generic-password -a "$USER" -s cws-service-account -w "$(cat key.json)"
//        security add-generic-password -a "$USER" -s cws-publisher-id -w
//      Or set CWS_SERVICE_ACCOUNT_JSON and CWS_PUBLISHER_ID.
// Bump `version` in static/manifest.base.json and commit first: the store takes each version only once.
// `npm run release:chrome -- --check` only tests the credentials and shows the store status.
import { execFileSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ITEM_ID = 'aogcpbkodgbfbdjgajfkadappbakdnja';
const API = 'https://chromewebstore.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });
const fail = (message) => { console.error(`release:chrome: ${message}`); process.exit(1); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A keychain item of this user, or '' when there is none (or this isn't a Mac).
function keychain(service) {
  try {
    return execFileSync('security', ['find-generic-password', '-a', os.userInfo().username, '-s', service, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

// `security -w` prints a password with line breaks as hex; a JSON key has them in its private key.
function parseKey(raw) {
  const text = /^[0-9a-f]+$/i.test(raw) ? Buffer.from(raw, 'hex').toString('utf8') : raw;
  try {
    const key = JSON.parse(text);
    return key.client_email && key.private_key ? key : null;
  } catch {
    return null;
  }
}

const base64url = (value) => Buffer.from(value).toString('base64url');

// Trades the service account key for a short-lived access token (OAuth 2.0 JWT bearer flow).
async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = key.token_uri || 'https://oauth2.googleapis.com/token';
  const unsigned = `${base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64url(JSON.stringify({
    iss: key.client_email, scope: SCOPE, aud: tokenUri, iat: now, exp: now + 600,
  }))}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url');
  const res = await fetch(tokenUri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) fail(`Google refused the service account key: ${body.error_description || body.error || res.status}`);
  return body.access_token;
}

async function call(token, method, url, body) {
  const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) fail(`${method} ${url.replace(API, '')} failed (${res.status}): ${json.error?.message || JSON.stringify(json)}`);
  return json;
}

const key = parseKey(process.env.CWS_SERVICE_ACCOUNT_JSON || keychain('cws-service-account'));
const publisher = process.env.CWS_PUBLISHER_ID || keychain('cws-publisher-id');
if (!key || !publisher) fail('no Chrome Web Store credentials: store the service account key as "cws-service-account" and your publisher ID as "cws-publisher-id" in the keychain (see the top of this script).');

const changed = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(Boolean).map((line) => line.slice(3))
  .filter((file) => !/\.md$/.test(file));
if (changed.length) fail(`commit these first, so the release matches the repository:\n  ${changed.join('\n  ')}`);

const { version } = JSON.parse(await readFile(path.join(root, 'static/manifest.base.json'), 'utf8'));
const item = `publishers/${publisher}/items/${ITEM_ID}`;
console.log(`Releasing Rolling Weeks ${version} to the Chrome Web Store…`);

const token = await accessToken(key);
const before = await call(token, 'GET', `${API}/v2/${item}:fetchStatus`);
// `--check` only proves that the credentials work and shows what the store has; it changes nothing.
if (process.argv.includes('--check')) {
  const live = before.publishedItemRevisionStatus;
  console.log(`Credentials work. Live: ${live?.distributionChannels?.[0]?.crxVersion ?? 'none'} (${live?.state ?? 'no state'}); in review: ${before.submittedItemRevisionStatus?.state ?? 'nothing'}.`);
  process.exit(0);
}
if (before.submittedItemRevisionStatus?.state === 'PENDING_REVIEW') {
  fail('a version is still in review. Wait for it, or cancel it in the Developer Dashboard, then run this again.');
}

run('npm', ['test']);
run('npm', ['run', 'package']);

const zip = await readFile(path.join(root, `dist/rolling-weeks-chrome-${version}.zip`));
let upload = await call(token, 'POST', `${API}/upload/v2/${item}:upload`, zip);
let state = upload.uploadState;
for (let i = 0; /IN_PROGRESS/.test(state) && i < 30; i++) {
  await sleep(2000);
  state = (await call(token, 'GET', `${API}/v2/${item}:fetchStatus`)).lastAsyncUploadState;
}
if (state !== 'SUCCEEDED') fail(`upload did not succeed (state: ${state ?? 'unknown'}).`);

const published = await call(token, 'POST', `${API}/v2/${item}:publish`);
for (const warning of published.warningInfo?.warnings ?? []) console.warn(`warning: ${warning.description || warning.reason}`);
console.log(`\nUploaded ${version} (state: ${published.state}). It goes live once Google approves it; check your email or the Developer Dashboard.`);
