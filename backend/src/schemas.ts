import { z } from "@hono/zod-openapi";

export const Creds = z.object({
	user: z.string().min(1).openapi({ example: "ocid1.user.oc1..aaaa" }),
	fingerprint: z.string().min(1).openapi({ example: "aa:bb:cc:..." }),
	tenancy: z.string().min(1).openapi({ example: "ocid1.tenancy.oc1..aaaa" }),
	region: z.string().regex(/^[a-z0-9-]+$/).openapi({ example: "ap-mumbai-1" }),
	private_key: z.string().min(1).openapi({ description: "PEM private key" }),
	timezone: z.string().optional().openapi({ example: "Asia/Phnom_Penh" }),
});

export const ErrorBody = z.object({ success: z.literal(false), error: z.string(), code: z.string().optional() }).openapi("Error");

export const ok = <T extends z.ZodRawShape>(shape: T) => z.object({ success: z.literal(true), ...shape });
export const body = <T extends z.ZodTypeAny>(schema: T) => ({ required: true, content: { "application/json": { schema } } });
export const res = (schema: z.ZodTypeAny, description: string) => ({ description, content: { "application/json": { schema } } });
export const errors = { 400: res(ErrorBody, "Invalid request"), 401: res(ErrorBody, "Unauthorized"), 409: res(ErrorBody, "Conflict"), 502: res(ErrorBody, "OCI request failed") } as const;

export const Instance = z.object({ id: z.string(), name: z.string(), shape: z.string(), state: z.string(), ocpus: z.number().nullable(), memory: z.number().nullable(), public_ip: z.string().nullable(), time_created: z.string().nullable(), availability_domain: z.string() }).openapi("Instance");
export const Subnet = z.object({ id: z.string(), name: z.string(), cidr: z.string(), vcn_name: z.string(), vcn_id: z.string(), ad: z.string(), public: z.boolean(), dns: z.string() }).openapi("Subnet");
export const Image = z.object({ id: z.string(), name: z.string(), version: z.string(), os: z.string(), os_version: z.string() }).openapi("Image");
export const Shape = z.object({ name: z.string(), ocpus: z.number().nullable(), memory: z.number().nullable(), processor: z.string().nullable(), is_flex: z.boolean(), is_burstable: z.boolean(), max_vnic_attachment: z.number().nullable(), ads: z.array(z.string()) }).openapi("Shape");
export const Vnic = z.object({ id: z.string(), display_name: z.string(), private_ip: z.string().nullable(), public_ip: z.string(), subnet_id: z.string(), subnet_name: z.string(), vcn_id: z.string(), vcn_name: z.string(), lifecycle_state: z.string(), is_primary: z.boolean(), instance_id: z.string(), instance_name: z.string() }).openapi("Vnic");
export const Rule = z.object({ type: z.enum(["NSG", "SecurityList"]), direction: z.string(), protocol: z.string(), source: z.string(), destination: z.string(), port_range: z.string().nullable(), description: z.string() }).openapi("SecurityRule");
export const Usage = z.object({
	storage: z.object({ used_gb: z.number(), limit_gb: z.number(), remaining_gb: z.number(), percent: z.number() }),
	micro: z.object({ used: z.number(), limit: z.number(), remaining: z.number(), percent: z.number() }),
	arm: z.object({ used_ocpus: z.number(), limit_ocpus: z.number(), remaining_ocpus: z.number(), used_memory_gb: z.number(), limit_memory_gb: z.number(), remaining_memory_gb: z.number(), ocpu_percent: z.number(), memory_percent: z.number(), instances: z.array(z.object({ name: z.string(), ocpus: z.number(), memory: z.number(), state: z.string() })) }),
	all_instances: z.array(Instance),
}).openapi("FreeTierUsage");
