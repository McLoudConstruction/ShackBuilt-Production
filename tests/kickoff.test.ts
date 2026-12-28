import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, kickingOff, today } from '../src/logic.ts'

test('kicking off soon: any open job with a date in the next 30 days', () => {
  const job = (name: string, status: string, days: number) => ({ name, status, kickoff_date: addDays(today(), days) })
  const data = { events: [], jobs: [job('active soon', 'active', 5), job('active started', 'active', -1), job('upcoming late', 'upcoming', -1), job('far', 'upcoming', 31), job('done', 'complete', 5)] } as any
  assert.deepEqual(kickingOff(data).map(x => x.job.name), ['upcoming late', 'active soon'])
})
