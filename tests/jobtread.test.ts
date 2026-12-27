import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openJobs, organizationId, pave, plan, vendors, type Local, type Remote } from '../supabase/functions/jobtread-sync/sync.ts'

const r = (id: string, name: string): Remote => ({ id, name, number: '1', client: '', address: '' })
const l = (id: string, name: string, extra: Partial<Local> = {}): Local => ({ id, name, status: 'active', jobtread_id: null, jobtread_closed: false, ...extra })

test('adds new jobs and links a hand-typed one without blanking its fields', () => {
  const c = plan([r('a', 'Smith '), r('b', 'New')], [l('1', 'smith')], 'now')
  assert.equal(c.linked, 1); assert.equal(c.added, 1)
  assert.equal(c.updates[0].patch.jobtread_id, 'a')
  assert.ok(!('address' in c.updates[0].patch))
})
test('ambiguous names are not linked', () => {
  assert.equal(plan([r('a', 'X')], [l('1', 'x'), l('2', 'X')], 'now').added, 1)
})
test('closed jobs are completed, reopened ones return, app fields are left alone', () => {
  const c = plan([r('a', 'A')], [l('1', 'A', { jobtread_id: 'a', jobtread_closed: true, status: 'complete' }), l('2', 'B', { jobtread_id: 'b' }), l('3', 'Manual')], 'now')
  assert.equal(c.updates[0].patch.status, 'active')
  assert.equal(c.closed, 1); assert.equal(c.updates[1].id, '2'); assert.equal(c.updates.length, 2)
  assert.ok(!('pm' in c.updates[0].patch) && !('info' in c.updates[0].patch))
})
test('an empty reply closes nothing', () => {
  assert.equal(plan([], [l('1', 'A', { jobtread_id: 'a' })], 'now').closed, 0)
})
test('reads every page, sends the key, and only queries', async () => {
  const sent: any[] = []
  const fake = (async (_: string, o: any) => {
    const q = JSON.parse(o.body).query; sent.push(q)
    if (q.currentGrant) return new Response(JSON.stringify({ currentGrant: { user: { memberships: { nodes: [{ organization: { id: 'o', name: 'SB' } }] } } } }))
    const second = q.organization.jobs.$.page === 'p2'
    return new Response(JSON.stringify({ organization: { jobs: { nextPage: second ? null : 'p2', nodes: [{ id: second ? '2' : '1', name: 'J', location: { address: 'x', account: { name: 'c' } } }] } } }))
  }) as typeof fetch
  const send = pave('k', fake)
  const jobs = await openJobs(send, await organizationId(send))
  assert.equal(jobs.length, 2); assert.equal(jobs[0].client, 'c')
  assert.ok(sent.every(q => q.$.grantKey === 'k'))
  assert.ok(!JSON.stringify(sent).match(/"(create|update|delete)/))
})
test('a bad key is reported', async () => {
  const send = pave('k', (async () => new Response('Supplied key is invalid or expired', { status: 401 })) as typeof fetch)
  await assert.rejects(openJobs(send, 'o'), /invalid or expired/)
})
test('vendors: only that account type, blank names dropped', async () => {
  let asked: any
  const send = async (q: any) => { asked = q.organization.accounts.$; return { organization: { accounts: { nodes: [{ id: 'v', name: ' Acme ' }, { id: 'w', name: '' }] } } } }
  assert.deepEqual(await vendors(send, 'o'), [{ jobtread_id: 'v', name: 'Acme' }])
  assert.deepEqual(asked.where, ['type', '=', 'vendor'])
})
