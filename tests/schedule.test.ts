import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byDate, clock, layout } from '../src/logic.ts'

test('orders by date then time, undated last', () => {
  const a = { scheduled_date: '2026-12-28', start_time: '13:00' }, b = { scheduled_date: '2026-12-28', start_time: '08:00' }, c = { scheduled_date: null }
  assert.deepEqual([c, a, b].sort(byDate), [b, a, c])
})
test('formats times', () => { assert.equal(clock('00:00:00'), '12 AM'); assert.equal(clock('13:30'), '1:30 PM') })
test('overlaps sit side by side, others use the full width', () => {
  const blocks = layout([{ start_time: '09:00', duration_minutes: 120 }, { start_time: '10:00' }, { start_time: '12:00', duration_minutes: 15 }, {}])
  assert.deepEqual(blocks.map(b => [b.start, b.end, b.col, b.cols]), [[540, 660, 0, 2], [600, 660, 1, 2], [720, 750, 0, 1]])
})
