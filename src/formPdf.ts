import { jsPDF } from 'jspdf'
import type { JobForm } from './db'
import { formDef } from './forms'

/** The filled form on letter paper, with the signatures in place. */
export async function formPdf(jobName: string, f: JobForm) {
  const def = formDef(f.kind)
  const doc = new jsPDF({ unit: 'pt', format: 'letter' }), L = 48, R = 564
  let y = 40
  const room = (h: number) => { if (y + h > 752) { doc.addPage(); y = 48 } }
  const text = (t: string, size = 10, style = 'normal', x = L) => {
    doc.setFont('helvetica', style); doc.setFontSize(size)
    for (const line of doc.splitTextToSize(t, R - x) as string[]) { room(size + 4); y += size + 3; doc.text(line, x, y) }
  }
  try {
    const img = new Image(); img.src = '/logo.png'; await img.decode()
    const h = 160 * img.naturalHeight / img.naturalWidth
    doc.addImage(img, 'PNG', L, y, 160, h); y += h
  } catch { text('Shack Built', 11, 'bold') }
  y += 10; text(def.title, 15, 'bold'); y += 8
  text(`Project Name: ${jobName}`, 11)
  const usDate = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US')
  const written = (id: string, label: string, type?: 'date') => {
    const v = f.answers[id]
    return `${label}: ${v ? (type === 'date' ? usDate(v) : v) : '______________'}`
  }
  text(`${def.nameLabel}: ${f.filled_by_name}`, 11)
  text(`${def.dateLabel}: ${usDate(f.form_date)}`, 11)
  if (def.fields) y += 6
  for (const field of def.fields ?? []) text(written(...field), 11)
  if (def.purpose) { y += 8; text(`Purpose: ${def.purpose}`, 10, 'italic') }
  y += 8
  for (const section of def.sections) {
    if (section.title) { room(60); y += 8; text(section.title, 11, 'bold'); y += 3 }
    for (const [id, label, extra] of section.items) {
      // Keeps a box on the same page as its sub-lines.
      room(18 + 14 * ((extra?.bullets?.length ?? 0) + (extra?.fields?.length ?? 0) + (extra?.note ? 2 : 0)))
      y += 3; const top = y; text(label, 10, 'normal', L + 20)
      doc.setLineWidth(.8); doc.rect(L, top + 5, 9, 9)
      if (f.checks[id]) { doc.line(L + 2, top + 9, L + 4, top + 12); doc.line(L + 4, top + 12, L + 7, top + 7) }
      if (extra?.note) text(extra.note, 9, 'italic', L + 20)
      for (const b of extra?.bullets ?? []) text(`•  ${b}`, 10, 'normal', L + 32)
      for (const field of extra?.fields ?? []) text(written(...field), 10, 'normal', L + 32)
      const note = f.answers[`note_${id}`]
      if (note) text(`Note: ${note}`, 10, 'italic', L + 32)
    }
  }
  if (def.notesLabel) { room(60); y += 14; text(def.notesLabel, 11, 'bold'); text(f.answers.notes || ' ') }
  if (def.note) { y += 10; text(def.note, 10, 'italic') }
  for (const [slot, role] of def.signers) {
    const s = f.signatures[slot]
    room(70); y += 48
    if (s) {
      const p = doc.getImageProperties(s.image), k = Math.min(220 / p.width, 40 / p.height)
      doc.addImage(s.image, 'PNG', L + 170, y - p.height * k, p.width * k, p.height * k)
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(new Date(s.at).toLocaleDateString('en-US'), R, y - 3, { align: 'right' })
    }
    doc.setLineWidth(.6); doc.line(L + 165, y + 1, R, y + 1)
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(`${role}:`, L, y)
  }
  doc.save(`${def.title} - ${jobName} - ${f.form_date}.pdf`.replace(/[\/\\:*?"<>|]/g, '-'))
}
