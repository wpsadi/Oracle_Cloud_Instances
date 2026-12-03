import { Play, Square } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useAction } from '@/hooks/use-action'
import { useCreds } from '@/hooks/use-creds'
import { post } from '@/lib/api'
import type { Image, Shape, Subnet } from '@/lib/types'

const Field = ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) => <div className={`grid gap-1.5 ${className ?? ''}`}><Label>{label}</Label>{children}</div>

function Picker<T>({ value, onChange, items, id, label, placeholder, onLoad, loading, disabled }: {
  value: string; onChange: (v: string) => void; items: T[]; id: (t: T) => string; label: (t: T) => string; placeholder: string; onLoad: () => void; loading: boolean; disabled: boolean
}) {
  return (
    <div className="flex gap-2">
      <Select value={value} items={items.map((i) => ({ value: id(i), label: label(i) }))} onValueChange={(v) => onChange(v ?? '')}><SelectTrigger className="min-w-0 flex-1"><SelectValue placeholder={placeholder} /></SelectTrigger><SelectContent>{items.map((i) => <SelectItem key={id(i)} value={id(i)}>{label(i)}</SelectItem>)}</SelectContent></Select>
      <Button variant="outline" disabled={disabled || loading} onClick={onLoad}>Load</Button>
    </div>
  )
}

export function ProvisionPanel({ running }: { running: boolean }) {
  const { creds, ready } = useCreds()
  const shapes = useAction<{ shapes: Shape[] }>('/api/list-shapes')
  const images = useAction<{ images: Image[] }>('/api/list-images')
  const subnets = useAction<{ subnets: Subnet[] }>('/api/list-subnets')
  const test = useAction<{ debug: Record<string, unknown> }>('/api/test-launch')
  const start = useAction<{ message: string }>('/api/auto-launch-loop')
  const [f, setF] = useState({ shape: 'VM.Standard.A1.Flex', image_id: '', subnet_id: '', display_name: 'AlwaysFree-Bot', ssh_key: '', ocpus: 2, memory: 12, boot_volume_gb: 50, retry_delay: 60, randomize_delay: true, random_min: 25, random_max: 60, all_os: false, tg_token: '', tg_chat: '', tg_live: false })
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }))
  const num = (k: 'ocpus' | 'memory' | 'boot_volume_gb' | 'retry_delay' | 'random_min' | 'random_max') => <Input type="number" value={f[k]} onChange={(e) => set(k, Number(e.target.value))} />
  const body = () => ({ shape: f.shape, image_id: f.image_id, subnet_id: f.subnet_id || undefined, display_name: f.display_name, ssh_key: f.ssh_key, ocpus: f.ocpus, memory: f.memory, boot_volume_gb: f.boot_volume_gb, retry_delay: f.retry_delay, randomize_delay: f.randomize_delay, random_min: f.random_min, random_max: f.random_max, telegram_bot_token: f.tg_token || undefined, telegram_chat_id: f.tg_chat || undefined, telegram_live_log: f.tg_live })
  const flex = f.shape.includes('Flex')
  return (
    <Card>
      <CardHeader><CardTitle>Provisioning loop</CardTitle><CardDescription>Retries across availability domains until capacity frees up. Always Free A1 allows up to 4 OCPUs / 24 GB in total.</CardDescription></CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <Field label="Shape"><Picker value={f.shape} onChange={(v) => set('shape', v)} items={shapes.data?.shapes ?? [{ name: f.shape } as Shape]} id={(s) => s.name} label={(s) => s.name} placeholder="Shape" onLoad={() => shapes.run()} loading={shapes.pending} disabled={!ready} /></Field>
        <Field label="Display name"><Input value={f.display_name} onChange={(e) => set('display_name', e.target.value)} /></Field>
        <Field label="OS image" className="sm:col-span-2">
          <Picker value={f.image_id} onChange={(v) => set('image_id', v)} items={images.data?.images ?? []} id={(i) => i.id} label={(i) => i.name} placeholder="Load images for the selected shape" onLoad={() => images.run({ shape: f.shape, all_os_mode: f.all_os })} loading={images.pending} disabled={!ready} />
          <label className="flex items-center gap-2 text-sm text-muted-foreground"><Switch checked={f.all_os} onCheckedChange={(v) => set('all_os', v)} /> Show all operating systems (default: Ubuntu 18+)</label>
        </Field>
        <Field label="Subnet (blank = first available)" className="sm:col-span-2"><Picker value={f.subnet_id} onChange={(v) => set('subnet_id', v)} items={subnets.data?.subnets ?? []} id={(s) => s.id} label={(s) => `${s.vcn_name} / ${s.name} (${s.cidr})`} placeholder="Auto" onLoad={() => subnets.run()} loading={subnets.pending} disabled={!ready} /></Field>
        {flex && <><Field label="OCPUs">{num('ocpus')}</Field><Field label="Memory (GB)">{num('memory')}</Field></>}
        <Field label="Boot volume (GB, min 50)">{num('boot_volume_gb')}</Field>
        <Field label="Retry delay (s, min 10)">{num('retry_delay')}</Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={f.randomize_delay} onCheckedChange={(v) => set('randomize_delay', v)} /> Randomize delay</label>
        {f.randomize_delay && <><Field label="Random min (s)">{num('random_min')}</Field><Field label="Random max (s)">{num('random_max')}</Field></>}
        <Field label="SSH public key" className="sm:col-span-2"><Textarea rows={3} className="font-mono text-xs" value={f.ssh_key} onChange={(e) => set('ssh_key', e.target.value)} placeholder="ssh-ed25519 AAAA…" /></Field>
        <Field label="Telegram bot token"><Input type="password" value={f.tg_token} onChange={(e) => set('tg_token', e.target.value)} autoComplete="off" /></Field>
        <Field label="Telegram chat ID"><Input value={f.tg_chat} onChange={(e) => set('tg_chat', e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><Switch checked={f.tg_live} onCheckedChange={(v) => set('tg_live', v)} /> Stream live log to Telegram</label>
        <div className="flex justify-end">
          <Button variant="outline" size="sm" disabled={!f.tg_token || !f.tg_chat} onClick={async () => { try { const r = await post<{ message: string }>('/api/test-telegram', { bot_token: f.tg_token, chat_id: f.tg_chat, timezone: creds.timezone }); toast.success(r.message) } catch (e) { toast.error((e as Error).message) } }}>Test Telegram</Button>
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button variant="outline" disabled={!ready || test.pending || !f.image_id} onClick={async () => { const r = await test.run(body()); if (r) toast.message('Dry run complete', { description: `Free tier OK: ${String(r.debug.free_tier_ok)} · image valid: ${String(r.debug.image_valid)} · subnet valid: ${String(r.debug.subnet_valid)}` }) }}>Dry run</Button>
          {running
            ? <Button variant="destructive" onClick={async () => { try { await post('/api/stop-loop'); toast.success('Stop signal sent') } catch (e) { toast.error((e as Error).message) } }}><Square /> Stop</Button>
            : <Button disabled={!ready || start.pending || !f.image_id || !f.ssh_key} onClick={async () => { const r = await start.run(body()); if (r) toast.success(r.message) }}><Play /> Start loop</Button>}
        </div>
      </CardContent>
    </Card>
  )
}
