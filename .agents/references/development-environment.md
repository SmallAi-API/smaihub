# Local development environment

All paths and commands below are relative to the repository root. The remote debug proxy uses production data and requires authorization. It does not establish acceptance.

### Starting the Dev Environment

```bash
# SPA dev mode (frontend only, proxies API to localhost:3010)
bun run dev:spa

# Full-stack dev (Hono server + Vite SPA concurrently)
bun run dev

# Standalone Hono backend service
pnpm --filter @lobechat/server dev
```

The file-parse worker is a prebuilt file the server starts by absolute path. `bun run dev` builds it before starting (`bun run build:file-parse-worker`); the standalone `pnpm --filter @lobechat/server dev` does not, so build it from the repo root first. Both run the server from the repo root, where it finds `public/` and `dist/file-parse-worker/`.

After `dev:spa` starts, the terminal prints a **Debug Proxy** URL:

```plaintext
Debug Proxy: https://app.lobehub.com/_dangerous_local_dev_proxy?debug-host=http%3A%2F%2Flocalhost%3A9876
```

Open this URL to develop locally against the production backend (app.lobehub.com). The proxy page loads your local Vite dev server's SPA into the online environment, enabling HMR with real server config.

This proxy is a **development convenience, not a verification surface**: it runs your local frontend against production's backend, origin, and data. Acceptance must exercise the delivered branch in an environment that runs it — for which surface to use, see `.agents/acceptance/PROJECT.md` §4.
