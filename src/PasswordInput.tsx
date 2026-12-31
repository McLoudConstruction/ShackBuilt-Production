import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react'

/** A password box with an eye to show or hide what's typed. */
export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false)
  return <div className="password">
    <input {...props} type={show ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
    <button type="button" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
        {show && <path d="M4 4l16 16" />}
      </svg>
    </button>
  </div>
}

/** Says, while typing, whether the two password boxes of its form match. */
export function PasswordMatch({ first = 'password', second = 'again' }: { first?: string; second?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [match, setMatch] = useState<boolean | null>(null) // null until something is in the second box
  useEffect(() => {
    const form = ref.current!.closest('form')!
    const check = () => {
      const f = new FormData(form), b = String(f.get(second) ?? '')
      setMatch(b ? f.get(first) === b : null)
    }
    const reset = () => setMatch(null)
    form.addEventListener('input', check); form.addEventListener('reset', reset)
    return () => { form.removeEventListener('input', check); form.removeEventListener('reset', reset) }
  }, [first, second])
  return <p ref={ref} role="status" className={`match wide${match === false ? ' late' : ''}`}>{match === null ? '' : match ? '✓ Passwords match' : "Passwords don't match yet"}</p>
}
