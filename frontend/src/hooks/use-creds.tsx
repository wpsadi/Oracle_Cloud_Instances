import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react'
import type { Creds } from '@/lib/api'

const KEY = 'oci-creds'
const blank: Creds = { user: '', fingerprint: '', tenancy: '', region: '', private_key: '', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }
type Ctx = { creds: Creds; set: (patch: Partial<Creds>) => void; ready: boolean }
const CredsContext = createContext<Ctx | null>(null)

// sessionStorage, not localStorage: the private key must not outlive the tab.
const load = (): Creds => { try { return { ...blank, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') } } catch { return blank } }

export function CredsProvider({ children }: { children: ReactNode }) {
  const [creds, setCreds] = useState(load)
  const set = useCallback((patch: Partial<Creds>) => setCreds((c) => {
    const next = { ...c, ...patch }
    try { sessionStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
    return next
  }), [])
  const value = useMemo(() => ({ creds, set, ready: !!(creds.user && creds.fingerprint && creds.tenancy && creds.region && creds.private_key) }), [creds, set])
  return <CredsContext value={value}>{children}</CredsContext>
}
export const useCreds = () => { const c = use(CredsContext); if (!c) throw new Error('CredsProvider missing'); return c }
