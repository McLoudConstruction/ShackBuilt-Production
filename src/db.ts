import { createClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import type { FormKind } from './forms'

export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_KEY)

export type Job = { id: string; name: string; client: string; contact_name: string | null; contact_name_2: string; address: string; pm: string; status: 'upcoming' | 'active' | 'complete'; kickoff_date: string | null; target_date: string | null; info: string; blockers: string; jobtread_id: string | null; jobtread_number: string; jobtread_closed: boolean; jobtread_synced_at: string | null }
export type Task = { id: string; job_id: string | null; kind: 'weekly' | 'check' | 'todo'; title: string; note: string; assignee: string; internal: string; done_at: string | null; assigned_to: string | null; also_assigned?: string[]; scheduled_date: string | null; start_time?: string | null; duration_minutes?: number | null; extra_blocks?: ExtraBlock[]; who?: string; created_by?: string | null; parent_id?: string | null; under?: string }
export type ExtraBlock = { date: string | null; start: string | null; minutes: number | null }
export type Meeting = { id: string; meeting_date: string; lead: string; attendees: string; notes: string; job_notes: Record<string, string>; closed_at: string | null; snapshot: Snapshot | null }
export type Ev = { id: string; meeting_id: string; section: 'kick' | 'meet'; job: string; pm: string; event_date: string | null; details: string; notes: string }
export type Photo = { id: string; job_id: string; path: string; caption: string; created_at: string }
export type Member = { email: string; name: string; role: 'admin' | 'member'; color?: string; nickname?: string; checklist_alerts?: boolean }
export type Notice = { id: string; recipient: string; task_id: string | null; kind: 'assigned' | 'rescheduled' | 'checked' | 'completed'; list_id?: string | null; item_id?: string | null; title: string; body: string; created_at: string; read_at: string | null }
export type JobForm = { id: string; job_id: string; kind: FormKind; form_date: string; filled_by: string; filled_by_name: string; checks: Record<string, boolean>; answers: Record<string, string>; signatures: Record<string, { image: string; name: string; at: string }>; created_at: string; saved_at: string | null; updated_at: string }
export type Checklist = { id: string; job_id: string | null; kind: string; title: string; shared: boolean; created_by: string; created_at: string }
export type ChecklistItem = { id: string; list_id: string; title: string; note: string; assigned_to: string | null; subcontractor: string; due_date: string | null; done_at: string | null; created_at: string }
export type ChecklistPhoto = { id: string; item_id: string; path: string; after: boolean; created_at: string }
export type Vendor = { jobtread_id: string; name: string }
export type Data = { checklists: Checklist[]; checklist_items: ChecklistItem[]; checklist_photos: ChecklistPhoto[]; subcontractors: { name: string }[]; vendors: Vendor[]; notifications: Notice[]; members: Member[]; jobs: Job[]; tasks: Task[]; meetings: Meeting[]; events: Ev[]; photos: Photo[] }
export type Snapshot = { imported?: boolean; jobs: (Job & { done: Task[]; next: Task[]; todos?: Task[]; meetingNotes: string })[]; events: Ev[]; checklist: (Task & { jobName: string })[] }

const order = { jobs: 'created_at', tasks: 'created_at', meetings: 'meeting_date', events: 'created_at', photos: 'created_at', members: 'email', notifications: 'created_at', vendors: 'name', checklists: 'created_at', checklist_items: 'created_at', checklist_photos: 'created_at', subcontractors: 'name' } as const
type Table = keyof typeof order

/** Shows a failed request to the user instead of losing it silently. */
export async function run(q: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await q
  if (error) window.dispatchEvent(new CustomEvent('db-error', { detail: error.message }))
  else window.dispatchEvent(new Event('db-change'))
  return !error
}

export function useData() {
  const [data, setData] = useState<Data | null>(null)
  const load = useCallback(async () => {
    const names = Object.keys(order) as Table[]
    const res = await Promise.all(names.map(t => t === 'notifications'
      // Newest first and capped, so a long history never crowds out new ones.
      ? db.from(t).select('*').order(order[t], { ascending: false }).limit(200)
      : db.from(t).select('*').order(order[t])))
    // PGRST205: a new table the database doesn't have yet, while a deploy is still running.
    const bad = res.find(r => r.error && r.error.code !== 'PGRST205')
    if (bad) return window.dispatchEvent(new CustomEvent('db-error', { detail: bad.error!.message }))
    setData(Object.fromEntries(names.map((t, i) => [t, res[i].data ?? []])) as unknown as Data)
  }, [])
  useEffect(() => {
    load()
    let timer = 0
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(load, 150) }
    const ch = db.channel('all').on('postgres_changes', { event: '*', schema: 'public' }, soon).subscribe()
    window.addEventListener('db-change', soon)
    window.addEventListener('focus', soon)
    return () => { db.removeChannel(ch); window.removeEventListener('db-change', soon); window.removeEventListener('focus', soon) }
  }, [load])
  return data
}
