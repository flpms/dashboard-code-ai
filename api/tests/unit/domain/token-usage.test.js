import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  cleanUsage,
  isEmptyUsage,
  UsageTracker,
  usageDelta,
  usageOf,
} from '../../../app/v1/domain/token-usage.js';

const API_USAGE = {
  input_tokens: 2,
  output_tokens: 300,
  cache_creation_input_tokens: 33584,
  cache_read_input_tokens: 46679,
  cache_creation: { ephemeral_1h_input_tokens: 33584, ephemeral_5m_input_tokens: 0 },
};

describe('usageOf', () => {
  it('renames the API usage block and keeps the cache write split', () => {
    assert.deepEqual(usageOf(API_USAGE), {
      input: 2,
      output: 300,
      cacheWrite5m: 0,
      cacheWrite1h: 33584,
      cacheRead: 46679,
    });
  });

  it('counts a cache write without its split as the 5-minute cache', () => {
    const usage = usageOf({ input_tokens: 1, cache_creation_input_tokens: 50 });
    assert.equal(usage.cacheWrite5m, 50);
    assert.equal(usage.cacheWrite1h, 0);
  });

  it('turns anything that is not a positive number into zero', () => {
    assert.ok(isEmptyUsage(usageOf({ input_tokens: -4, output_tokens: 'x' })));
    assert.ok(isEmptyUsage(usageOf(null)));
  });
});

describe('usageDelta', () => {
  it('answers what the second reading adds, never less than zero', () => {
    const before = usageOf({ output_tokens: 10, input_tokens: 5 });
    const after = usageOf({ output_tokens: 25, input_tokens: 3 });
    assert.deepEqual(usageDelta(after, before), {
      input: 0,
      output: 15,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      cacheRead: 0,
    });
  });
});

describe('cleanUsage', () => {
  it('keeps only the known fields, as whole non-negative numbers', () => {
    assert.deepEqual(cleanUsage({ input: 3.7, output: -1, extra: 9 }), {
      input: 3,
      output: 0,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      cacheRead: 0,
    });
  });
});

describe('UsageTracker', () => {
  const message = (id, usage, model = 'claude-opus-5-5') => ({ id, model, usage });

  it('counts a message split over several lines once', () => {
    const tracker = UsageTracker();
    const first = tracker.track(message('msg_1', API_USAGE));
    const repeat = tracker.track(message('msg_1', API_USAGE));

    assert.equal(first.messageId, 'msg_1');
    assert.equal(first.model, 'claude-opus-5-5');
    assert.equal(first.usage.cacheRead, 46679);
    assert.equal(repeat, null);
  });

  it('records only the growth of a streamed message', () => {
    const tracker = UsageTracker();
    tracker.track(message('msg_1', { output_tokens: 10 }));
    const grown = tracker.track(message('msg_1', { output_tokens: 25 }));
    assert.equal(grown.usage.output, 15);
  });

  it('ignores lines of a model that never ran and lines without usage', () => {
    const tracker = UsageTracker();
    assert.equal(tracker.track(message('msg_x', API_USAGE, '<synthetic>')), null);
    assert.equal(tracker.track({ id: 'msg_y' }), null);
    assert.equal(tracker.track(undefined), null);
  });
});
