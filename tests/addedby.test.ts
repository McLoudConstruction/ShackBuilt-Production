import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addedBy } from '../src/logic.ts'

test('added by: nickname, removed member, unknown', () => {
  const members = [{ email: 'sam@x.com', name: 'Samuel', nickname: 'Sam', role: 'member' as const }]
  assert.equal(addedBy(members, 'sam@x.com'), 'Added by Sam')
  assert.equal(addedBy(members, 'gone@x.com'), 'Added by gone')
  assert.equal(addedBy(members, null), '')
})
