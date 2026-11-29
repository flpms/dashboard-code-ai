'use strict';

/**
 * The shapes the API promises. What is not listed here is not sent — a new
 * column stays internal until someone decides the dashboard needs it.
 */

const parseData = raw => {
  try {
    return JSON.parse(raw ?? '{}');
  } catch {
    return {};
  }
};

export const serializeEvent = row => ({
  seq: Number(row.seq),
  sessionId: row.session_id,
  ts: row.ts,
  kind: row.kind,
  agentId: row.agent_id,
  agentType: row.agent_type ?? null,
  parentAgentId: row.parent_agent_id ?? null,
  spanId: row.span_id ?? null,
  name: row.name ?? null,
  category: row.category ?? null,
  status: row.status ?? null,
  data: parseData(row.data),
});

export const serializeEventList = rows => rows.map(serializeEvent);

export const serializeUsage = row => ({
  model: row.model ?? null,
  input: Number(row.input ?? 0),
  output: Number(row.output ?? 0),
  cacheWrite5m: Number(row.cache_write_5m ?? 0),
  cacheWrite1h: Number(row.cache_write_1h ?? 0),
  cacheRead: Number(row.cache_read ?? 0),
});

/**
 * @param {object} row          a sessions row
 * @param {object[]} [usage]    its usage rows, one per model
 */
export const serializeSession = (row, usage = []) => ({
  id: row.id,
  cwd: row.cwd ?? null,
  startedAt: row.started_at,
  lastEventAt: row.last_event_at,
  endedAt: row.ended_at ?? null,
  eventCount: Number(row.event_count),
  usage: usage.map(serializeUsage),
});

/**
 * @param {object[]} rows
 * @param {object[]} [usageRows]  usage per session and model, for these sessions
 */
export const serializeSessionList = (rows, usageRows = []) => {
  const bySession = Map.groupBy(usageRows, usage => usage.session_id);
  return rows.map(row => serializeSession(row, bySession.get(row.id)));
};
