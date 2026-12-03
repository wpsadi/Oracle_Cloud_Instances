import { call, list, OciError, type OciCreds } from "./client";

type Obj = Record<string, any>;
const TERMINATED = new Set(["TERMINATED", "TERMINATING"]);
const FREE = { storageGb: 200, micro: 2, ocpus: 2, memoryGb: 12 };
const pct = (u: number, l: number) => (u > 0 ? Math.round((u / l) * 1000) / 10 : 0);
const nonNull = <T>(x: T | null | undefined): x is T => x != null;

export const ads = (c: OciCreds) => list<Obj>(c, "identity", "/availabilityDomains", { compartmentId: c.tenancy });
export const vcns = (c: OciCreds) => list<Obj>(c, "iaas", "/vcns", { compartmentId: c.tenancy });
export const subnetsOf = (c: OciCreds, vcnId?: string) => list<Obj>(c, "iaas", "/subnets", { compartmentId: c.tenancy, vcnId });
export const instances = (c: OciCreds) => list<Obj>(c, "iaas", "/instances", { compartmentId: c.tenancy });
const safe = <T>(p: Promise<T>) => p.catch(() => undefined);

export async function publicIp(c: OciCreds, instanceId: string): Promise<string | null> {
	const att = await list<Obj>(c, "iaas", "/vnicAttachments", { compartmentId: c.tenancy, instanceId });
	for (const a of att) {
		if (a.lifecycleState !== "ATTACHED") continue;
		const v = await safe(call<Obj>(c, "iaas", "GET", `/vnics/${a.vnicId}`));
		if (v?.publicIp) return v.publicIp;
	}
	return null;
}

export async function waitForIp(c: OciCreds, id: string): Promise<{ ip: string | null; error?: string }> {
	for (let i = 0; i < 30; i++) {
		const inst = await call<Obj>(c, "iaas", "GET", `/instances/${id}`);
		if (inst.lifecycleState === "RUNNING") break;
		if (TERMINATED.has(inst.lifecycleState)) return { ip: null, error: "Instance terminated" };
		await Bun.sleep(2000);
	}
	const ip = await publicIp(c, id);
	return ip ? { ip } : { ip: null, error: "No public IP assigned" };
}

export async function listInstances(c: OciCreds) {
	const all = (await instances(c)).filter((i) => !TERMINATED.has(i.lifecycleState));
	return Promise.all(
		all.map(async (i) => ({
			id: i.id as string,
			name: i.displayName as string,
			shape: i.shape as string,
			state: i.lifecycleState as string,
			ocpus: (i.shapeConfig?.ocpus ?? null) as number | null,
			memory: (i.shapeConfig?.memoryInGBs ?? null) as number | null,
			public_ip: (await safe(publicIp(c, i.id))) ?? null,
			time_created: (i.timeCreated ?? null) as string | null,
			availability_domain: i.availabilityDomain as string,
		})),
	);
}

async function bootVolumeGb(c: OciCreds) {
	const per = await Promise.all((await ads(c)).map((ad) => list<Obj>(c, "iaas", "/bootVolumes", { compartmentId: c.tenancy, availabilityDomain: ad.name })));
	return per.flat().filter((v) => v.lifecycleState !== "TERMINATED").reduce((s, v) => s + Number(v.sizeInGBs), 0);
}

export async function freeTierUsage(c: OciCreds) {
	const [storage, insts, all] = await Promise.all([bootVolumeGb(c), instances(c), listInstances(c)]);
	const live = insts.filter((i) => i.lifecycleState !== "TERMINATED");
	const micro = live.filter((i) => i.shape === "VM.Standard.E2.1.Micro").length;
	const arm = live.filter((i) => i.shape === "VM.Standard.A1.Flex" && i.shapeConfig).map((i) => ({ name: i.displayName as string, ocpus: Math.trunc(i.shapeConfig.ocpus ?? 0), memory: Math.trunc(i.shapeConfig.memoryInGBs ?? 0), state: i.lifecycleState as string }));
	const ocpus = arm.reduce((s, a) => s + a.ocpus, 0);
	const mem = arm.reduce((s, a) => s + a.memory, 0);
	return {
		storage: { used_gb: storage, limit_gb: FREE.storageGb, remaining_gb: Math.max(0, FREE.storageGb - storage), percent: pct(storage, FREE.storageGb) },
		micro: { used: micro, limit: FREE.micro, remaining: Math.max(0, FREE.micro - micro), percent: pct(micro, FREE.micro) },
		arm: { used_ocpus: ocpus, limit_ocpus: FREE.ocpus, remaining_ocpus: Math.max(0, FREE.ocpus - ocpus), used_memory_gb: mem, limit_memory_gb: FREE.memoryGb, remaining_memory_gb: Math.max(0, FREE.memoryGb - mem), instances: arm, ocpu_percent: pct(ocpus, FREE.ocpus), memory_percent: pct(mem, FREE.memoryGb) },
		all_instances: all,
	};
}

