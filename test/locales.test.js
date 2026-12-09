import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const messages = (locale) => JSON.parse(read(`static/_locales/${locale}/messages.json`));
const locales = readdirSync(new URL('../static/_locales', import.meta.url));
const english = Object.keys(messages('en')).sort();

test('every locale has exactly the English keys, none empty', () => {
  for (const locale of locales) {
    const m = messages(locale);
    assert.deepEqual(Object.keys(m).sort(), english, locale);
    for (const [key, { message }] of Object.entries(m)) assert.ok(message.trim(), `${locale}.${key}`);
  }
});

test('store descriptions fit the Chrome Web Store limit', () => {
  for (const locale of locales) assert.ok(messages(locale).extDescription.message.length <= 132, locale);
});

test('every key used in the code, popup and manifest exists', () => {
  const used = new Set();
  for (const file of ['src/options.js', 'src/content.js', 'src/toast.js']) {
    for (const [, key] of read(file).matchAll(/\bt\('(\w+)'/g)) used.add(key);
  }
  for (const [, key] of read('static/options.html').matchAll(/data-i18n="(\w+)"/g)) used.add(key);
  for (const [, key] of read('static/manifest.base.json').matchAll(/__MSG_(\w+)__/g)) used.add(key);
  assert.deepEqual([...used].sort(), english);
});
