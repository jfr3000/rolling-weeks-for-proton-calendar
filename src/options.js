import { applyToActiveTab } from './apply.js';
import { DEFAULT_SETTINGS } from './config.js';
import { normalizeSettings } from './dates.js';
import { t } from './i18n.js';

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const status = $('status');

// The HTML carries the English text; replace it with the browser's language where we have one.
for (const el of document.querySelectorAll('[data-i18n]')) {
  el.textContent = t(el.dataset.i18n, el.textContent);
}
// Some languages name the unit in the choice itself ("3 Wochen"), others show the bare number.
for (const option of $('weeks').options) {
  const n = option.value;
  option.textContent = n === '1' ? t('weeksOptionOne', n) : t('weeksOption', n, [n]);
}
document.documentElement.lang = api.i18n?.getUILanguage?.() || 'en';

function flash(text) {
  status.textContent = text;
  setTimeout(() => { status.textContent = ''; }, 2000);
}

function render(settings) {
  $('weeks').value = String(settings.weeks);
  $('startWeeksBack').value = String(settings.startWeeksBack);
  $('autoApply').checked = settings.autoApply;
}

async function save() {
  const settings = normalizeSettings({
    weeks: $('weeks').value,
    startWeeksBack: $('startWeeksBack').value,
    autoApply: $('autoApply').checked,
  });
  await api.storage.sync.set(settings);
  flash(t('saved', 'Saved'));
}

api.storage.sync
  .get(DEFAULT_SETTINGS)
  .then((raw) => render(normalizeSettings(raw)))
  .catch(() => render(normalizeSettings()));

for (const id of ['weeks', 'startWeeksBack', 'autoApply']) {
  $(id).addEventListener('change', () => save().catch(() => flash(t('saveFailed', 'Could not save'))));
}

$('apply').addEventListener('click', async () => {
  if (await applyToActiveTab()) window.close();
  else flash(t('openCalendarFirst', 'Open Proton Calendar in this tab first'));
});
