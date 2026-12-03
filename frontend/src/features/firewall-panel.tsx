import { useState } from 'react'
import { toast } from 'sonner'
import { ResourceTable } from '@/components/resource-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAction } from '@/hooks/use-action'
import { useCreds } from '@/hooks/use-creds'
import type { Rule, Subnet } from '@/lib/types'

export function FirewallPanel() {
  const { ready } = useCreds()
  const subnets = useAction<{ subnets: Subnet[] }>('/api/list-subnets')
  const scan = useAction<{ rules: Rule[] }>('/api/scan-security-rules')
  const open = useAction<{ rules_added: number; already_open?: boolean }>('/api/open-firewall')
  const [subnetId, setSubnetId] = useState('')
  const [ports, setPorts] = useState('22,80,443')
  const [cidr, setCidr] = useState('0.0.0.0/0')
  const [direction, setDirection] = useState('ingress')
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader><CardTitle>Open ports</CardTitle><CardDescription>Adds rules to the subnet's NSG, or its security list if it has none. Use <code>all</code> for every protocol.</CardDescription></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Subnet</Label>
            <div className="flex gap-2">
              <Select value={subnetId} items={(subnets.data?.subnets ?? []).map((s) => ({ value: s.id, label: `${s.vcn_name} / ${s.name} (${s.cidr})` }))} onValueChange={(v) => setSubnetId(v ?? '')}>
                <SelectTrigger className="flex-1"><SelectValue placeholder="Load subnets, then choose one" /></SelectTrigger>
                <SelectContent>{(subnets.data?.subnets ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.vcn_name} / {s.name} ({s.cidr})</SelectItem>)}</SelectContent>
              </Select>
              <Button variant="outline" disabled={!ready || subnets.pending} onClick={() => subnets.run()}>Load</Button>
            </div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="ports">Ports</Label><Input id="ports" value={ports} onChange={(e) => setPorts(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="cidr">Source / destination CIDR</Label><Input id="cidr" value={cidr} onChange={(e) => setCidr(e.target.value)} /></div>
          <div className="grid gap-1.5">
            <Label>Direction</Label>
            <Select value={direction} onValueChange={(v) => setDirection(v ?? 'ingress')}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['ingress', 'egress', 'both'].map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent></Select>
          </div>
          <div className="flex items-end gap-2">
            <Button disabled={!ready || !subnetId || open.pending} onClick={async () => { const r = await open.run({ subnet_id: subnetId, ports, cidr, direction }); if (r) { toast.success(r.already_open ? 'Rules already exist' : `${r.rules_added} rule(s) added`); scan.run({ subnet_id: subnetId }) } }}>Open</Button>
            <Button variant="outline" disabled={!ready || !subnetId || scan.pending} onClick={() => scan.run({ subnet_id: subnetId })}>Scan rules</Button>
          </div>
        </CardContent>
      </Card>
      <ResourceTable title="Security rules" rows={scan.data?.rules ?? []} pending={scan.pending} disabled={!ready || !subnetId} onFetch={() => scan.run({ subnet_id: subnetId })}
        columns={[
          { header: 'Type', cell: (r) => <Badge variant="outline">{r.type}</Badge> }, { header: 'Direction', cell: (r) => r.direction },
          { header: 'Protocol', cell: (r) => r.protocol }, { header: 'Source', cell: (r) => r.source, className: 'font-mono text-xs' },
          { header: 'Destination', cell: (r) => r.destination, className: 'font-mono text-xs' }, { header: 'Ports', cell: (r) => r.port_range ?? 'any' },
        ]} />
    </div>
  )
}
