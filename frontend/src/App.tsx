import { Cloud } from 'lucide-react'
import { useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CredsProvider } from '@/hooks/use-creds'
import { CredentialsPanel } from '@/features/credentials-panel'
import { FirewallPanel } from '@/features/firewall-panel'
import { InstancesPanel } from '@/features/instances-panel'
import { LogTerminal } from '@/features/log-terminal'
import { NetworkPanel } from '@/features/network-panel'
import { ProvisionPanel } from '@/features/provision-panel'
import { UsagePanel } from '@/features/usage-panel'
import type { Usage } from '@/lib/types'

export default function App() {
  const [running, setRunning] = useState(false)
  const [usage, setUsage] = useState<Usage>()
  return (
    <CredsProvider>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8">
        <header className="flex items-center gap-3"><Cloud className="size-7" /><div><h1 className="text-xl font-semibold leading-tight">OCI Provisioner</h1><p className="text-sm text-muted-foreground">Grab Always Free capacity on Oracle Cloud</p></div></header>
        <CredentialsPanel />
        <Tabs defaultValue="overview" className="gap-6">
          <TabsList className="flex-wrap"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="provision">Provision</TabsTrigger><TabsTrigger value="network">Network</TabsTrigger><TabsTrigger value="firewall">Firewall</TabsTrigger></TabsList>
          <TabsContent value="overview" className="grid gap-6 lg:grid-cols-[1fr_2fr]"><UsagePanel onLoaded={setUsage} /><InstancesPanel seed={usage?.all_instances} /></TabsContent>
          <TabsContent value="provision" className="grid gap-6 lg:grid-cols-2"><ProvisionPanel running={running} /><LogTerminal onStatus={setRunning} /></TabsContent>
          <TabsContent value="network"><NetworkPanel /></TabsContent>
          <TabsContent value="firewall"><FirewallPanel /></TabsContent>
        </Tabs>
      </div>
      <Toaster richColors />
    </CredsProvider>
  )
}
