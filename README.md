# OCI Provisioner

Grab Oracle Cloud **Always Free** capacity (A1 ARM / E2 Micro) by retrying launches across availability domains, with a modular React UI and a JSON/OpenAPI API.

- **Backend** — Bun + Hono + `@hono/zod-openapi`. OCI is called through its REST API with request signing built on `node:crypto` (no OCI SDK, so the binary stays small). Every endpoint returns JSON; spec at `/docs`, interactive reference at `/reference`.
- **Frontend** — Vite + React + Tailwind + shadcn/ui, one feature module per panel.
- **Image** — Bun-compiled single binary on distroless, published to GHCR by GitHub Actions.

## Run

```bash
docker run -p 3000:3000 -e APP_PASSWORD=change-me ghcr.io/sarakmacbook/oracle_cloud_instances:latest
```

Open http://localhost:3000 (Basic Auth: any username, password = `APP_PASSWORD`).

| Variable | Default | |
|---|---|---|
| `APP_PASSWORD` | – | Basic Auth password for `/api`, `/docs`. **Unset = no auth.** |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | |
| `MAX_ATTEMPTS` | `100` | Launch attempts per loop |

## Develop

```bash
cd backend  && bun install && bun run dev      # :3000
cd frontend && bun install && bun run dev      # :5173, proxies /api to :3000
```

## API

`POST` with OCI credentials (`user, fingerprint, tenancy, region, private_key`) in the JSON body: `/api/free-tier-status`, `/api/list-images`, `/api/list-subnets`, `/api/list-shapes`, `/api/list-vnics`, `/api/list-instances`, `/api/create-subnet`, `/api/open-firewall`, `/api/scan-security-rules`, `/api/test-launch`, `/api/reboot-instance`, `/api/delete-instance`, `/api/delete-all-instances` (needs `"confirm": true`), `/api/auto-launch-loop`, `/api/stop-loop`, `/api/test-telegram`, `/api/send-telegram`; `GET /api/status`, `/api/logs?offset=`, `/health`.

Errors are `{ "success": false, "error": "...", "code": "..." }` with 400 (validation), 409 (loop already running), 502 (OCI/Telegram failure).
