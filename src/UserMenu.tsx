import { useEffect, useRef, useState } from 'react'
import { db } from './db'

export function UserMenu({ name, settings }: { name: string; settings: () => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  return <div className="user" ref={box}>
    <button aria-expanded={open} onClick={() => setOpen(!open)}><span>{name}</span> ▾</button>
    {open && <div className="menu">
      <button onClick={() => { setOpen(false); settings() }}>Settings</button>
      <button onClick={() => db.auth.signOut()}>Sign out</button>
    </div>}
  </div>
}
