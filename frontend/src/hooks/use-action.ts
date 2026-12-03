import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import { post } from '@/lib/api'
import { useCreds } from './use-creds'

/** POSTs to an endpoint with the stored credentials merged in; tracks pending/data and toasts failures. */
export function useAction<T>(path: string) {
  const { creds, ready } = useCreds()
  const [data, setData] = useState<T | null>(null)
  const [pending, setPending] = useState(false)
  const run = useCallback(async (extra: Record<string, unknown> = {}) => {
    if (!ready) { toast.error('Fill in your OCI credentials first'); return null }
    setPending(true)
    try {
      const res = await post<T>(path, { ...creds, ...extra })
      setData(res)
      return res
    } catch (e) {
      toast.error((e as Error).message)
      return null
    } finally { setPending(false) }
  }, [path, creds, ready])
  return { data, pending, run, setData }
}
