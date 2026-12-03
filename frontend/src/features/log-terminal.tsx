import { useEffect, useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { get } from '@/lib/api'

const tone = (l: string) => /SUCCESS|Public IP/.test(l) ? 'text-emerald-400' : /[Ee]rror|failure|failed/.test(l) ? 'text-red-400' : /busy|Retrying|hiccup/.test(l) ? 'text-amber-400' : 'text-zinc-300'

/** Polls /api/logs (offset-based) and /api/status; faster while a loop is running. */
export function LogTerminal({ onStatus }: { onStatus?: (running: boolean) => void }) {
  const [lines, setLines] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const offset = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      let next = 5000
      try {
        const [l, s] = await Promise.all([get<{ logs: string[]; next_offset: number }>(`/api/logs?offset=${offset.current}`), get<{ running: boolean }>('/api/status')])
        offset.current = l.next_offset
        if (l.logs.length) setLines((p) => [...p, ...l.logs].slice(-500))
        setRunning(s.running); onStatus?.(s.running)
        next = s.running ? 1500 : 5000
      } catch { next = 10000 }
      if (!stop) timer = setTimeout(tick, next)
    }
    tick()
    return () => { stop = true; clearTimeout(timer) }
  }, [onStatus])
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [lines])
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between"><CardTitle>Live log</CardTitle><Badge variant={running ? 'default' : 'secondary'}>{running ? 'running' : 'idle'}</Badge></CardHeader>
      <CardContent>
        <div ref={box} className="h-72 overflow-auto rounded-md bg-zinc-950 p-3 font-mono text-xs leading-relaxed" role="log" aria-live="polite">
          {lines.length === 0 ? <span className="text-zinc-500">No output yet.</span> : lines.map((l, i) => <div key={i} className={tone(l)}>{l}</div>)}
        </div>
      </CardContent>
    </Card>
  )
}