export async function checkFreeTier(c: OciCreds, o: { shape?: string; boot_volume_gb?: number; ocpus?: number; memory?: number }): Promise<{ ok: boolean; error: string }> {
	const boot = Math.max(50, o.boot_volume_gb ?? 50);
	const storage = await bootVolumeGb(c);
	if (storage + boot > FREE.storageGb) return { ok: false, error: `Storage would exceed ${FREE.storageGb} GB free tier limit (used ${storage} GB + requested ${boot} GB)` };
	const live = (await instances(c)).filter((i) => i.lifecycleState !== "TERMINATED");
	if (o.shape === "VM.Standard.E2.1.Micro") {
		const n = live.filter((i) => i.shape === o.shape).length;
		if (n >= FREE.micro) return { ok: false, error: `Free tier allows only ${FREE.micro} Micro instances (found ${n})` };
	}
	if (o.shape === "VM.Standard.A1.Flex") {
		const a1 = live.filter((i) => i.shape === o.shape && i.shapeConfig);
		const uo = a1.reduce((s, i) => s + Math.trunc(i.shapeConfig.ocpus ?? 0), 0);
		const um = a1.reduce((s, i) => s + Math.trunc(i.shapeConfig.memoryInGBs ?? 0), 0);
		const ro = o.ocpus ?? 2, rm = o.memory ?? 12;
		if (uo + ro > FREE.ocpus) return { ok: false, error: `A1 OCPUs would exceed ${FREE.ocpus} (used ${uo} + requested ${ro})` };
		if (um + rm > FREE.memoryGb) return { ok: false, error: `A1 memory would exceed ${FREE.memoryGb} GB (used ${um} + requested ${rm})` };
	}
	return { ok: true, error: "" };
}

export async function listImages(c: OciCreds, shape: string | undefined, allOs: boolean) {
	const imgs = (await list<Obj>(c, "iaas", "/images", { compartmentId: c.tenancy, shape, sortBy: "TIMECREATED", sortOrder: "DESC" })).filter((i) => i.lifecycleState === "AVAILABLE");
	const out = [];
	for (const i of imgs) {
		const os = String(i.operatingSystem ?? ""), ver = String(i.operatingSystemVersion ?? "").trim();
		if (!allOs) {
			if (!os.toLowerCase().includes("ubuntu")) continue;
			const major = ver ? parseInt(ver, 10) || 0 : Number(String(i.displayName ?? "").toLowerCase().match(/ubuntu[-_\s]?(\d+)/)?.[1] ?? 0);
			if (major < 18) continue;
		}
		out.push({ id: i.id as string, name: (i.displayName || `${os || "Unknown"} ${ver}`) as string, version: ver, os: os || "Unknown", os_version: ver });
		if (out.length === 50) break;
	}
	return out;
}

const subnetView = (s: Obj, vcnName: string) => ({ id: s.id as string, name: (s.displayName || "Unnamed") as string, cidr: (s.cidrBlock || "N/A") as string, vcn_name: vcnName, vcn_id: s.vcnId as string, ad: (s.availabilityDomain || "Regional") as string, public: s.prohibitPublicIpOnVnic === false, dns: (s.dnsLabel || "N/A") as string });

export async function listSubnets(c: OciCreds) {
	const v = await vcns(c);
	if (!v.length) throw new OciError(404, "NoVcn", "No VCNs found in this tenancy");
	const per = await Promise.all(v.map(async (x) => (await subnetsOf(c, x.id)).filter((s) => s.lifecycleState === "AVAILABLE").map((s) => subnetView(s, x.displayName || "Unnamed VCN"))));
	return per.flat();
}

