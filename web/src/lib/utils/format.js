/**
 * Presentation helpers. Pure functions in, strings out — nothing is formatted
 * inside a template, so every screen renders the same way and one test covers
 * all of them.
 */

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const clockFormatter = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'medium' });
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/**
 * @param {string|Date|number|null|undefined} value
 * @returns {string}
 */
export const formatDateTime = value => (value ? dateFormatter.format(new Date(value)) : '—');

/**
 * @param {string|Date|number|null|undefined} value
 * @returns {string}
 */
export const formatClock = value =>
  value === null || value === undefined ? '—' : clockFormatter.format(new Date(value));

// Each unit is a row: the first whose limit the value is under wins.
const DURATION_UNITS = Object.freeze([
  { below: 1_000, render: (/** @type {number} */ ms) => `${Math.round(ms)} ms` },
  { below: 60_000, render: (/** @type {number} */ ms) => `${decimal.format(ms / 1000)} s` },
  {
    below: Infinity,
    render: (/** @type {number} */ ms) =>
      `${Math.floor(ms / 60_000)} min ${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')} s`,
  },
]);

/**
 * @param {number|null|undefined} ms
 * @returns {string}
 */
export const formatDuration = ms => {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  const unit = DURATION_UNITS.find(({ below }) => ms < below) ?? DURATION_UNITS[2];
  return unit.render(Math.max(0, ms));
};

/**
 * A path as a reviewer reads it: relative to the session folder when inside it.
 *
 * @param {string} path
 * @param {string|null} [cwd]
 * @returns {string}
 */
export const shortPath = (path, cwd) => {
  if (!cwd || !path.startsWith(`${cwd}/`)) return path;
  return path.slice(cwd.length + 1);
};

/**
 * The last folder of a path, for naming a session by where it runs.
 *
 * @param {string|null|undefined} path
 * @returns {string}
 */
export const baseName = path => (path ? (path.split(/[\\/]/).filter(Boolean).at(-1) ?? path) : '—');

/**
 * A link from collected data (an advisory URL) is only rendered when it is
 * plain https — never a `javascript:` or `data:` URL smuggled into a report.
 *
 * @param {string|null|undefined} url
 * @returns {string|undefined}
 */
export const safeLink = url => (/^https:\/\//i.test(url ?? '') ? (url ?? undefined) : undefined);

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

/**
 * A token count as a person reads it: "850", "12 mil", "1,2 mi".
 *
 * @param {number|null|undefined} value
 * @returns {string}
 */
export const formatTokens = value =>
  value === null || value === undefined || Number.isNaN(value) ? '—' : compact.format(value);

/**
 * An estimated cost in dollars; under a cent reads as such instead of "US$ 0,00".
 *
 * @param {number|null|undefined} value
 * @returns {string}
 */
export const formatUsd = value => {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  if (value > 0 && value < 0.01) return `< ${usd.format(0.01)}`;
  return usd.format(value);
};

/**
 * @param {number|null|undefined} ratio  0..1
 * @returns {string}
 */
export const formatPercent = ratio =>
  ratio === null || ratio === undefined || Number.isNaN(ratio) ? '—' : percent.format(ratio);

/**
 * A model id without the family prefix every model shares: "opus-5-5".
 *
 * @param {string|null|undefined} model
 * @returns {string}
 */
export const shortModel = model => (model ? model.replace(/^claude-/, '') : '—');
