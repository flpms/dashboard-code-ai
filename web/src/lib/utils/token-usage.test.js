import { describe, expect, it } from 'vitest';

import { contextWindowOf, costOf, summarizeUsage, usageFrom } from './token-usage.js';

describe('costOf', () => {
  it('prices each kind of token at its own rate', () => {
    const usage = usageFrom({
      input: 1_000_000,
      output: 1_000_000,
      cacheWrite5m: 1_000_000,
      cacheWrite1h: 1_000_000,
      cacheRead: 1_000_000,
    });
    // Opus 5.5: 4 in, 20 out, 5 (1.25×) and 8 (2×) to write the cache, 0.2 to read it.
    expect(costOf('claude-opus-5-5', usage)).toBeCloseTo(4 + 20 + 5 + 8 + 0.2);
  });

  it('picks the most specific model family', () => {
    const output = usageFrom({ output: 1_000_000 });
    expect(costOf('claude-opus-5', output)).toBeCloseTo(25);
    expect(costOf('claude-sonnet-4-5-20250929', output)).toBeCloseTo(15);
  });

  it('answers null for a model it has no price for', () => {
    expect(costOf('some-other-model', usageFrom({ output: 10 }))).toBeNull();
    expect(costOf(null, usageFrom({ output: 10 }))).toBeNull();
  });
});

describe('contextWindowOf', () => {
  it('knows the window of the model family', () => {
    expect(contextWindowOf('claude-opus-5-5')).toBe(1_000_000);
    expect(contextWindowOf('claude-haiku-4-5')).toBe(200_000);
    expect(contextWindowOf('mystery')).toBeNull();
  });
});

describe('summarizeUsage', () => {
  it('adds up the rows of a session and lists the models without a price', () => {
    const summary = summarizeUsage([
      {
        model: 'claude-opus-5-5',
        input: 0,
        output: 1_000_000,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
        cacheRead: 0,
      },
      { model: 'mystery', input: 10, output: 0, cacheWrite5m: 0, cacheWrite1h: 0, cacheRead: 0 },
    ]);
    expect(summary.tokens).toBe(1_000_010);
    expect(summary.costUsd).toBeCloseTo(20);
    expect(summary.unpriced).toEqual(['mystery']);
  });

  it('reads an empty session as zero', () => {
    expect(summarizeUsage(undefined)).toMatchObject({ tokens: 0, costUsd: 0, unpriced: [] });
  });
});
