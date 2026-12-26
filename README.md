# Quest (`quest`)

Unified monorepo for **Quest Studio** (desktop authoring & study app) and **Quest Web** (static bundle compiler, learner SPA, Cloudflare edge/publish workers, and landing site).

## Repository Layout

```text
quest/
├── packages/
│   ├── qst-core/         # Shared Go domain packages (graph, quiz, quizzes, curriculum, practice, workspace)
│   └── qst-ui/           # Shared React 19 + MobX + Tailwind v4 UI, stores, grading engines, styles, Vite plugin
├── apps/
│   ├── studio/           # Quest Studio Wails v2 desktop app (Go backend + React frontend)
│   ├── web-cli/          # qst-web Go CLI (static bundle compiler, local dev server, R2/KV publisher)
│   ├── web-viewer/       # Learner-only web SPA served on *.qstweb.org or standalone exports
│   ├── workers/          # Cloudflare Workers (edge-router, publish-api, shared security/signing helpers)
│   └── site/             # Landing page (qstweb.org)
├── examples/
│   └── intro-graph/      # Sample Quest knowledge graph workspace
├── scripts/
│   └── deploy-viewer.sh  # Builds apps/web-viewer and uploads versioned assets to R2
└── docs/                 # Architecture RFC, design spec, and onboarding catalog
```

## Prerequisites

- **Go** 1.27+
- **Node.js** 22+ and **pnpm** 12+
- **Wails CLI v2** (for `apps/studio`): `go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.1`
- **Linux system libraries** (for `apps/studio`): `libgtk-3-dev` and `libwebkit2gtk-4.1-dev`

## Quickstart

```bash
# Install all TypeScript workspace dependencies
pnpm install

# Run all type checks, unit tests, and Go tests
make check
make test

# Build all frontend bundles and the qst-web CLI
make build
```

### Common Development Workflows

```bash
# Launch Quest Studio desktop app in hot-reload mode
make studio-dev

# Build and preview the sample graph with qst-web
go run ./apps/web-cli/cmd/qst-web dev ./examples/intro-graph

# Run the web viewer or landing site Vite dev servers
pnpm dev:viewer
pnpm dev:site

# Preview or deploy the landing site via Cloudflare Workers Static Assets
make site-preview
make site-deploy

# Deploy a versioned viewer build to Cloudflare R2
./scripts/deploy-viewer.sh v0.5.0
```

### Iterative Web & UI Development (`@qst/ui` + `@qst/web-viewer`)

To iterate on shared UI in `packages/qst-ui` (such as the map, guide viewer, stores, or styles) with instant hot-module replacement in the browser, run two terminals:

1. **Terminal 1 — Serve compiled graph data (`/data/*`)** (defaults to `http://127.0.0.1:4173`):

   ```bash
   go run ./apps/web-cli/cmd/qst-web dev ./examples/intro-graph
   ```

   You can pass any local Quest workspace directory instead of `./examples/intro-graph`. Restart this command if you edit the graph's Markdown or YAML files.

2. **Terminal 2 — Start the Web Viewer Vite dev server** (defaults to `http://localhost:5173`):

   ```bash
   pnpm dev:viewer
   # or: make viewer-dev
   ```

   Vite proxies `/data` requests to `http://127.0.0.1:4173` (override with `QST_DEV_DATA_URL` if you changed `qst-web dev --port`). Because `@qst/ui` exports its TypeScript/CSS sources directly via workspace linking, edits in `packages/qst-ui/` hot-reload automatically with no separate build step.

To preview the production web bundle without Vite, run `pnpm --filter @qst/web-viewer build`; `qst-web dev` will auto-detect `apps/web-viewer/dist` and serve both the viewer and `/data/*` at `http://127.0.0.1:4173`. Shared `packages/qst-ui` changes can also be verified in the desktop app via `make studio-dev`.

## Documentation

- [ATLAS.md](./ATLAS.md) — Codebase map and data flow across packages and apps
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Setup, conventions, and verification checklist
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Static web hosting architecture RFC
- [docs/DESIGN.md](./docs/DESIGN.md) — Web platform design & data contracts
- [docs/LEARNING_CATALOG.md](./docs/LEARNING_CATALOG.md) — Contributor onboarding & learning catalog

## License

Licensed under the [GNU General Public License v3.0](./LICENSE).
