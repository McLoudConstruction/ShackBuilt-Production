import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assignees, assignment, colorOf, named } from '../src/logic.ts'

const members = [{ email: 'a@x', name: 'Ann', role: 'admin' }, { email: 'b@x', name: 'Bo', role: 'member', color: '#000000' }] as any
test('several people on one assignment', () => {
  const t = { assigned_to: 'a@x', also_assigned: ['b@x', 'a@x'] } as any
  assert.deepEqual(assignees(t), ['a@x', 'b@x'])
  assert.equal(named(members)(t).who, 'Ann & Bo')
  assert.deepEqual(assignment([]), { assigned_to: null, also_assigned: [] })
  assert.notEqual(colorOf(members, 'a@x'), colorOf(members, 'b@x'))
  assert.equal(colorOf(members, 'b@x'), '#000000')
})

test('nicknames replace names wherever they are typed', async () => {
  const { shown, displayName } = await import('../src/logic.ts')
  const team = [{ email: 'c@x', name: 'Chris Chapman', nickname: 'Chappy' }] as any
  assert.equal(displayName(team[0]), 'Chappy')
  assert.equal(shown(team, 'chris chapman'), 'Chappy')
  assert.equal(shown(team, 'Blake & Chris Chapman'), 'Blake & Chappy')
  assert.equal(shown(team, 'Chris'), 'Chris')
})
