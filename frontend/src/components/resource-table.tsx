import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export type Column<T> = { header: string; cell: (row: T) => ReactNode; className?: string }

/** Generic card + table with a fetch button; every list view in the app is one of these. */
export function ResourceTable<T>({ title, description, columns, rows, pending, disabled, onFetch, actions, empty = 'Nothing loaded yet.' }: {
  title: string; description?: string; columns: Column<T>[]; rows: T[]; pending: boolean; disabled?: boolean; onFetch: () => void; actions?: ReactNode; empty?: string
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        <CardAction className="flex gap-2">{actions}<Button size="sm" variant="outline" disabled={disabled || pending} onClick={onFetch}><RefreshCw className={pending ? 'animate-spin' : ''} /> Load</Button></CardAction>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader><TableRow>{columns.map((c) => <TableHead key={c.header} className={c.className}>{c.header}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={columns.length} className="text-center text-muted-foreground">{empty}</TableCell></TableRow>}
            {rows.map((r, i) => <TableRow key={i}>{columns.map((c) => <TableCell key={c.header} className={c.className}>{c.cell(r)}</TableCell>)}</TableRow>)}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
