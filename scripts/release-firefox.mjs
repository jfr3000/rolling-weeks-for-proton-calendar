// Tests, packages and uploads a new version to Firefox Add-ons (AMO) as a public, listed update.
// Mozilla reviews it before it goes live; this script doesn't wait for that, check your email
// or the Developer Hub.
// Needs the AMO API key (addons.mozilla.org → Developer Hub → Manage API Keys), either in
// WEB_EXT_API_KEY and WEB_EXT_API_SECRET or in the macOS keychain as the generic passwords
// "amo-jwt-issuer" and "amo-jwt-secret":
//   security add-generic-password -a "$USER" -s amo-jwt-issuer -w
//   security add-generic-password -a "$USER" -s amo-jwt-secret -w
// Bump `version` in static/manifest.base.json and commit first:
// AMO takes each version only once, and the source zip is made from the last commit.
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, args, env = process.env) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', env });
const fail = (message) => { console.error(`release:firefox: ${message}`); process.exit(1); };

// A keychain item of this user, or '' when there is none (or this isn't a Mac).
function keychain(service) {
  try {
    return execFileSync('security', ['find-generic-password', '-a', os.userInfo().username, '-s', service, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

const key = process.env.WEB_EXT_API_KEY || keychain('amo-jwt-issuer');
const secret = process.env.WEB_EXT_API_SECRET || keychain('amo-jwt-secret');
if (!key || !secret) fail('no AMO API key: set WEB_EXT_API_KEY and WEB_EXT_API_SECRET, or store them in the keychain as "amo-jwt-issuer" and "amo-jwt-secret" (see the top of this script).');

// The source zip AMO reviews comes from the last commit, so the code must be committed.
const changed = execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(Boolean).map((line) => line.slice(3))
  .filter((file) => !/\.md$/.test(file));
if (changed.length) fail(`commit these first, the source zip is made from the last commit:\n  ${changed.join('\n  ')}`);

const { version } = JSON.parse(await readFile(path.join(root, 'static/manifest.base.json'), 'utf8'));
console.log(`Releasing Rolling Weeks ${version} to AMO (listed)…`);

run('npm', ['test']);
run('npm', ['run', 'package']);
run('npx', [
  'web-ext', 'sign',
  '--source-dir', 'dist/firefox',
  '--artifacts-dir', 'web-ext-artifacts',
  '--channel', 'listed',
  '--approval-timeout', '0',
  '--upload-source-code', `dist/rolling-weeks-source-${version}.zip`,
  // The key goes to web-ext through its environment, not as arguments, which other programs could see.
], { ...process.env, WEB_EXT_API_KEY: key, WEB_EXT_API_SECRET: secret });
console.log(`\nUploaded ${version}. It goes live once Mozilla approves it; check your email or the Developer Hub.`);
