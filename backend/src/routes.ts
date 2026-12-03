import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import * as ops from "./oci/ops";
import { OciError, type OciCreds } from "./oci/client";
import { body, Creds, errors, Image, ok, res, Rule, Shape, Subnet, Usage, Vnic, Instance } from "./schemas";
import { startLoop } from "./provision";
import { log, loop, now, readLogs, sendTelegram, telegram } from "./state";
import { env } from "./env";

type C = z.infer<typeof Creds>;
const creds = (b: C): OciCreds => ({ user: b.user, fingerprint: b.fingerprint, tenancy: b.tenancy, region: b.region, privateKey: b.private_key });
const T = ["OCI"];
const post = <S extends z.ZodTypeAny, R extends z.ZodTypeAny>(path: string, summary: string, req: S, ok200: R, tags = T) =>
	createRoute({ method: "post", path, summary, tags, request: { body: body(req) }, responses: { 200: res(ok200, "OK"), ...errors } });

export const api = new OpenAPIHono();
export const instanceRoutes = [] as const;

// Each handler returns the success payload; failures bubble to the shared error handler (see app.ts).
const add = <S extends z.ZodTypeAny, R extends z.ZodTypeAny>(path: string, summary: string, req: S, resp: R, fn: (b: z.infer<S>) => Promise<z.infer<R> extends { success: true } ? Omit<z.infer<R>, "success"> : never>, tags = T) =>
	api.openapi(post(path, summary, req, resp, tags), (async (c: any) => c.json({ success: true, ...(await fn(c.req.valid("json"))) }, 200)) as any);

const withCreds = <T extends z.ZodRawShape>(shape: T) => Creds.extend(shape);
const Ocid = z.string().min(1);

add("/api/free-tier-status", "Free tier quota usage", Creds, ok({ usage: Usage }), async (b) => ({ usage: await ops.freeTierUsage(creds(b)) }));
add("/api/list-images", "List OS images", withCreds({ shape: z.string().optional(), all_os_mode: z.boolean().default(false) }), ok({ images: z.array(Image) }), async (b) => ({ images: await ops.listImages(creds(b), b.shape, b.all_os_mode) }));
add("/api/list-subnets", "List subnets", Creds, ok({ subnets: z.array(Subnet) }), async (b) => ({ subnets: await ops.listSubnets(creds(b)) }));
add("/api/list-shapes", "List compute shapes", Creds, ok({ shapes: z.array(Shape), ad_count: z.number() }), async (b) => ops.listShapes(creds(b)));
add("/api/list-vnics", "List VNICs", withCreds({ subnet_id: z.string().optional() }), ok({ vnics: z.array(Vnic), vcns: z.array(z.object({ id: z.string(), name: z.string() })) }), async (b) => ops.listVnics(creds(b), b.subnet_id || undefined));
add("/api/list-instances", "List instances", Creds, ok({ instances: z.array(Instance) }), async (b) => ({ instances: await ops.listInstances(creds(b)) }), ["Instances"]);
add("/api/create-subnet", "Create VCN, gateway and subnet if missing", withCreds({ vcn_cidr: z.string().default("10.0.0.0/16"), subnet_cidr: z.string().default("10.0.0.0/24"), subnet_name: z.string().default("provisioner-subnet"), vcn_name: z.string().default("provisioner-vcn") }),
	ok({ created: z.boolean(), message: z.string(), subnet: Subnet }), async (b) => ops.createSubnet(creds(b), b, (m) => log(m, b.timezone)));
add("/api/open-firewall", "Open ports on a subnet's NSG or security list", withCreds({ subnet_id: Ocid, ports: z.string().default("all"), cidr: z.string().default("0.0.0.0/0"), direction: z.enum(["ingress", "egress", "both"]).default("ingress") }),
	ok({ method: z.enum(["NSG", "SecurityList"]), rules_added: z.number(), ports: z.string(), cidr: z.string(), direction: z.string(), already_open: z.boolean().optional(), ports_added: z.array(z.string()).optional(), nsg_id: z.string().optional(), sec_list_id: z.string().optional() }), async (b) => (await ops.openFirewall(creds(b), b)) as never, ["Network"]);
add("/api/scan-security-rules", "Scan security rules of a subnet", withCreds({ subnet_id: Ocid }), ok({ rules: z.array(Rule), nsg_count: z.number(), sec_list_count: z.number() }), async (b) => (await ops.scanRules(creds(b), b.subnet_id)) as never, ["Network"]);
add("/api/test-launch", "Dry-run validation of a launch configuration", withCreds({ image_id: z.string().optional(), shape: z.string().optional(), subnet_id: z.string().optional(), boot_volume_gb: z.number().int().default(50), ocpus: z.number().default(2), memory: z.number().default(12) }),
	ok({ debug: z.record(z.string(), z.unknown()) }), async (b) => ({ debug: await ops.testLaunch(creds(b), b) }), ["Provisioning"]);
