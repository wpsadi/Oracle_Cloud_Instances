export type Instance = { id: string; name: string; shape: string; state: string; ocpus: number | null; memory: number | null; public_ip: string | null; time_created: string | null; availability_domain: string }
export type Subnet = { id: string; name: string; cidr: string; vcn_name: string; vcn_id: string; ad: string; public: boolean; dns: string }
export type Image = { id: string; name: string; version: string; os: string; os_version: string }
export type Shape = { name: string; ocpus: number | null; memory: number | null; processor: string | null; is_flex: boolean; is_burstable: boolean; max_vnic_attachment: number | null; ads: string[] }
export type Vnic = { id: string; display_name: string; private_ip: string | null; public_ip: string; subnet_id: string; subnet_name: string; vcn_id: string; vcn_name: string; lifecycle_state: string; is_primary: boolean; instance_id: string; instance_name: string }
export type Rule = { type: 'NSG' | 'SecurityList'; direction: string; protocol: string; source: string; destination: string; port_range: string | null; description: string }
export type Usage = {
  storage: { used_gb: number; limit_gb: number; remaining_gb: number; percent: number }
  micro: { used: number; limit: number; remaining: number; percent: number }
  arm: { used_ocpus: number; limit_ocpus: number; used_memory_gb: number; limit_memory_gb: number; ocpu_percent: number; memory_percent: number; instances: { name: string; ocpus: number; memory: number; state: string }[] }
  all_instances: Instance[]
}
