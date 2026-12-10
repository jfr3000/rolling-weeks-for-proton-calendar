// Text in the browser's UI language, from static/_locales. The English fallback covers the
// case where the i18n API is missing or the extension was reloaded under a running page.
const api = globalThis.browser ?? globalThis.chrome;

export function t(key, fallback = '', substitutions) {
  try {
    return api?.i18n?.getMessage(key, substitutions) || fallback;
  } catch {
    return fallback;
  }
}
