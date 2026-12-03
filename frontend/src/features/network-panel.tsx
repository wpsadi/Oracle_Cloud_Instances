import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { ResourceTable } from '@/components/resource-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAction } from '@/hooks/use-action'
import { useCreds } from '@/hooks/use-creds'
import type { Shape, Subnet, Vnic } from '@/lib/types'

const mono = 'font-mono text-xs'

export function NetworkPanel() {
  const { ready } = useCreds()
  const subnets = useAction<{ subnets: Subnet[] }>('/api/list-subnets')
  const vnics = useAction<{ vnics: Vnic[] }>('/api/list-vnics')
  const shapes = useAction<{ shapes: Shape[]; ad_count: number }>('/api/list-shapes')
  const create = useAction<{ message: string }>('/api/create-subnet')
  return (
    <div className="grid gap-6">
      <ResourceTable title="Subnets" rows={subnets.data?.subnets ?? []} pending={subnets.pending} disabled={!ready} onFetch={() => subnets.run()}
        actions={<Button size="sm" variant="secondary" disabled={!ready || create.pending} onClick={async () => { const r = await create.run(); if (r) { toast.success(r.message); subnets.run() } }}><Plus /> Create default</Button>}
        columns={[
          { header: 'Name', cell: (s) => s.name }, { header: 'VCN', cell: (s) => s.vcn_name }, { header: 'CIDR', cell: (s) => s.cidr, className: mono },
          { header: 'AD', cell: (s) => s.ad, className: mono }, { header: 'Access', cell: (s) => <Badge variant={s.public ? 'default' : 'secondary'}>{s.public ? 'public' : 'private'}</Badge> },
          { header: 'OCID', cell: (s) => <span title={s.id}>…{s.id.slice(-10)}</span>, className: mono },
        ]} />
      <ResourceTable title="VNICs" rows={vnics.data?.vnics ?? []} pending={vnics.pending} disabled={!ready} onFetch={() => vnics.run()}
        columns={[
          { header: 'Instance', cell: (v) => v.instance_name }, { header: 'Subnet', cell: (v) => v.subnet_name }, { header: 'Private IP', cell: (v) => v.private_ip ?? '–', className: mono },
          { header: 'Public IP', cell: (v) => v.public_ip, className: mono }, { header: 'Primary', cell: (v) => (v.is_primary ? <Badge>primary</Badge> : '–') },
        ]} />
      <ResourceTable title="Shapes" description="Always Free shapes are listed first." rows={shapes.data?.shapes ?? []} pending={shapes.pending} disabled={!ready} onFetch={() => shapes.run()}
        columns={[
          { header: 'Shape', cell: (s) => s.name, className: mono }, { header: 'OCPUs', cell: (s) => s.ocpus ?? '–' }, { header: 'Memory', cell: (s) => (s.memory ? `${s.memory} GB` : '–') },
          { header: 'Type', cell: (s) => <>{s.is_flex && <Badge variant="secondary">flex</Badge>} {s.is_burstable && <Badge variant="outline">burstable</Badge>}</> },
          { header: 'ADs', cell: (s) => s.ads.length },
        ]} />
    </div>
  )
}
