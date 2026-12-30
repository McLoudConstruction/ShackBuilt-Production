import { useEffect, useRef, useState } from 'react'
import type { Notice } from './db'
import { noticeLabel } from './logic'

/** Recent notifications behind the bell, newest first. */
export function Bell({ notices, open: openNotice, markRead }: { notices: Notice[]; open: (n: Notice) => void; markRead: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const unread = notices.filter(n => !n.read_at)
  return <div className="navmenu bell" ref={box}>
    <button className="burger" aria-label={`Notifications, ${unread.length} unread`} aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10 21h4" /></svg>
      {!!unread.length && <span className="badge">{unread.length}</span>}
    </button>
    {open && <div className="menu notices">
      {!notices.length && <p className="muted">No notifications yet.</p>}
      {!!unread.length && <button className="link" onClick={() => markRead(unread.map(n => n.id))}>Mark all read</button>}
      {notices.slice(0, 50).map(n => <button key={n.id} className={n.read_at ? 'item' : 'item unread'} onClick={() => { setOpen(false); openNotice(n) }}>
        <span><strong>{noticeLabel(n.kind)}:</strong> {n.title}<br /><small>{n.body}</small></span>
      </button>)}
    </div>}
  </div>
}
