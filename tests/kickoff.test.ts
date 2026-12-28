import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, kickingOff, today } from '../src/logic.ts'

test('kicking off soon: any open job with a date in the next 30 days', () => {
  const job = (name: string, status: string, days: number) => ({ name, status, kickoff_date: addDays(today(), days) })
  const data = { events: [], jobs: [job('active soon', 'active', 5), job('active started', 'active', -1), job('upcoming late', 'upcoming', -1), job('far', 'upcoming', 31), job('done', 'complete', 5)] } as any
  assert.deepEqual(kickingOff(data).map(x => x.job.name), ['upcoming late', 'active soon'])
})

test('a job with a future kickoff is listed as upcoming', async () => {
  const { stage, addDays, today } = await import('../src/logic.ts')
  const job = (status: string, kickoff_date: string | null) => ({ status, kickoff_date }) as any
  assert.equal(stage(job('active', addDays(today(), 1))), 'upcoming')
  assert.equal(stage(job('active', today())), 'active')
  assert.equal(stage(job('complete', addDays(today(), 1))), 'complete')
  assert.equal(stage(job('active', null)), 'active')
})
