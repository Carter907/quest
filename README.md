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

# Deploy a versioned viewer build to Cloudflare R2
./scripts/deploy-viewer.sh v0.5.0
```

## Documentation

- [ATLAS.md](./ATLAS.md) — Codebase map and data flow across packages and apps
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Setup, conventions, and verification checklist
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Static web hosting architecture RFC
- [docs/DESIGN.md](./docs/DESIGN.md) — Web platform design & data contracts
- [docs/LEARNING_CATALOG.md](./docs/LEARNING_CATALOG.md) — Contributor onboarding & learning catalog

## License

Licensed under the [GNU General Public License v3.0](./LICENSE).
