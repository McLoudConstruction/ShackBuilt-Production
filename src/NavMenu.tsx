import { useEffect, useRef, useState } from 'react'

type Item = { label: string; active: boolean; badge?: number; go: () => void }

/** The main menu behind the hamburger button. The last item sits apart at the bottom. */
export function NavMenu({ items, unread, name }: { items: Item[]; unread: number; name: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const badge = (n?: number) => !!n && <span className="badge" aria-label={`${n} unread`}>{n}</span>
  return <div className="navmenu" ref={box}>
    <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
      {badge(unread)}
    </button>
    {open && <nav className="menu">
      {items.map(i => <button key={i.label} aria-current={i.active ? 'page' : undefined} onClick={() => { setOpen(false); i.go() }}>{i.label}{badge(i.badge)}</button>)}
      <p className="muted signedin">{name}</p>
    </nav>}
  </div>
}
