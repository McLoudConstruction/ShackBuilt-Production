import { useEffect, useState } from 'react'
import { disablePush, enablePush, needsInstall, pushOn, pushSupported, testPush } from './push'

export function PushSettings() {
  const [on, setOn] = useState<boolean | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { pushOn().then(setOn, () => setOn(false)) }, [])
  const act = async (job: () => Promise<void>, done: string) => {
    setBusy(true); setMsg('')
    try { await job(); setMsg(done) } catch (e) { setMsg((e as Error).message) }
    setOn(await pushOn().catch(() => false)); setBusy(false)
  }
  return <section><h2>Notifications on this device</h2>
    {needsInstall() ? <p>On iPhone or iPad, tap Share in Safari, choose <strong>Add to Home Screen</strong>, then open the app from that icon and come back here.</p>
      : !pushSupported() ? <p className="muted">This browser doesn't support push notifications.</p>
      : on === null ? <p className="muted">Checking…</p>
      : <div className="actions">
        {on ? <>
          <button className="primary" disabled={busy} onClick={() => act(testPush, 'Test sent.')}>Send a test</button>
          <button disabled={busy} onClick={() => act(disablePush, 'Turned off.')}>Turn off</button>
        </> : <button className="primary" disabled={busy} onClick={() => act(enablePush, 'Turned on.')}>Turn on notifications</button>}
      </div>}
    <p role="status" className="muted">{msg}</p>
  </section>
}
