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
