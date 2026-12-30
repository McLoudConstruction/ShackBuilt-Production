import test from 'node:test'
import assert from 'node:assert/strict'
import { carryOver, fillBlanks, matchJob, toSnapshot, type Imported } from '../src/importLogic.ts'
import { parseSheet, type Piece } from '../src/importParse.ts'

// [y, size, text, x]
const page = (rows: [number, number, string, number?][]): Piece[] => rows.map(([y, size, str, x = 40]) => ({ page: 1, x, y, size, str }))

test('reads a meeting sheet', () => {
  const m = parseSheet(page([
    [700, 18, 'Production Meeting'], [680, 10, 'Date: 2026-11-02'], [667, 10, 'Attendees: ______'],
    [640, 12, 'JOBS Nov 2 to Nov 8'], [620, 11, 'Smith'], [607, 10, 'PM: Pat'], [607, 10, 'Target finish: __________', 130],
    [590, 9, 'Completed this week'], [573, 10, 'Demo', 64],
    [557, 9, 'To complete next week'],
    [540, 10, 'A long item that wraps (Assigned: Acme', 64], [527, 10, 'Drywall; Internal: Sam)', 64], [515, 9, 'Bring lifts.', 64],
    [498, 10, 'Tape', 64],
    [480, 9, 'Meeting notes'], [467, 10, 'On track.', 50],
    [440, 12, 'ACTION ITEMS AND NOTES'], [420, 10, 'Order doors'],
  ]))!
  assert.equal(m.meeting_date, '2026-11-02')
  assert.deepEqual(m.attendees, [])
  const [j] = m.jobs
  assert.deepEqual([j.name, j.pm, j.target_date, j.notes], ['Smith', 'Pat', '', 'On track.'])
  assert.deepEqual(j.completed.map(x => [x.title, x.done]), [['Demo', true]])
  assert.deepEqual(j.upcoming[0], { title: 'A long item that wraps', subcontractor: 'Acme Drywall', who: 'Sam', note: 'Bring lifts.', done: false })
  assert.equal(j.upcoming[1].title, 'Tape')
  assert.equal(m.notes, 'Order doors')
})

test('rejects other documents', () => assert.equal(parseSheet(page([[700, 10, 'Invoice']])), null))

const item = (title: string, done = false) => ({ title, subcontractor: 'Drywall', who: '', note: '', done })
const meeting: Imported = {
  meeting_date: '2026-11-02', attendees: ['A'], notes: '',
  jobs: [{ name: 'Smith', pm: 'Pat', target_date: 'soon', blockers: 'b', notes: 'n', completed: [item('Demo', true)], upcoming: [item('Hang board'), item('Tape'), item(''), item('Prime', true)] }],
  events: [{ section: 'kick', job: 'X', pm: '', date: '', details: '', notes: '' }],
}
let n = 0
const id = () => String(++n)

test('matches a job by name or a single partial name', () => {
  const jobs = [{ id: 'j1', name: 'Smith Remodel' }, { id: 'j2', name: '' }] as any
  assert.equal(matchJob(jobs, 'smith remodel'), 'j1')
  assert.equal(matchJob(jobs, 'Smith'), 'j1')
  assert.equal(matchJob(jobs, 'Smi'), '')
  assert.equal(matchJob([...jobs, { id: 'j3', name: 'Smith Deck' }], 'Smith'), '')
})

test('builds history without blank lines or bad dates', () => {
  const s = toSnapshot(meeting, ['j1'], 'm1', id)
  assert.equal(s.jobs[0].id, 'j1')
  assert.equal(s.jobs[0].target_date, null)
  assert.equal(s.jobs[0].next.length, 3)
  assert.ok(s.jobs[0].done[0].done_at)
  assert.equal(s.events[0].event_date, null)
})

test('carries over only new, unfinished items and fills only blanks', () => {
  const data = { tasks: [{ job_id: 'j1', title: 'tape', done_at: null }] } as any
  assert.deepEqual(carryOver(meeting, ['j1'], data).map(r => r.title), ['Hang board'])
  assert.deepEqual(carryOver(meeting, [''], data), [])
  assert.deepEqual(fillBlanks({ pm: 'Lee', target_date: null, blockers: '' } as any, meeting.jobs[0]), { blockers: 'b' })
})
