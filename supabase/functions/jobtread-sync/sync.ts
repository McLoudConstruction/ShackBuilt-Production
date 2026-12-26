// Pure JobTread logic, kept apart from the server so it can be tested without a key.
export type Remote = { id: string; name: string; number: string; client: string; address: string }
export type Local = { id: string; name: string; status: string; jobtread_id: string | null; jobtread_closed: boolean }
export type Change = { inserts: Record<string, unknown>[]; updates: { id: string; patch: Record<string, unknown> }[]; added: number; linked: number; closed: number }
type Query = Record<string, unknown>
export type Send = (query: Query) => Promise<any>

export function pave(key: string, fetcher: typeof fetch = fetch): Send {
  return async query => {
    const res = await fetcher('https://api.jobtread.com/pave', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: { $: { grantKey: key }, ...query } }),
      signal: AbortSignal.timeout(20000),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`JobTread ${res.status}: ${text.slice(0, 300)}`)
    try { return JSON.parse(text) } catch { throw new Error(`JobTread: ${text.slice(0, 300)}`) }
  }
}

export async function organizationId(send: Send, configured = ''): Promise<string> {
  if (configured) return configured
  const data = await send({ currentGrant: { user: { memberships: { nodes: { organization: { id: {}, name: {} } } } } } })
  const orgs = (data.currentGrant?.user?.memberships?.nodes ?? []).map((n: any) => n.organization).filter(Boolean)
  if (orgs.length === 1) return orgs[0].id
  if (!orgs.length) throw new Error('This JobTread key has no organization.')
  throw new Error(`This key covers several organizations. Set JOBTREAD_ORG_ID to one of: ${orgs.map((o: any) => `${o.name} = ${o.id}`).join(', ')}`)
}

/** Every job that isn't closed. Throws rather than returning a partial list. */
export async function openJobs(send: Send, org: string): Promise<Remote[]> {
  const jobs: Remote[] = []
  let page = ''
  for (let i = 0; i < 100; i++) {
    const data = await send({ organization: { $: { id: org }, id: {}, jobs: {
      $: { size: 25, where: ['closedOn', '=', null], ...(page ? { page } : {}) },
      nextPage: {},
      nodes: { id: {}, name: {}, number: {}, location: { address: {}, account: { name: {} } } },
    } } })
    const list = data.organization?.jobs
    if (!Array.isArray(list?.nodes)) throw new Error('JobTread sent an unexpected reply.')
    for (const j of list.nodes) jobs.push({ id: j.id, name: j.name ?? '', number: String(j.number ?? ''), client: j.location?.account?.name ?? '', address: j.location?.address ?? '' })
    if (!list.nextPage) return jobs
    page = list.nextPage
  }
  throw new Error('Too many pages of jobs.')
}

const key = (s: string) => s.trim().toLowerCase()

/**
 * JobTread owns name, number, client and address. The app owns everything else.
 * Jobs are never deleted: one that leaves JobTread's open list is marked complete.
 */
export function plan(remote: Remote[], local: Local[], now: string): Change {
  const change: Change = { inserts: [], updates: [], added: 0, linked: 0, closed: 0 }
  const byId = new Map(local.filter(j => j.jobtread_id).map(j => [j.jobtread_id, j]))
  const unlinked = local.filter(j => !j.jobtread_id)
  for (const r of remote) {
    const fields = { name: r.name, jobtread_number: r.number, client: r.client, address: r.address, jobtread_closed: false, jobtread_synced_at: now }
    const have = byId.get(r.id)
    if (have) {
      change.updates.push({ id: have.id, patch: { ...fields, ...(have.jobtread_closed && have.status === 'complete' ? { status: 'active' } : {}) } })
      continue
    }
    // A job typed in by hand is adopted only when the name is unambiguous on both sides.
    const same = unlinked.filter(j => key(j.name) === key(r.name))
    if (same.length === 1 && remote.filter(x => key(x.name) === key(r.name)).length === 1) {
      // Keep a hand-typed client or address if JobTread has none.
      const patch: Record<string, unknown> = { ...fields, jobtread_id: r.id }
      if (!r.client) delete patch.client
      if (!r.address) delete patch.address
      change.updates.push({ id: same[0].id, patch }); change.linked++
    } else { change.inserts.push({ ...fields, jobtread_id: r.id, status: 'active' }); change.added++ }
  }
  // An empty list is more likely a permissions problem than every job closing at once.
  if (remote.length) {
    const open = new Set(remote.map(r => r.id))
    for (const j of local) if (j.jobtread_id && !j.jobtread_closed && !open.has(j.jobtread_id)) {
      change.updates.push({ id: j.id, patch: { status: 'complete', jobtread_closed: true, jobtread_synced_at: now } }); change.closed++
    }
  }
  return change
}
