import { test } from 'node:test'
import assert from 'node:assert/strict'
import { endTime, finished, lineStatus } from '../src/logic.ts'

test('a line is not scheduled, then scheduled, then confirmed', () => {
  assert.equal(lineStatus({ scheduled_date: null, done_at: null }), 'Not scheduled')
  assert.equal(lineStatus({ scheduled_date: '2027-01-04', done_at: null }), 'Scheduled')
  assert.equal(lineStatus({ scheduled_date: '2027-01-04', done_at: 'x' }), 'Confirmed')
})
test('a confirmed line stays on the schedule', () => {
  assert.equal(finished({ done_at: 'x', parent_id: 'a' }), false)
  assert.equal(finished({ done_at: 'x', parent_id: null }), true)
})
test('the end of a time window', () => {
  assert.equal(endTime('08:00:00', 240), '12:00')
  assert.equal(endTime(null, 60), null)
  assert.equal(endTime('08:00', 1440), null)
})
