import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportingWeeks } from '../dist/dashboard-insights.js';

test('dashboard weeks start on Monday and use Asia/Ho_Chi_Minh at date boundaries', () => {
  const sunday = reportingWeeks(Date.parse('2026-12-13T16:59:00Z'), 2);
  const monday = reportingWeeks(Date.parse('2026-12-13T17:00:00Z'), 2);
  assert.equal(sunday[1].start, '2026-12-07');
  assert.equal(monday[1].start, '2026-12-14');
  assert.equal(monday[1].end, '2026-12-20');
  assert.equal(monday[0].untilSeconds, monday[1].fromSeconds);
  assert.equal(new Date(monday[1].fromSeconds * 1000).toISOString(), '2026-12-13T17:00:00.000Z');
});
