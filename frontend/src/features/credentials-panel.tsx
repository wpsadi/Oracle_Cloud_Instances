import { ClipboardPaste } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useCreds } from '@/hooks/use-creds'
import { parseOciConfig, type Creds } from '@/lib/api'

const fields: { key: keyof Creds; label: string; placeholder: string }[] = [
  { key: 'user', label: 'User OCID', placeholder: 'ocid1.user.oc1..' },
  { key: 'tenancy', label: 'Tenancy OCID', placeholder: 'ocid1.tenancy.oc1..' },
  { key: 'fingerprint', label: 'Fingerprint', placeholder: 'aa:bb:cc:…' },
  { key: 'region', label: 'Region', placeholder: 'ap-mumbai-1' },
]

export function CredentialsPanel() {
  const { creds, set } = useCreds()
  const onPaste = (text: string) => {
    const parsed = parseOciConfig(text)
    if (Object.keys(parsed).length) { set(parsed); toast.success(`Parsed ${Object.keys(parsed).length} field(s) from config`) }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>OCI credentials</CardTitle>
        <CardDescription>Kept in this tab only (sessionStorage) and sent with each request. Paste a whole <code>~/.oci/config</code> to auto-fill.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <Textarea placeholder="Paste OCI config and/or PEM private key here…" rows={3} onPaste={(e) => { e.preventDefault(); onPaste(e.clipboardData.getData('text')) }} onChange={() => {}} value="" />
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => (
            <div key={f.key} className="grid gap-1.5">
              <Label htmlFor={f.key}>{f.label}</Label>
              <Input id={f.key} value={creds[f.key]} placeholder={f.placeholder} onChange={(e) => set({ [f.key]: e.target.value })} autoComplete="off" spellCheck={false} />
            </div>
          ))}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="pk">Private key (PEM)</Label>
          <Textarea id="pk" rows={4} className="font-mono text-xs" value={creds.private_key} onChange={(e) => set({ private_key: e.target.value })} placeholder="-----BEGIN PRIVATE KEY-----" spellCheck={false} />
        </div>
        <Button variant="outline" size="sm" className="w-fit" onClick={async () => onPaste(await navigator.clipboard.readText().catch(() => ''))}><ClipboardPaste /> Paste from clipboard</Button>
      </CardContent>
    </Card>
  )
}
