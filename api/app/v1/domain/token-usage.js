'use strict';

/**
 * Token usage of a Claude Code session, read from its transcript.
 *
 * Hooks never carry usage; every assistant line of a transcript does, in
 * `message.usage`, the same block the Messages API returns. One message is
 * split over several lines (thinking, text, each tool call) that repeat the
 * same `message.id` and the same usage, and a streamed message may grow its
 * `output_tokens` from one line to the next. So what is recorded is the
 * *difference* from what was already counted for that message: summing every
 * usage event gives the exact total, in SQL as in the dashboard.
 *
 * Pure: no I/O, no clock.
 *
 * @typedef {Object} TokenUsage
 * @property {number} input         uncached input tokens
 * @property {number} output        output tokens, thinking included
 * @property {number} cacheWrite5m  input written to the 5-minute cache
 * @property {number} cacheWrite1h  input written to the 1-hour cache
 * @property {number} cacheRead     input served from the cache
 */

export const USAGE_FIELDS = Object.freeze([
  'input',
  'output',
  'cacheWrite5m',
  'cacheWrite1h',
  'cacheRead',
]);

// Claude Code writes errors and interruptions as assistant lines from a model
// that never ran; they cost nothing and name no real model.
const SYNTHETIC_MODEL = '<synthetic>';

const count = value => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** @returns {TokenUsage} */
export const emptyUsage = () =>
  /** @type {TokenUsage} */ (Object.fromEntries(USAGE_FIELDS.map(field => [field, 0])));

/**
 * The API's usage block → the collector's names. A cache write without its
 * 5m/1h split (older Claude Code releases) counts as 5-minute, the API default.
 *
 * @param {Record<string, any>|null|undefined} usage
 * @returns {TokenUsage}
 */
export const usageOf = usage => {
  const split = usage?.cache_creation;
  const written = count(usage?.cache_creation_input_tokens);

  return {
    input: count(usage?.input_tokens),
    output: count(usage?.output_tokens),
    cacheWrite5m: split ? count(split.ephemeral_5m_input_tokens) : written,
    cacheWrite1h: count(split?.ephemeral_1h_input_tokens),
    cacheRead: count(usage?.cache_read_input_tokens),
  };
};

/**
 * What `current` adds over `previous`, field by field, never negative.
 *
 * @param {TokenUsage} current
 * @param {TokenUsage} previous
 * @returns {TokenUsage}
 */
export const usageDelta = (current, previous) =>
  /** @type {TokenUsage} */ (
    Object.fromEntries(
      USAGE_FIELDS.map(field => [field, Math.max(0, current[field] - previous[field])])
    )
  );

/** @param {TokenUsage} usage */
export const isEmptyUsage = usage => USAGE_FIELDS.every(field => !usage[field]);

/**
 * Sanitises usage that crossed a boundary (a hook payload, a stored row).
 *
 * @param {Record<string, any>|null|undefined} raw
 * @returns {TokenUsage}
 */
export const cleanUsage = raw =>
  /** @type {TokenUsage} */ (
    Object.fromEntries(USAGE_FIELDS.map(field => [field, count(raw?.[field])]))
  );

/**
 * Remembers what each message already counted and answers with what a new
 * line adds, or null when it adds nothing.
 */
export const UsageTracker = () => {
  const counted = new Map();

  /**
   * @param {Record<string, any>} message  the `message` of an assistant line
   * @returns {{ messageId: string, model: string|null, usage: TokenUsage } | null}
   */
  const track = message => {
    if (!message?.id || !message.usage || message.model === SYNTHETIC_MODEL) return null;

    const current = usageOf(message.usage);
    const delta = usageDelta(current, counted.get(message.id) ?? emptyUsage());
    counted.set(message.id, current);
    if (isEmptyUsage(delta)) return null;

    return { messageId: message.id, model: message.model ?? null, usage: delta };
  };

  return { track };
};