export async function listShapes(c: OciCreds) {
	const adList = await ads(c);
	const byName = new Map<string, Obj & { ads: Set<string> }>();
	await Promise.all(adList.map(async (ad) => {
		for (const s of (await safe(list<Obj>(c, "iaas", "/shapes", { compartmentId: c.tenancy, availabilityDomain: ad.name }))) ?? []) {
			const e = byName.get(s.shape) ?? Object.assign(s, { ads: new Set<string>() });
			e.ads.add(ad.name);
			byName.set(s.shape, e);
		}
	}));
	const free = new Set(["VM.Standard.A1.Flex", "VM.Standard.E2.1.Micro"]);
	const shapes = [...byName.values()].map((s) => ({ name: s.shape as string, ocpus: (s.ocpus ?? null) as number | null, memory: (s.memoryInGBs ?? null) as number | null, processor: (s.processorDescription ?? null) as string | null, is_flex: String(s.shape).includes("Flex"), is_burstable: !!s.isBurstable, max_vnic_attachment: (s.networkingBandwidthInGbps ?? null) as number | null, ads: [...s.ads] }));
	shapes.sort((a, b) => Number(!free.has(a.name)) - Number(!free.has(b.name)) || a.name.localeCompare(b.name));
	return { shapes, ad_count: adList.length };
}

export async function listVnics(c: OciCreds, subnetId?: string) {
	const [v, subs, insts, atts] = await Promise.all([vcns(c), subnetsOf(c), instances(c), list<Obj>(c, "iaas", "/vnicAttachments", { compartmentId: c.tenancy })]);
	const vm = new Map(v.map((x) => [x.id, x])), sm = new Map(subs.map((x) => [x.id, x])), im = new Map(insts.map((x) => [x.id, x]));
	const rows = await Promise.all(atts.map(async (a) => {
		const n = await safe(call<Obj>(c, "iaas", "GET", `/vnics/${a.vnicId}`));
		if (!n || (subnetId && n.subnetId !== subnetId)) return null;
		const sn = sm.get(n.subnetId), vc = sn ? vm.get(sn.vcnId) : undefined;
		return { id: n.id as string, display_name: (n.displayName || "Unnamed") as string, private_ip: (n.privateIp ?? null) as string | null, public_ip: (n.publicIp || "None") as string, subnet_id: n.subnetId as string, subnet_name: (sn?.displayName ?? "Unknown") as string, vcn_id: (vc?.id ?? "Unknown") as string, vcn_name: (vc?.displayName ?? "Unknown") as string, lifecycle_state: n.lifecycleState as string, is_primary: !!a.isPrimary, instance_id: a.instanceId as string, instance_name: (im.get(a.instanceId)?.displayName ?? "Unknown") as string };
	}));
	return { vnics: rows.filter(nonNull), vcns: v.map((x) => ({ id: x.id as string, name: (x.displayName || "Unnamed") as string })) };
}

export async function createSubnet(c: OciCreds, o: { vcn_cidr: string; subnet_cidr: string; subnet_name: string; vcn_name: string }, log: (m: string) => void) {
	const adList = await ads(c);
	let vcn = (await vcns(c))[0];
	if (vcn) log(`Using existing VCN: ${vcn.displayName} (${vcn.id.slice(0, 20)}...)`);
	else {
		log(`Creating VCN '${o.vcn_name}' with CIDR ${o.vcn_cidr}...`);
		vcn = await call<Obj>(c, "iaas", "POST", "/vcns", { body: { compartmentId: c.tenancy, cidrBlock: o.vcn_cidr, displayName: o.vcn_name, dnsLabel: "provvcn" } });
		log(`VCN created: ${vcn.id.slice(0, 20)}...`);
		await Bun.sleep(2000);
	}
	const view = (s: Obj) => subnetView(s, vcn!.displayName);
	const existing = await subnetsOf(c, vcn.id);
	if (existing[0]) return { created: false, message: "Subnet already exists", subnet: view(existing[0]) };
	let igw = (await list<Obj>(c, "iaas", "/internetGateways", { compartmentId: c.tenancy, vcnId: vcn.id })).find((g) => g.lifecycleState === "AVAILABLE");
	if (!igw) {
		log("Creating Internet Gateway...");
		igw = await call<Obj>(c, "iaas", "POST", "/internetGateways", { body: { compartmentId: c.tenancy, vcnId: vcn.id, displayName: "provisioner-igw", isEnabled: true } });
		await Bun.sleep(1000);
	}
	const rt = (await list<Obj>(c, "iaas", "/routeTables", { compartmentId: c.tenancy, vcnId: vcn.id }))[0];
	if (rt && !(rt.routeRules ?? []).some((r: Obj) => r.destination === "0.0.0.0/0" && r.networkEntityId === igw!.id)) {
		log("Adding default route to Internet Gateway...");
		await call(c, "iaas", "PUT", `/routeTables/${rt.id}`, { body: { routeRules: [...(rt.routeRules ?? []), { destination: "0.0.0.0/0", destinationType: "CIDR_BLOCK", networkEntityId: igw.id }] } });
	}
	log(`Creating subnet '${o.subnet_name}' with CIDR ${o.subnet_cidr}...`);
	const sn = await call<Obj>(c, "iaas", "POST", "/subnets", { body: { compartmentId: c.tenancy, vcnId: vcn.id, cidrBlock: o.subnet_cidr, displayName: o.subnet_name, dnsLabel: "provsubnet", prohibitPublicIpOnVnic: false, availabilityDomain: adList[0]?.name } });
	for (let i = 0; i < 10; i++) {
		if ((await call<Obj>(c, "iaas", "GET", `/subnets/${sn.id}`)).lifecycleState === "AVAILABLE") break;
		await Bun.sleep(1000);
	}
	return { created: true, message: "Subnet created successfully", subnet: view(sn) };
}

