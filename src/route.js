// Parsing and building Proton Calendar paths: /u/<n>/<view>/<y>/<m>/<d>/<range>
import { ROUTE } from './config.js';

const PATH_RE = /^(\/u\/\d+)?(?:\/([a-z]+))?(?:\/(\d{1,4})\/(\d{1,2})\/(\d{1,2})(?:\/(\d+))?)?\/?$/;

export function parsePath(pathname) {
  const m = PATH_RE.exec(pathname);
  if (!m) return null;
  const [, prefix = '', view, y, mo, d, range] = m;
  return {
    prefix,
    view,
    date: y ? { y: Number(y), m: Number(mo), d: Number(d) } : undefined,
    range: range ? Number(range) : undefined,
  };
}

export function getPrefix(pathname) {
  const m = ROUTE.prefixPattern.exec(pathname);
  return m ? m[0] : '';
}

/** A fresh calendar page with no explicit date: safe to replace with the rolling view. */
export function isRewritable(parsed) {
  if (!parsed || parsed.date) return false;
  return !parsed.view || ROUTE.rewritableViews.includes(parsed.view);
}

export function buildPath(prefix, { view, date, range }) {
  const segments = [view, date.y, date.m, date.d];
  if (range) segments.push(range);
  return `${prefix}/${segments.join('/')}`;
}

/**
 * Result of a rewrite, checked once the app has had time to render.
 * 'unknown' when the app never rendered (slow load, sign-in page): no reason to alarm the user.
 */
export function checkApplied(pending, pathname, appReady) {
  if (!appReady) return 'unknown';
  const now = parsePath(pathname);
  if (!now || (now.range ?? null) !== pending.range) return 'failed';
  // Without a range, Proton drops today's date from the URL, and the view too when it is
  // the user's default view: "/u/3/week/2026/12/7" becomes "/u/3/week" or just "/u/3".
  const viewKept = now.view === pending.view || (pending.range === null && now.view === undefined);
  return viewKept ? 'ok' : 'failed';
}
