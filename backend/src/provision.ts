import { env } from "./env";
import * as ops from "./oci/ops";
import { OciError, type OciCreds } from "./oci/client";
import { log, loop, now, sendTelegram } from "./state";

export type LaunchOpts = {
	shape: string; image_id: string; ssh_key: string; display_name: string; subnet_id?: string; boot_volume_gb: number; ocpus: number; memory: number;
	ad_preference?: string; retry_delay: number; randomize_delay: boolean; random_min: number; random_max: number;
	telegram_bot_token?: string; telegram_chat_id?: string; timezone?: string;
};

const SSH_PREFIXES = ["ssh-rsa", "ssh-ed25519", "ssh-dss", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521", "sk-ssh-ed25519"];
const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
const sleep = (ms: number, s: AbortSignal) => new Promise<boolean>((r) => { if (s.aborted) return r(true); const t = setTimeout(() => r(false), ms); s.addEventListener("abort", () => { clearTimeout(t); r(true); }, { once: true }); });

export function startLoop(c: OciCreds, o: LaunchOpts) {
	loop.running = true; loop.shape = o.shape; loop.abort = new AbortController();
	void run(c, o, loop.abort.signal).finally(() => { loop.running = false; loop.shape = null; });
}

async function run(c: OciCreds, o: LaunchOpts, signal: AbortSignal) {
	const L = (m: string) => log(m, o.timezone);
	const tg = (text: string) => o.telegram_bot_token && o.telegram_chat_id ? sendTelegram(o.telegram_bot_token, o.telegram_chat_id, text) : undefined;
	const who = await ops.userLabel(c);
	const userLine = who ? `<b>User:</b> ${who}\n` : "";
	let attempts = 0;
	try {
		const ft = await ops.checkFreeTier(c, o);
		if (!ft.ok) return L(`Free tier limit check failed: ${ft.error}`);
		L(`Initializing infrastructure scan inside: ${c.region}...`);
		let adList = (await ops.ads(c)).map((a) => a.name as string);
		L(`Availability domains found: ${adList.length} — ${adList.join(", ")}`);
		if (o.ad_preference && adList.includes(o.ad_preference)) { adList = [o.ad_preference, ...adList.filter((a) => a !== o.ad_preference)]; L(`Using preferred AD: ${o.ad_preference}`); }
		else if (o.ad_preference) L(`Preferred AD '${o.ad_preference}' not found, using auto-rotation`);
		else if (adList.length > 1) { shuffle(adList); L(`AD order randomized: ${adList.join(", ")}`); }
		let subnetId = o.subnet_id;
		if (!subnetId) {
			const v = (await ops.vcns(c))[0];
			if (!v) return L("Error: No VCN found.");
			subnetId = (await ops.subnetsOf(c, v.id))[0]?.id;
			if (!subnetId) return L("Error: No subnet found.");
			L(`Auto-selected subnet: ${subnetId.slice(0, 20)}...`);
		}
		const key = o.ssh_key.trim();
		if (!SSH_PREFIXES.some((p) => key.startsWith(p))) return L("Error: SSH key does not appear to be a valid public key.");
		const boot = Math.max(50, o.boot_volume_gb);
		L(`Setup Verified -> Subnet: ${subnetId.slice(0, 20)}... | Image: ${o.image_id.slice(0, 20)}... | Shape: ${o.shape} | Boot: ${boot}GB`);
		const details: Record<string, unknown> = {
			compartmentId: c.tenancy, shape: o.shape, displayName: o.display_name,
			sourceDetails: { sourceType: "image", imageId: o.image_id, bootVolumeSizeInGBs: boot },
			createVnicDetails: { subnetId, assignPublicIp: true }, metadata: { ssh_authorized_keys: key },
		};
		if (o.shape.includes(".Flex")) details.shapeConfig = { ocpus: o.ocpus, memoryInGBs: o.memory };
		L(`Launching provisioning loop for '${o.display_name}'...`);
		for (let i = 0; env.MAX_ATTEMPTS > attempts; i++) {
			if (signal.aborted) return L("Provisioning loop stopped by user.");
			attempts++;
			const ad = adList[i % adList.length]!;
			L(`Attempt ${attempts}: trying AD '${ad}'...`);
			try {
				const inst = await ops.launch(c, { ...details, availabilityDomain: ad });
				L(`SUCCESS! Instance created: ${String(inst.id).slice(0, 20)}...`);
				const { ip, error } = await ops.waitForIp(c, inst.id);
				L(ip ? `Public IP: ${ip}` : `Could not get public IP: ${error}`);
				await tg(`&#9989; <b>OCI Provisioner Success!</b>\n\n<b>Instance:</b> ${o.display_name}\n<b>Shape:</b> ${o.shape}\n<b>Region:</b> ${c.region}\n${ip ? `<b>Public IP:</b> ${ip}\n` : ""}${userLine}<b>Time:</b> ${now(o.timezone)}\n<b>Status:</b> Running`);
				return;
			} catch (e) {
				if (e instanceof OciError) {
					const busy = /out of (host )?capacity/i.test(e.message) || [429, 500, 502, 503, 504].includes(e.status);
					if (busy) L(`Capacity busy in '${c.region}' AD '${ad}'. Retrying...`);
					else { L(`OCI API error (${e.status} ${e.code}): ${e.message}`); if (adList.length === 1) return; continue; }
				} else if (e instanceof Error && (e.name === "TimeoutError" || e.name === "TypeError" || /connection|timeout|socket/i.test(e.message))) L(`Network hiccup in '${c.region}': ${e.message}. Retrying...`);
				else return L(`Automation engine failure: ${(e as Error).message}`);
			}
			const delay = o.randomize_delay ? Math.floor(o.random_min + Math.random() * (o.random_max - o.random_min + 1)) : o.retry_delay;
			if (o.randomize_delay) L(`Dynamic retry: waiting ${delay}s (randomized ${o.random_min}-${o.random_max}s)`);
			if (await sleep(delay * 1000, signal)) return L("Provisioning loop stopped while waiting.");
		}
		L(`Reached MAX_ATTEMPTS (${env.MAX_ATTEMPTS}).`);
	} catch (e) {
		const m = (e as Error).message;
		L(`Automation engine failure: ${m}`);
		await tg(`&#10060; <b>OCI Provisioner Error</b>\n\n${userLine}${m.slice(0, 200)}\n<b>Time:</b> ${now(o.timezone)}`);
	} finally {
		if (!loop.running || signal.aborted || attempts) L("Provisioning loop ended.");
	}
}
