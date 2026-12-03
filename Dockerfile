# syntax=docker/dockerfile:1
ARG BUN_VERSION=1.4.5

# --- frontend: Vite + shadcn static bundle ---
FROM oven/bun:${BUN_VERSION} AS web
WORKDIR /web
COPY frontend/package.json frontend/bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile
COPY frontend ./
RUN bunx vite build

# --- backend: one self-contained binary (Bun runtime + code + deps) ---
FROM oven/bun:${BUN_VERSION} AS api
WORKDIR /api
COPY backend/package.json backend/bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --production
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN bun build --compile --minify --target=bun-linux-x64 ./src/main.ts --outfile /server

# --- release: distroless (glibc + CA certs, no shell, nonroot) ---
FROM gcr.io/distroless/cc-debian12:nonroot
WORKDIR /app
COPY --from=api /server /app/server
COPY --from=web /web/dist /app/public
ENV PORT=3000 HOST=0.0.0.0 STATIC_DIR=/app/public QUIET=true
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD ["/app/server", "healthcheck"]
USER nonroot
ENTRYPOINT ["/app/server"]