const portRule = (dir: "INGRESS" | "EGRESS", cidr: string, port: string) => {
	const base: Obj = { protocol: port === "all" ? "all" : "6", isStateless: false, description: `OCI Provisioner: ${dir.toLowerCase()} ${port === "all" ? "all traffic" : `port ${port}`}` };
	if (port !== "all") base.tcpOptions = { destinationPortRange: { min: Number(port), max: Number(port) } };
	return dir === "INGRESS" ? { ...base, source: cidr } : { ...base, destination: cidr };
};

export async function openFirewall(c: OciCreds, o: { subnet_id: string; ports: string; cidr: string; direction: "ingress" | "egress" | "both" }) {
	const sub = await call<Obj>(c, "iaas", "GET", `/subnets/${o.subnet_id}`);
	const ports = o.ports === "all" || o.ports === "*" ? ["all"] : o.ports.split(",").map((p) => p.trim()).filter(Boolean);
	if (ports.some((p) => p !== "all" && !(Number(p) >= 1 && Number(p) <= 65535))) throw new OciError(400, "InvalidPort", "Ports must be 'all' or integers 1-65535");
	const dirs = (o.direction === "both" ? ["INGRESS", "EGRESS"] : [o.direction.toUpperCase()]) as ("INGRESS" | "EGRESS")[];
	const nsg = sub.networkSecurityGroupIds?.[0] as string | undefined;
	if (nsg) {
		const rules = dirs.flatMap((d) => ports.map((p) => ({ ...portRule(d, o.cidr, p), direction: d })));
		const r = await call<Obj>(c, "iaas", "POST", `/networkSecurityGroups/${nsg}/actions/addSecurityRules`, { body: { securityRules: rules } });
		return { method: "NSG", nsg_id: nsg, rules_added: r.securityRules?.length ?? rules.length, ports: o.ports, cidr: o.cidr, direction: o.direction };
	}
	const slId = sub.securityListIds?.[0] as string | undefined;
	if (!slId) throw new OciError(404, "NoSecurityList", "No security list or NSG found on subnet");
	const sl = await call<Obj>(c, "iaas", "GET", `/securityLists/${slId}`);
	const ingress: Obj[] = [...(sl.ingressSecurityRules ?? [])], egress: Obj[] = [...(sl.egressSecurityRules ?? [])];
	const added: string[] = [];
	for (const d of dirs) for (const p of ports) {
		const arr = d === "INGRESS" ? ingress : egress, key = d === "INGRESS" ? "source" : "destination";
		const want = String(p === "all" ? "all" : "6");
		const dup = arr.some((r) => r[key] === o.cidr && r.protocol === want && (p === "all" || r.tcpOptions?.destinationPortRange?.min === Number(p)));
		if (!dup) { arr.push(portRule(d, o.cidr, p)); added.push(`${d.toLowerCase()}:${p}`); }
	}
	if (!added.length) return { method: "SecurityList", already_open: true, rules_added: 0, ports_added: [], ports: o.ports, cidr: o.cidr, direction: o.direction, sec_list_id: slId };
	await call(c, "iaas", "PUT", `/securityLists/${slId}`, { body: { ingressSecurityRules: ingress, egressSecurityRules: egress } });
	return { method: "SecurityList", sec_list_id: slId, rules_added: added.length, ports_added: added, ports: o.ports, cidr: o.cidr, direction: o.direction, already_open: false };
}

