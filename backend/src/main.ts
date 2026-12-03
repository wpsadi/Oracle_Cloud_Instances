import app from "./app";
import { env } from "./env";

// The distroless image has no shell or curl; `server healthcheck` serves Docker's HEALTHCHECK.
if (process.argv.includes("healthcheck")) {
	const ok = await fetch(`http://127.0.0.1:${env.PORT}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
	process.exit(ok ? 0 : 1);
}
if (!env.APP_PASSWORD) console.warn("WARNING: APP_PASSWORD not set. Running WITHOUT authentication.");
export default { port: env.PORT, hostname: env.HOST, fetch: app.fetch, idleTimeout: 60 };
