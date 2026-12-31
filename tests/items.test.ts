import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agenda, grouped } from '../src/logic.ts'

const task = (title: string, extra: object = {}) => ({ id: title, title, job_id: 'j', done_at: null, scheduled_date: null, assigned_to: null, ...extra }) as any

test('a job list is grouped by when, with lines left under their task', () => {
  const groups = grouped([
    task('no date'), task('later', { scheduled_date: '2027-02-01' }), task('soon', { scheduled_date: '2027-01-10' }),
    task('late', { scheduled_date: '2027-01-01' }), task('done', { done_at: '2027-01-02T00:00:00Z' }), task('line', { parent_id: 'soon' }),
  ], '2027-01-05')
  assert.deepEqual(groups.map(g => [g.name, g.list.map(t => t.title)]), [['Late', ['late']], ['This week', ['soon']], ['Later', ['later']], ['No date', ['no date']], ['Done', ['done']]])
})

test('private tasks stay out of the meeting', () => {
  const data = { members: [], events: [], meetings: [], jobs: [{ id: 'j', status: 'active' }], tasks: [task('shared'), task('mine', { private_to: 'a@x.com' }), task('shop', { job_id: null }), task('my shop', { job_id: null, private_to: 'a@x.com' })] } as any
  const s = agenda(data, { id: 'm', job_notes: {} } as any)
  assert.deepEqual(s.jobs[0].next.map(t => t.title), ['shared'])
  assert.deepEqual(s.checklist.map(t => t.title), ['shop'])
})

test('morning and afternoon stand in for a start time', async () => {
  const { when, byDay, timePatch } = await import('../src/logic.ts')
  const t = (extra: object) => task('x', { scheduled_date: '2027-01-04', ...extra })
  assert.equal(when(t({ day_part: 'am' })), 'Jan 4, Morning')
  assert.deepEqual(byDay([t({ title: 'pm', day_part: 'pm' }), t({ title: 'ten', start_time: '10:00' }), t({ title: 'am', day_part: 'am' })])[0].list.map(x => x.time), ['Morning', '10 AM', 'Afternoon'])
  assert.deepEqual(timePatch('pm'), { start_time: null, day_part: 'pm' })
  assert.deepEqual(timePatch('09:00'), { start_time: '09:00', day_part: '' })
})
