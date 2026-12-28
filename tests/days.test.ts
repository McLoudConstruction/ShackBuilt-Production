import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dates, daysOn, layout, span } from '../src/logic.ts'

test('several days run on weekdays', () => {
  const t = { scheduled_date: '2026-12-31', duration_minutes: 3 * 1440, start_time: '07:00' } // a Thursday
  assert.deepEqual(daysOn(t), ['2026-12-31', '2027-01-01', '2027-01-04'])
  assert.equal(dates(t), 'Dec 31 to Jan 4')
  assert.deepEqual(layout([t]).map(b => [b.start, b.end]), [[480, 1020]])
  assert.deepEqual([15, 180, 1440, 2880].map(span), ['15 min', '3 hr', 'Full day', '2 days'])
  assert.deepEqual(daysOn({ scheduled_date: '2026-12-28', duration_minutes: 60 }), ['2026-12-28'])
})

test('one assignment can have several blocks', async () => {
  const { when, lastDay, blocksOf } = await import('../src/logic.ts')
  const t = { scheduled_date: '2026-12-28', start_time: '08:00', duration_minutes: 240, extra_blocks: [{ date: '2026-12-29', start: null, minutes: 1440 }, { date: '2026-12-30', start: '10:00', minutes: 240 }] }
  assert.equal(when(t), 'Dec 28, 8 AM (4 hr); Dec 29, 8 AM to 5 PM (Full day); Dec 30, 10 AM (4 hr)')
  assert.equal(lastDay(t), '2026-12-30')
  assert.equal(blocksOf({ scheduled_date: null }).length, 0)
})
