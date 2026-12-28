import { useEffect, useRef, useState } from 'react'
import type { Member } from './db'
import { displayName, shown } from './logic'

const split = (v: string) => v.split(',').map(s => s.trim()).filter(Boolean)

/** Check off who is present. Saved as a list of names, so history, PDF and text copy read it as before. */
export function Attendees({ members, value, onSave }: { members: Member[]; value: string; onSave: (v: string) => Promise<boolean> }) {
  // Names saved before someone had a nickname still tick the right box.
  const read = () => [...new Set(split(value).map(n => shown(members, n)))]
  const [present, setPresent] = useState(read)
  const saving = useRef(0)
  useEffect(() => { if (!saving.current) setPresent(read()) }, [value, members])
  const names = [...new Set([...members.map(displayName), ...present])]
  async function toggle(name: string, on: boolean) {
    const next = on ? [...present, name] : present.filter(n => n !== name)
    setPresent(next)
    saving.current++
    await onSave(next.join(', '))
    saving.current--
  }
  return <fieldset className="attendees wide"><legend>Present</legend>
    {names.map(n => <label key={n}><input type="checkbox" checked={present.includes(n)} onChange={e => toggle(n, e.target.checked)} />{n}</label>)}
  </fieldset>
}
