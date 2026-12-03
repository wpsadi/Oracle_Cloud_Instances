import { createHash, createSign } from "node:crypto";

export type OciCreds = { user: string; fingerprint: string; tenancy: string; region: string; privateKey: string };
export class OciError extends Error {
	constructor(public status: number, public code: string, message: string) {
		super(message);
	}
}

const API = "20160918";
const HOSTS = { iaas: "iaas", identity: "identity" } as const;
export type Service = keyof typeof HOSTS;

/** Normalises keys pasted with literal "\n" or collapsed whitespace. */
const normaliseKey = (k: string) => {
	const t = k.replace(/\\n/g, "\n").trim();
	if (t.includes("\n")) return t;
	const m = t.match(/^(-----BEGIN [A-Z ]+-----)\s*(.*?)\s*(-----END [A-Z ]+-----)$/s);
	return m ? `${m[1]}\n${m[2]!.replace(/\s+/g, "").match(/.{1,64}/g)!.join("\n")}\n${m[3]}` : t;
};

export async function call<T = unknown>(
	creds: OciCreds,
	service: Service,
	method: "GET" | "POST" | "PUT" | "DELETE",
	path: string,
	opts: { query?: Record<string, string | undefined>; body?: unknown } = {},
): Promise<T> {
	const host = `${HOSTS[service]}.${creds.region}.oraclecloud.com`;
	const qs = new URLSearchParams();
	for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== "") qs.set(k, v);
	const target = `/${API}${path}${qs.size ? `?${qs}` : ""}`;
	const date = new Date().toUTCString();
	const headers: Record<string, string> = { host, date };
	const signed = ["(request-target)", "host", "date"];
	let payload: string | undefined;
	if (method === "POST" || method === "PUT") {
		payload = JSON.stringify(opts.body ?? {});
		headers["content-type"] = "application/json";
		headers["content-length"] = String(Buffer.byteLength(payload));
		headers["x-content-sha256"] = createHash("sha256").update(payload).digest("base64");
		signed.push("content-length", "content-type", "x-content-sha256");
	}
	const text = signed.map((h) => (h === "(request-target)" ? `(request-target): ${method.toLowerCase()} ${target}` : `${h}: ${headers[h]}`)).join("\n");
	let signature: string;
	try {
		signature = createSign("RSA-SHA256").update(text).sign(normaliseKey(creds.privateKey), "base64");
	} catch {
		throw new OciError(400, "InvalidPrivateKey", "Private key could not be parsed (expected PEM)");
	}
	headers.authorization = `Signature version="1",keyId="${creds.tenancy}/${creds.user}/${creds.fingerprint}",algorithm="rsa-sha256",headers="${signed.join(" ")}",signature="${signature}"`;
	const res = await fetch(`https://${host}${target}`, { method, headers, body: payload, signal: AbortSignal.timeout(30_000) });
	const raw = await res.text();
	const data = raw ? JSON.parse(raw) : undefined;
	if (!res.ok) throw new OciError(res.status, data?.code ?? "Error", data?.message ?? res.statusText);
	return data as T;
}

/** Follows opc-next-page-less list endpoints via `limit`; OCI lists here are small. */
export const list = <T>(c: OciCreds, s: Service, path: string, query: Record<string, string | undefined> = {}) =>
	call<T[]>(c, s, "GET", path, { query: { limit: "1000", ...query } });
