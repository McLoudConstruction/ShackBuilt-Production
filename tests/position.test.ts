import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byPosition } from '../src/logic.ts'

test('team order: senior PM, PM, assistant PM, apprentice, then anyone not set', () => {
  const m = (name: string, position = '') => ({ name, position, email: name, role: 'member' }) as any
  const team = [m('Unset'), m('App', 'Apprentice'), m('Asst', 'Assistant PM'), m('Zed', 'PM'), m('Amy', 'PM'), m('Sr', 'Senior PM')]
  assert.deepEqual(team.sort(byPosition).map(x => x.name), ['Sr', 'Amy', 'Zed', 'Asst', 'App', 'Unset'])
})
