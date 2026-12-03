import { env } from "./env";

const fmt = (tz?: string) => {
	try {
		return new Intl.DateTimeFormat("sv-SE", { timeZone: tz || "UTC", dateStyle: "short", timeStyle: "medium" }).format(new Date());
	} catch {
		return new Intl.DateTimeFormat("sv-SE", { timeZone: "UTC", dateStyle: "short", timeStyle: "medium" }).format(new Date());
	}
};
export const now = fmt;

const MAX_LOGS = 200;
const logs: string[] = [];
let dropped = 0; // monotonic offsets survive the ring buffer trimming
export const telegram = { enabled: false, token: "", chat: "", last: 0, minMs: 3000 };

export async function sendTelegram(token: string, chat: string, text: string): Promise<{ ok: boolean; error?: string }> {
	if (!token || !chat) return { ok: false, error: "Missing bot token or chat ID" };
	try {
		const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML" }), signal: AbortSignal.timeout(10_000) });
		const j = (await r.json()) as { ok?: boolean; description?: string };
		return j.ok ? { ok: true } : { ok: false, error: j.description ?? "Unknown Telegram error" };
	} catch (e) {
		return { ok: false, error: (e as Error).message };
	}
}

export function log(msg: string, tz?: string) {
	const line = `[${fmt(tz)}] ${msg}`;
	if (!env.QUIET) console.log(line);
	logs.push(line);
	if (logs.length > MAX_LOGS) { logs.shift(); dropped++; }
	const t = Date.now();
	if (telegram.enabled && telegram.token && telegram.chat && t - telegram.last >= telegram.minMs) {
		telegram.last = t;
		void sendTelegram(telegram.token, telegram.chat, `<code>${line.slice(0, 4000).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</code>`);
	}
}
export const readLogs = (offset: number) => ({ logs: logs.slice(Math.max(0, offset - dropped)), next_offset: dropped + logs.length });

export const loop = { running: false, shape: null as string | null, abort: new AbortController() };
