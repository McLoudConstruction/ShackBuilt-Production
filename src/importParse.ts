import type { Imported, ImportedEvent, ImportedJob, Item } from './importLogic'

/** One piece of text on a page: position in points from the bottom left, and font size. */
export type Piece = { page: number; x: number; y: number; size: number; str: string }
type Line = { page: number; x: number; y: number; size: number; text: string }

function toLines(pieces: Piece[]) {
  const lines: Line[] = []
  for (const p of pieces.filter(p => p.str.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)) {
    const last = lines[lines.length - 1]
    if (last && last.page === p.page && Math.abs(last.y - p.y) < 2) last.text += ' ' + p.str.trim()
    else lines.push({ page: p.page, x: p.x, y: p.y, size: Math.round(p.size), text: p.str.trim() })
  }
  return lines.map(l => ({ ...l, text: l.text.replace(/\s+/g, ' ') }))
}

const filled = (v = '') => /^_*$/.test(v.trim()) ? '' : v.trim()
const join = (a: string, b: string, gap = ' ') => a ? a + gap + b : b
const open = (s: string) => s.split('(').length > s.split(')').length

/** Splits "Title (Assigned: X; Internal: Y)". Newer sheets label the subcontractor "Subcontractor"; earlier ones "Trade/PM". */
function item(raw: string, done: boolean, note: string): Item {
  const m = raw.match(/^(.*?)\s*\(((?:Subcontractor|Trade\/PM|Assigned|Internal|Scheduled): .*)\)$/)
  const tags: Record<string, string> = {}
  for (const part of m?.[2].split('; ') ?? []) { const i = part.indexOf(': '); if (i > 0) tags[part.slice(0, i)] = part.slice(i + 2) }
  const sub = tags.Subcontractor ?? tags['Trade/PM'], newer = sub !== undefined
  return { title: m ? m[1] : raw, subcontractor: (newer ? sub : tags.Assigned) ?? '', who: (newer && tags.Assigned) || tags.Internal || '', note, done }
}

/** Reads the app's own production meeting sheet. Returns null for any other document. */
export function parseSheet(pieces: Piece[]): Imported & { lead: string } | null {
  const lines = toLines(pieces)
  if (!lines.some(l => l.size === 18 && l.text === 'Production Meeting')) return null
  const out: Imported & { lead: string } = { meeting_date: '', lead: '', attendees: [], notes: '', jobs: [], events: [] }
  let section = '', part = '', job: ImportedJob | null = null, event: ImportedEvent | null = null
  let task: { raw: string; note: string; done: boolean; list: Item[]; last: Line } | null = null
  const flush = () => { if (task) task.list.push(item(task.raw, task.done, task.note)); task = null }

  for (const l of lines) {
    const t = l.text
    if (l.size === 18) continue
    if (l.size === 12) {
      flush(); job = null; event = null; part = ''
      section = t.startsWith('JOBS') ? 'jobs' : t.startsWith('KICKING OFF') ? 'kick' : t.startsWith('KICKOFF AND') ? 'meet' : t.startsWith('ACTION ITEMS') ? 'notes' : 'skip'
      continue
    }
    if (!section) {
      const date = t.match(/Date: (\d{4}-\d{2}-\d{2})/)
      if (date) { out.meeting_date = date[1]; out.lead = filled(t.split('Led by:')[1]) }
      else if (t.startsWith('Attendees:')) { part = 'attendees'; out.attendees = filled(t.slice(10)).split(',').map(s => s.trim()).filter(Boolean) }
      else if (part === 'attendees') out.attendees = join(out.attendees.join(', '), t).split(',').map(s => s.trim()).filter(Boolean)
      continue
    }
    if (section === 'notes') { if (l.size === 10) out.notes = join(out.notes, t, '\n'); continue }
    if (/^(No active jobs|No jobs listed|None listed)\.$/.test(t)) continue
    if (l.size === 11) {
      flush(); part = ''
      const name = /^Job: _+$/.test(t) ? '' : t
      if (section === 'jobs') out.jobs.push(job = { name, pm: '', target_date: '', blockers: '', notes: '', completed: [], upcoming: [] })
      else if (section === 'kick' || section === 'meet') out.events.push(event = { section, job: name, pm: '', date: '', details: '', notes: '' })
      continue
    }
    if (event) {
      const head = t.match(/^PM: (.*?) (?:Kickoff|Meeting) date: (.*)$/)
      if (head) { event.pm = filled(head[1]); event.date = filled(head[2]) }
      else if (l.size === 9 && t === 'Meeting notes') part = 'notes'
      else if (part === 'notes') event.notes = join(event.notes, t)
      else event.details = join(event.details, t.replace(/^Type, attendees, open items: /, ''))
      continue
    }
    if (!job) continue
    // Section labels are small text at the left margin; item notes are the same size but indented.
    if (l.size === 9 && l.x < 45) {
      flush()
      part = t === 'Completed this week' ? 'done' : t === 'To complete next week' || t === 'Assignments' || t === 'Tasks' ? 'next' : t === 'Meeting notes' ? 'notes' : ''
      continue
    }
    if (part === 'notes') { job.notes = join(job.notes, t); continue }
    if (part === 'done' || part === 'next') {
      if (l.size === 9) { if (task) { task.note = join(task.note, t); task.last = l } continue }
      // A wrapped title sits one line-height below; a new item has extra space above it.
      const wrapped = task && !task.note && (l.page === task.last.page ? task.last.y - l.y < 15 : open(task.raw) || t.startsWith('('))
      if (task && wrapped) { task.raw = join(task.raw, t); task.last = l }
      else { flush(); task = { raw: t, note: '', done: part === 'done', list: part === 'done' ? job.completed : job.upcoming, last: l } }
      continue
    }
    const head = t.match(/^PM: (.*?) Target finish: (.*)$/)
    if (head) { job.pm = filled(head[1]); job.target_date = filled(head[2]); part = 'head' }
    else if (t.startsWith('Status and blockers: ')) { job.blockers = t.slice(21); part = 'blockers' }
    else if (part === 'blockers') job.blockers = join(job.blockers, t)
  }
  flush()
  return out
}

export async function readPieces(data: ArrayBuffer): Promise<Piece[]> {
  // The legacy build runs on older phones. Loaded only when someone imports.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.mjs?url')).default
  const task = pdfjs.getDocument({ data })
  try {
    const doc = await task.promise, pieces: Piece[] = []
    for (let page = 1; page <= Math.min(doc.numPages, 40); page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      for (const i of content.items) if ('str' in i) pieces.push({ page, x: i.transform[4], y: i.transform[5], size: i.transform[0], str: i.str })
    }
    return pieces
  } finally { await task.destroy() }
}
