import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { timingSafeEqual } from "node:crypto";
import { compress } from "hono/compress";
import { basicAuth } from "hono/basic-auth";
import { secureHeaders } from "hono/secure-headers";
import { serveStatic } from "hono/bun";
import { existsSync } from "node:fs";
import { env } from "./env";
import { api } from "./routes";
import { OciError } from "./oci/client";

const app = new OpenAPIHono({
	defaultHook: (r, c) => (r.success ? undefined : c.json({ success: false, error: r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "), code: "VALIDATION_FAILED" }, 400)),
});

app.use(secureHeaders({ strictTransportSecurity: "max-age=31536000; includeSubDomains", xFrameOptions: "DENY" }));
app.use(compress());
app.get("/health", (c) => c.json({ status: "ok" }));

if (env.APP_PASSWORD) {
	const pw = Buffer.from(env.APP_PASSWORD);
	const verify = basicAuth({ verifyUser: (_u: string, p: string) => { const b = Buffer.from(p); return b.length === pw.length && timingSafeEqual(b, pw); }, realm: "OCI Provisioner" } as never);
	app.use("/api/*", verify); app.use("/docs", verify); app.use("/reference", verify);
}

app.onError((err, c) => {
	if (err instanceof OciError) return c.json({ success: false, error: err.message, code: err.code }, err.status === 400 || err.status === 409 ? err.status : 502);
	if ("getResponse" in err && typeof err.getResponse === "function") return err.getResponse();
	console.error(err);
	return c.json({ success: false, error: "Internal server error" }, 500);
});

app.route("/", api);

let doc: string | undefined;
app.get("/docs", (c) => {
	doc ??= JSON.stringify(app.getOpenAPI31Document({ openapi: "3.1.0", info: { title: "OCI Provisioner API", version: "2.0.0", description: "Provision Oracle Cloud Always Free instances. Every endpoint speaks JSON." } }));
	return c.body(doc, 200, { "Content-Type": "application/json; charset=UTF-8", "Cache-Control": "public, max-age=300" });
});
app.get("/reference", Scalar({ url: "/docs", pageTitle: "OCI Provisioner API" }));

if (existsSync(env.STATIC_DIR)) {
	app.use("/*", serveStatic({ root: env.STATIC_DIR, onFound: (p, c) => { if (p.includes("/assets/")) c.header("Cache-Control", "public, max-age=31536000, immutable"); } }));
}
app.notFound((c) => c.json({ success: false, error: "Not found" }, 404));

export default app;
