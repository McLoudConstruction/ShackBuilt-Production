import { jsPDF } from 'jspdf'
import type { Meeting, Snapshot, Task } from './db'
import { addDays, dates, fmt, fullDays, week, WORK_HOURS } from './logic'

async function logo() {
  const img = new Image(); img.src = '/logo.png'; await img.decode()
  return img
}

export async function makePdf(m: Meeting, s: Snapshot) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' }), L = 40, R = 572
  let y = 40
  const room = (h: number) => { if (y + h > 752) { doc.addPage(); y = 48 } }
  const text = (t: string, size = 10, style = 'normal', x = L) => {
    doc.setFont('helvetica', style); doc.setFontSize(size)
    for (const line of doc.splitTextToSize(t, R - x) as string[]) { room(size + 4); doc.setFont('helvetica', style); doc.setFontSize(size); y += size + 3; doc.text(line, x, y) }
  }
  const lines = (n: number) => { doc.setDrawColor(150); doc.setLineWidth(.6); for (let i = 0; i < n; i++) { room(22); y += 22; doc.line(L + 10, y, R, y) } }
  const box = (t: Task) => {
    room(t.note ? 44 : 18); y += 4
    const who = [t.assignee && `Trade/PM: ${t.assignee}`, t.who && `Assigned: ${t.who}`, t.internal && `Internal: ${t.internal}`, t.scheduled_date && `Scheduled: ${dates(t)}${fullDays(t) ? `, ${WORK_HOURS}` : ''}`].filter(Boolean).join('; ')
    text(t.title + (who ? `   (${who})` : ''), 10, 'normal', L + 24)
    doc.setDrawColor(40); doc.setLineWidth(.8); doc.rect(L + 8, y - 9, 9, 9)
    if (t.done_at) { doc.line(L + 10, y - 5, L + 12, y - 2); doc.line(L + 12, y - 2, L + 15, y - 7) }
    if (t.note) text(t.note, 9, 'italic', L + 24)
  }
  const head = (t: string) => { room(120); y += 16; text(t, 12, 'bold'); y += 5; doc.setDrawColor(48, 82, 78); doc.setLineWidth(1.5); doc.line(L, y, R, y) }
  try { const img = await logo(); doc.addImage(img, 'PNG', L, y, 200, 200 * img.naturalHeight / img.naturalWidth); y += 200 * img.naturalHeight / img.naturalWidth } catch { text('Shack Built', 11, 'bold') }
  y += 8; text('Production Meeting', 18, 'bold'); y += 4
  text(`Date: ${m.meeting_date}`)
  text(`Attendees: ${m.attendees || '______________________________'}`)
  head(`JOBS   ${week(m.meeting_date)}`)
  if (!s.jobs.length) { text('No active jobs.', 10, 'italic'); lines(2) }
  for (const j of s.jobs) {
    room(150); y += 8
    text(j.name || 'Untitled job', 11, 'bold')
    text(`PM: ${j.pm || '__________'}     Target finish: ${j.target_date || '__________'}`)
    if (j.blockers) text(`Status and blockers: ${j.blockers}`)
    for (const [label, list] of [['Completed this week', j.done], ['To complete next week', j.next]] as const) {
      y += 4; text(label, 9, 'bold'); list.forEach(box); if (!list.length) lines(1)
    }
    if (j.todos?.length) { y += 4; text('Assignments', 9, 'bold'); j.todos.forEach(box) }
    y += 4; text('Meeting notes', 9, 'bold'); if (j.meetingNotes) text(j.meetingNotes, 10, 'normal', L + 10); lines(3)
  }
  for (const [section, title, label] of [['kick', 'KICKING OFF NEXT WEEK', 'Kickoff date'], ['meet', 'KICKOFF AND HANDOVER MEETINGS', 'Meeting date']] as const) {
    head(`${title}   ${week(addDays(m.meeting_date, 7))}`)
    const list = s.events.filter(e => e.section === section)
    if (!list.length) { text('None listed.', 10, 'italic'); lines(2) }
    for (const e of list) {
      room(70); y += 8; text(e.job || 'Job: ______________', 11, 'bold')
      text(`PM: ${e.pm || '__________'}     ${label}: ${e.event_date || '__________'}`)
      if (e.details) text(e.details); if (e.notes) text(e.notes); lines(2)
    }
  }
  if (s.checklist.length) {
    head('TASKS'); let group = ''
    for (const t of s.checklist) { if (t.jobName !== group) { group = t.jobName; y += 6; text(group, 10, 'bold') } box(t) }
  }
  head('ACTION ITEMS AND NOTES'); if (m.notes) text(m.notes); lines(6)
  doc.save(`Production Meeting ${m.meeting_date}.pdf`)
}

export function asText(m: Meeting, s: Snapshot) {
  const task = (t: Task) => `   ${t.done_at ? '[x]' : '[ ]'} ${t.title}${t.assignee ? ` (${t.assignee})` : ''}${t.who ? ` @${t.who}` : ''}${t.scheduled_date ? ` ${fmt(t.scheduled_date)}` : ''}${t.internal ? ` [internal: ${t.internal}]` : ''}${t.note ? `: ${t.note}` : ''}`
  return [`Production Meeting ${m.meeting_date}`, '', 'Jobs',
    ...s.jobs.flatMap(j => [`- ${[j.name, j.pm, j.target_date, j.blockers, j.meetingNotes].filter(Boolean).join(' | ')}`, ...j.done.map(task), ...j.next.map(task), ...(j.todos ?? []).map(task)]),
    '', 'Kickoffs and handovers', ...s.events.map(e => `- ${[e.job, e.pm, e.event_date, e.details, e.notes].filter(Boolean).join(' | ')}`),
    '', 'Tasks', ...s.checklist.map(t => `- ${t.jobName}: ${t.title}${t.done_at ? ' (done)' : ''}`),
    '', 'Notes', m.notes].join('\n')
}