add("/api/reboot-instance", "Reboot (RESET) an instance", withCreds({ instance_id: Ocid }), ok({ message: z.string() }), async (b) => {
	const c = creds(b), name = await ops.instanceName(c, b.instance_id);
	await ops.reboot(c, b.instance_id); log(`Instance '${name}' (${b.instance_id.slice(0, 20)}...) reboot initiated.`, b.timezone);
	return { message: `Instance '${name}' reboot initiated` };
}, ["Instances"]);
add("/api/delete-instance", "Terminate an instance", withCreds({ instance_id: Ocid }), ok({ message: z.string() }), async (b) => {
	const c = creds(b), name = await ops.instanceName(c, b.instance_id);
	await ops.terminate(c, b.instance_id); log(`Instance '${name}' (${b.instance_id.slice(0, 20)}...) termination initiated.`, b.timezone);
	return { message: `Instance '${name}' termination initiated` };
}, ["Instances"]);
add("/api/delete-all-instances", "Terminate every instance", withCreds({ confirm: z.literal(true).openapi({ description: "Must be true; guards against accidental calls" }) }), ok({ message: z.string(), deleted: z.number(), failed: z.array(z.object({ name: z.string(), error: z.string() })) }), async (b) => {
	const c = creds(b), list = await ops.listInstances(c);
	const results = await Promise.allSettled(list.map((i) => ops.terminate(c, i.id).then(() => log(`Terminating '${i.name}' (${i.id.slice(0, 20)}...)`, b.timezone))));
	const failed = results.flatMap((r, i) => (r.status === "rejected" ? [{ name: list[i]!.name, error: (r.reason as Error).message }] : []));
	return { message: `Initiated termination for ${list.length - failed.length} instance(s)`, deleted: list.length - failed.length, failed };
}, ["Instances"]);

const LaunchBody = withCreds({
	shape: z.string().min(1), image_id: Ocid, ssh_key: z.string().min(1), display_name: z.string().default("AlwaysFree-Bot"), subnet_id: z.string().optional(),
	boot_volume_gb: z.number().int().default(50), ocpus: z.number().default(2), memory: z.number().default(12), ad_preference: z.string().optional(),
	retry_delay: z.number().int().default(60).transform((n) => Math.max(10, n)), randomize_delay: z.boolean().default(false), random_min: z.number().int().default(25), random_max: z.number().int().default(60),
	telegram_bot_token: z.string().optional(), telegram_chat_id: z.string().optional(), telegram_live_log: z.boolean().default(false),
}).refine((b) => b.random_min <= b.random_max, { message: "random_min must be <= random_max", path: ["random_min"] });

api.openapi(createRoute({ method: "post", path: "/api/auto-launch-loop", summary: "Start the provisioning loop", tags: ["Provisioning"], request: { body: body(LaunchBody) }, responses: { 200: res(ok({ message: z.string() }), "Started"), ...errors } }), (async (c: any) => {
	const b = c.req.valid("json") as z.infer<typeof LaunchBody>;
	if (b.telegram_live_log && (!b.telegram_bot_token || !b.telegram_chat_id)) throw new OciError(400, "TelegramConfig", "Telegram live log enabled but bot token or chat ID is missing");
	if (loop.running) throw new OciError(409, "AlreadyRunning", loop.shape && loop.shape !== b.shape ? `A provisioning loop is already running for shape '${loop.shape}'. Stop it first.` : "A provisioning loop is already running.");
	Object.assign(telegram, { enabled: b.telegram_live_log, token: b.telegram_live_log ? b.telegram_bot_token : "", chat: b.telegram_live_log ? b.telegram_chat_id : "", last: 0 });
	startLoop(creds(b), { ...b, display_name: b.display_name });
	return c.json({ success: true as const, message: "Provisioning loop started." + (b.telegram_live_log ? " Live Telegram logging enabled." : "") }, 200);
}) as never);
api.openapi(createRoute({ method: "post", path: "/api/stop-loop", summary: "Stop the provisioning loop", tags: ["Provisioning"], responses: { 200: res(ok({ message: z.string() }), "OK") } }), (c) => {
	loop.abort.abort(); telegram.enabled = false;
	return c.json({ success: true as const, message: "Stop signal sent." }, 200);
});
api.openapi(createRoute({ method: "get", path: "/api/status", summary: "Provisioning loop status", tags: ["Provisioning"], responses: { 200: res(ok({ running: z.boolean(), shape: z.string().nullable() }), "OK") } }), (c) => c.json({ success: true as const, running: loop.running, shape: loop.shape }, 200));
api.openapi(createRoute({ method: "get", path: "/api/logs", summary: "Live log lines since offset", tags: ["Provisioning"], request: { query: z.object({ offset: z.coerce.number().int().min(0).default(0) }) }, responses: { 200: res(z.object({ logs: z.array(z.string()), next_offset: z.number() }), "OK") } }), (c) => c.json(readLogs(c.req.valid("query").offset), 200));

api.openapi(post("/api/test-telegram", "Send a Telegram test message", z.object({ bot_token: z.string().min(1), chat_id: z.string().min(1), timezone: z.string().optional() }), ok({ message: z.string() }), ["Telegram"]), async (c) => {
	const b = c.req.valid("json");
	const r = await sendTelegram(b.bot_token, b.chat_id, `&#9989; <b>OCI Instance loop Connected</b>\n\n<b>Time:</b> ${now(b.timezone)}`);
	if (!r.ok) throw new OciError(502, "TelegramError", r.error ?? "Telegram error");
	return c.json({ success: true as const, message: "Test message sent successfully" }, 200);
});
api.openapi(post("/api/send-telegram", "Send a Telegram message", z.object({ bot_token: z.string().min(1), chat_id: z.string().min(1), message: z.string().min(1).max(4096) }), ok({ message: z.string() }), ["Telegram"]), async (c) => {
	const b = c.req.valid("json");
	const r = await sendTelegram(b.bot_token, b.chat_id, b.message);
	if (!r.ok) throw new OciError(502, "TelegramError", r.error ?? "Telegram error");
	return c.json({ success: true as const, message: "Sent" }, 200);
});
void env; void OciError;
