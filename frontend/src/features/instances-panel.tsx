import { Power, RefreshCw, Trash2 } from 'lucide-react'
import { useEffect } from 'react'
import { toast } from 'sonner'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAction } from '@/hooks/use-action'
import { useCreds } from '@/hooks/use-creds'
import type { Instance } from '@/lib/types'

const stateVariant = (s: string) => (s === 'RUNNING' ? 'default' : s === 'STOPPED' ? 'secondary' : 'outline') as 'default'

function Confirm({ title, description, onConfirm, children }: { title: string; description: string; onConfirm: () => void; children: React.ReactNode }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={children as React.ReactElement} />
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={onConfirm}>Confirm</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function InstancesPanel({ seed }: { seed?: Instance[] }) {
  const { ready } = useCreds()
  const list = useAction<{ instances: Instance[] }>('/api/list-instances')
  const reboot = useAction<{ message: string }>('/api/reboot-instance')
  const del = useAction<{ message: string }>('/api/delete-instance')
  const delAll = useAction<{ message: string }>('/api/delete-all-instances')
  useEffect(() => { if (seed) list.setData({ instances: seed }) }, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const instances = list.data?.instances ?? []
  const act = async (a: typeof reboot, id: string) => { const r = await a.run({ instance_id: id }); if (r) { toast.success(r.message); list.run() } }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Instances</CardTitle>
        <CardAction className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!ready || list.pending} onClick={() => list.run()}><RefreshCw className={list.pending ? 'animate-spin' : ''} /> Refresh</Button>
          <Confirm title="Terminate ALL instances?" description="Every non-terminated instance in this tenancy will be terminated. This cannot be undone." onConfirm={async () => { const r = await delAll.run({ confirm: true }); if (r) { toast.success(r.message); list.run() } }}>
            <Button size="sm" variant="destructive" disabled={!ready || !instances.length}><Trash2 /> Delete all</Button>
          </Confirm>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Shape</TableHead><TableHead>State</TableHead><TableHead>Resources</TableHead><TableHead>Public IP</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
          <TableBody>
            {instances.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">No instances loaded.</TableCell></TableRow>}
            {instances.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="font-medium">{i.name}</TableCell>
                <TableCell className="font-mono text-xs">{i.shape}</TableCell>
                <TableCell><Badge variant={stateVariant(i.state)}>{i.state}</Badge></TableCell>
                <TableCell className="tabular-nums">{i.ocpus ?? '–'} OCPU · {i.memory ?? '–'} GB</TableCell>
                <TableCell className="font-mono text-xs">{i.public_ip ?? '–'}</TableCell>
                <TableCell className="flex justify-end gap-1">
                  <Button size="icon" variant="ghost" title="Reboot" onClick={() => act(reboot, i.id)}><Power /></Button>
                  <Confirm title={`Terminate ${i.name}?`} description="This cannot be undone." onConfirm={() => act(del, i.id)}><Button size="icon" variant="ghost" title="Terminate"><Trash2 className="text-destructive" /></Button></Confirm>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
