import { RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { useAction } from '@/hooks/use-action'
import { useCreds } from '@/hooks/use-creds'
import type { Usage } from '@/lib/types'

const Meter = ({ label, value, detail }: { label: string; value: number; detail: string }) => (
  <div className="grid gap-1.5">
    <div className="flex justify-between text-sm"><span>{label}</span><span className="text-muted-foreground tabular-nums">{detail}</span></div>
    <Progress value={value} className={value >= 100 ? '[&>div]:bg-destructive' : undefined} />
  </div>
)

export function UsagePanel({ onLoaded }: { onLoaded?: (u: Usage) => void }) {
  const { ready } = useCreds()
  const { data, pending, run } = useAction<{ usage: Usage }>('/api/free-tier-status')
  useEffect(() => { if (data) onLoaded?.(data.usage) }, [data, onLoaded])
  const u = data?.usage
  return (
    <Card>
      <CardHeader>
        <CardTitle>Always Free quota</CardTitle>
        <CardAction><Button size="sm" variant="outline" disabled={!ready || pending} onClick={() => run()}><RefreshCw className={pending ? 'animate-spin' : ''} /> Check</Button></CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        {pending && !u ? <Skeleton className="h-24" /> : u ? (<>
          <Meter label="Boot storage" value={u.storage.percent} detail={`${u.storage.used_gb} / ${u.storage.limit_gb} GB`} />
          <Meter label="AMD Micro instances" value={u.micro.percent} detail={`${u.micro.used} / ${u.micro.limit}`} />
          <Meter label="ARM OCPUs" value={u.arm.ocpu_percent} detail={`${u.arm.used_ocpus} / ${u.arm.limit_ocpus}`} />
          <Meter label="ARM memory" value={u.arm.memory_percent} detail={`${u.arm.used_memory_gb} / ${u.arm.limit_memory_gb} GB`} />
        </>) : <p className="text-sm text-muted-foreground">Enter credentials and press Check.</p>}
      </CardContent>
    </Card>
  )
}
