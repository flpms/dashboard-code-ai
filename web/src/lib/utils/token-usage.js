/**
 * Token usage: adding it up and putting a price on it.
 *
 * The collector records, per assistant message, only the tokens that message
 * added, so every total here is a plain sum. The price is an estimate at the
 * Claude API's list prices: a subscription plan does not bill per token, and
 * Bedrock or Vertex have their own prices.
 *
 * @import { TokenUsage, UsageRow } from '$lib/types.js'
 */

export const USAGE_FIELDS = Object.freeze(
  /** @type {const} */ (['input', 'output', 'cacheWrite5m', 'cacheWrite1h', 'cacheRead'])
);

// Cache writes cost a multiple of the model's input price, the same on every
// current model: 1.25× for the 5-minute cache, 2× for the 1-hour one.
const CACHE_WRITE_5M = 1.25;
const CACHE_WRITE_1H = 2;

const PER_TOKEN = 1 / 1_000_000;

/**
 * US$ per million tokens and the context window, per model family. The most
 * specific prefix comes first: `claude-opus-5` would also match Opus 5.5.
 * Prices are the published API list prices as of 2026-11.
 */
const MODELS = Object.freeze([
  { prefix: 'claude-fable-5-2', input: 8, output: 40, cacheRead: 0.2, window: 1_000_000 },
  { prefix: 'claude-mythos-5-2', input: 8, output: 40, cacheRead: 0.2, window: 1_000_000 },
  { prefix: 'claude-fable-5', input: 10, output: 50, cacheRead: 1, window: 1_000_000 },
  { prefix: 'claude-mythos-5', input: 10, output: 50, cacheRead: 1, window: 1_000_000 },
  { prefix: 'claude-opus-5-5', input: 4, output: 20, cacheRead: 0.2, window: 1_000_000 },
  { prefix: 'claude-opus-5', input: 5, output: 25, cacheRead: 0.5, window: 1_000_000 },
  { prefix: 'claude-opus-4-8', input: 5, output: 25, cacheRead: 0.5, window: 1_000_000 },
  { prefix: 'claude-opus-4-7', input: 5, output: 25, cacheRead: 0.5, window: 1_000_000 },
  { prefix: 'claude-opus-4-6', input: 5, output: 25, cacheRead: 0.5, window: 1_000_000 },
  { prefix: 'claude-opus-4-5', input: 5, output: 25, cacheRead: 0.5, window: 200_000 },
  { prefix: 'claude-opus-4', input: 15, output: 75, cacheRead: 1.5, window: 200_000 },
  { prefix: 'claude-sonnet-5-5', input: 2, output: 10, cacheRead: 0.1, window: 1_000_000 },
  { prefix: 'claude-sonnet-5', input: 2, output: 10, cacheRead: 0.2, window: 1_000_000 },
  { prefix: 'claude-sonnet-4-6', input: 3, output: 15, cacheRead: 0.3, window: 1_000_000 },
  { prefix: 'claude-sonnet-4', input: 3, output: 15, cacheRead: 0.3, window: 200_000 },
  { prefix: 'claude-haiku-5-5', input: 0.1, output: 0.5, cacheRead: 0.01, window: 1_000_000 },
  { prefix: 'claude-haiku-4-5', input: 1, output: 5, cacheRead: 0.1, window: 200_000 },
]);

/** @param {string|null|undefined} model */
const familyOf = model => (model ? MODELS.find(row => model.startsWith(row.prefix)) : undefined);

/** @returns {TokenUsage} */
export const emptyUsage = () => ({
  input: 0,
  output: 0,
  cacheWrite5m: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
});

/**
 * @param {Record<string, any>|null|undefined} raw
 * @returns {TokenUsage}
 */
export const usageFrom = raw => {
  const usage = emptyUsage();
  USAGE_FIELDS.forEach(field => {
    const value = Number(raw?.[field] ?? 0);
    usage[field] = Number.isFinite(value) && value > 0 ? value : 0;
  });
  return usage;
};

/**
 * @param {TokenUsage} a
 * @param {TokenUsage} b
 * @returns {TokenUsage}
 */
export const addUsage = (a, b) => {
  const sum = emptyUsage();
  USAGE_FIELDS.forEach(field => (sum[field] = a[field] + b[field]));
  return sum;
};

/** @param {TokenUsage} usage */
export const totalTokens = usage => USAGE_FIELDS.reduce((sum, field) => sum + usage[field], 0);

/**
 * What the model had in its context for one message: everything it read,
 * cached or not.
 *
 * @param {TokenUsage} usage
 */
export const contextTokens = usage =>
  usage.input + usage.cacheRead + usage.cacheWrite5m + usage.cacheWrite1h;

/**
 * Estimated cost in US$, or null for a model whose price is not known.
 *
 * @param {string|null|undefined} model
 * @param {TokenUsage} usage
 * @returns {number|null}
 */
export const costOf = (model, usage) => {
  const family = familyOf(model);
  if (!family) return null;
  const perMillion =
    usage.input * family.input +
    usage.output * family.output +
    usage.cacheWrite5m * family.input * CACHE_WRITE_5M +
    usage.cacheWrite1h * family.input * CACHE_WRITE_1H +
    usage.cacheRead * family.cacheRead;
  return perMillion * PER_TOKEN;
};

/**
 * The largest context the model accepts, or null when not known.
 *
 * @param {string|null|undefined} model
 * @returns {number|null}
 */
export const contextWindowOf = model => familyOf(model)?.window ?? null;

/**
 * One session's usage rows (one per model) → its totals.
 *
 * @param {UsageRow[]|undefined} rows
 * @returns {{ usage: TokenUsage, tokens: number, costUsd: number, unpriced: string[] }}
 */
export const summarizeUsage = (rows = []) => {
  const usage = rows.reduce((sum, row) => addUsage(sum, usageFrom(row)), emptyUsage());
  const costs = rows.map(row => ({ model: row.model, cost: costOf(row.model, usageFrom(row)) }));
  return {
    usage,
    tokens: totalTokens(usage),
    costUsd: costs.reduce((sum, { cost }) => sum + (cost ?? 0), 0),
    unpriced: [
      ...new Set(costs.filter(({ cost }) => cost === null).map(({ model }) => model ?? '?')),
    ],
  };
};
