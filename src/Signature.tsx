import { useEffect, useRef, useState } from 'react'

type Point = [number, number]

/** Full-screen signature box. Strokes are kept as points so turning the phone sideways doesn't erase them. */
export function SignaturePad({ label, onSave, onClose }: { label: string; onSave: (png: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Point[][]>([]), active = useRef<number | null>(null)
  const [signed, setSigned] = useState(false)

  const draw = (c: CanvasRenderingContext2D) => {
    c.lineWidth = 3; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = '#111'
    for (const s of strokes.current) {
      c.beginPath()
      if (s.length === 1) { c.arc(...s[0], 1.5, 0, Math.PI * 2); c.fill(); continue }
      s.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.stroke()
    }
  }
  const repaint = () => {
    const el = canvas.current!, k = devicePixelRatio || 1, c = el.getContext('2d')!
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, el.clientWidth, el.clientHeight); draw(c)
  }
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    const el = canvas.current!
    const size = new ResizeObserver(() => {
      const k = devicePixelRatio || 1
      el.width = Math.round(el.clientWidth * k); el.height = Math.round(el.clientHeight * k); repaint()
    })
    size.observe(el)
    return () => size.disconnect()
  }, [])

  const at = (e: React.PointerEvent): Point => {
    const r = canvas.current!.getBoundingClientRect()
    // Turned a quarter turn, the box's left edge is at the top of the screen.
    return matchMedia('(orientation: portrait) and (max-width: 700px)').matches
      ? [e.clientY - r.top, r.right - e.clientX] : [e.clientX - r.left, e.clientY - r.top]
  }
  /** Cropped to the ink and at most 600px wide, so it stays small and fills the signature line. */
  const save = () => {
    const all = strokes.current.flat(), xs = all.map(p => p[0]), ys = all.map(p => p[1])
    const x = Math.min(...xs) - 6, y = Math.min(...ys) - 6, w = Math.max(...xs) - x + 6, h = Math.max(...ys) - y + 6
    const k = Math.min(2, 600 / w, 300 / h), out = document.createElement('canvas')
    out.width = Math.ceil(w * k); out.height = Math.ceil(h * k)
    const c = out.getContext('2d')!; c.scale(k, k); c.translate(-x, -y); draw(c)
    onSave(out.toDataURL('image/png'))
  }

  return <dialog ref={dialog} className="signpad" aria-label={`Signature: ${label}`} onClose={onClose}>
    <div className="heading"><h3>{label}</h3><button type="button" onClick={onClose}>Cancel</button></div>
    <canvas ref={canvas}
      onPointerDown={e => {
        if (active.current !== null) return // a resting palm doesn't draw
        active.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId)
        strokes.current.push([at(e)]); setSigned(true); repaint()
      }}
      onPointerMove={e => { if (e.pointerId === active.current) { strokes.current.at(-1)!.push(at(e)); repaint() } }}
      onPointerUp={e => { if (e.pointerId === active.current) active.current = null }}
      onPointerCancel={e => { if (e.pointerId === active.current) active.current = null }} />
    <div className="heading">
      <button type="button" onClick={() => { strokes.current = []; setSigned(false); repaint() }}>Clear</button>
      <button type="button" className="primary" disabled={!signed} onClick={save}>Save signature</button>
    </div>
  </dialog>
}