const range = (r?: Obj) => (r ? (r.min === r.max ? String(r.min) : `${r.min}-${r.max}`) : null);
export async function scanRules(c: OciCreds, subnetId: string) {
	const sub = await call<Obj>(c, "iaas", "GET", `/subnets/${subnetId}`);
	const nsgIds: string[] = sub.networkSecurityGroupIds ?? [], slIds: string[] = sub.securityListIds ?? [];
	const rules: Obj[] = [];
	for (const id of nsgIds) for (const r of await list<Obj>(c, "iaas", `/networkSecurityGroups/${id}/securityRules`))
		rules.push({ type: "NSG", direction: r.direction, protocol: r.protocol, source: r.source ?? "N/A", destination: r.destination ?? "N/A", port_range: range(r.tcpOptions?.destinationPortRange), description: r.description ?? "" });
	for (const id of slIds) {
		const sl = await call<Obj>(c, "iaas", "GET", `/securityLists/${id}`);
		for (const r of sl.ingressSecurityRules ?? []) rules.push({ type: "SecurityList", direction: "INGRESS", protocol: r.protocol, source: r.source ?? "N/A", destination: "N/A", port_range: range(r.tcpOptions?.destinationPortRange), description: r.description ?? "" });
		for (const r of sl.egressSecurityRules ?? []) rules.push({ type: "SecurityList", direction: "EGRESS", protocol: r.protocol, source: "N/A", destination: r.destination ?? "N/A", port_range: range(r.tcpOptions?.destinationPortRange), description: r.description ?? "" });
	}
	return { rules, nsg_count: nsgIds.length, sec_list_count: slIds.length };
}

export async function testLaunch(c: OciCreds, o: { image_id?: string; shape?: string; subnet_id?: string; boot_volume_gb?: number; ocpus?: number; memory?: number }) {
	const [adList, v] = await Promise.all([ads(c), vcns(c)]);
	const subs = v[0] ? await subnetsOf(c, v[0].id) : [];
	let image_valid = false, image_details: Obj | null = null, shape_compat: string[] = [];
	if (o.image_id) {
		try {
			const i = await call<Obj>(c, "iaas", "GET", `/images/${o.image_id}`);
			image_valid = i.lifecycleState === "AVAILABLE";
			image_details = { display_name: i.displayName, os: i.operatingSystem ?? "N/A", os_version: i.operatingSystemVersion ?? "N/A", size_in_mbs: i.sizeInMBs ?? "N/A", lifecycle_state: i.lifecycleState ?? "N/A" };
		} catch (e) { image_details = { error: String((e as Error).message).slice(0, 100) }; }
		try { shape_compat = (await list<Obj>(c, "iaas", `/images/${o.image_id}/shapes`)).map((s) => s.shape); }
		catch (e) { shape_compat = ["Error: " + String((e as Error).message).slice(0, 80)]; }
	}
	let subnet_valid = false, subnet_details: Obj | null = null;
	if (o.subnet_id) {
		try {
			const s = await call<Obj>(c, "iaas", "GET", `/subnets/${o.subnet_id}`);
			subnet_valid = s.lifecycleState === "AVAILABLE";
			subnet_details = { display_name: s.displayName, cidr_block: s.cidrBlock ?? "N/A", availability_domain: s.availabilityDomain ?? "Regional", prohibit_public_ip: !!s.prohibitPublicIpOnVnic, lifecycle_state: s.lifecycleState ?? "N/A" };
		} catch (e) { subnet_details = { error: String((e as Error).message).slice(0, 100) }; }
	}
	const ft = await checkFreeTier(c, o);
	return { region: c.region, ad: adList[0]?.name ?? "N/A", ads_available: adList.map((a) => a.name as string), vcns_found: v.length, subnets_found: subs.length, image_valid, image_details, subnet_valid, subnet_details, shape: o.shape ?? null, shape_compatible_with_image: shape_compat, free_tier_ok: ft.ok, free_tier_error: ft.error };
}

export const terminate = (c: OciCreds, id: string) => call(c, "iaas", "DELETE", `/instances/${id}`);
export const reboot = (c: OciCreds, id: string) => call(c, "iaas", "POST", `/instances/${id}`, { query: { action: "RESET" } });
export const instanceName = async (c: OciCreds, id: string) => (await safe(call<Obj>(c, "iaas", "GET", `/instances/${id}`)))?.displayName ?? id.slice(0, 20);
export const userLabel = async (c: OciCreds) => {
	const u = await safe(call<Obj>(c, "identity", "GET", `/users/${c.user}`));
	if (!u) return null;
	return u.name && u.email ? `${u.name} (${u.email})` : u.name || u.email || u.description || c.user;
};
export const launch = (c: OciCreds, body: Obj) => call<Obj>(c, "iaas", "POST", "/instances", { body });
