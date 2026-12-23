# Contributing to Quest (`quest`)

Thank you for your interest in contributing! This guide covers the monorepo layout, local development setup, and checks to run before opening a pull request.

## Prerequisites

- **Go** 1.27+
- **Node.js** 22+ and **pnpm** 12+
- **Wails CLI v2** (for running `apps/studio`): `go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.1`
- **Linux system libraries** (for `apps/studio`): `libgtk-3-dev` and `libwebkit2gtk-4.1-dev`

## Architecture Overview

- `packages/qst-core/`: Pure Go domain packages (`graph`, `quiz`, `quizzes`, `curriculum`, `practice`, `workspace`) shared by `apps/studio` and `apps/web-cli`.
- `packages/qst-ui/`: Shared React 19 + MobX stores, grading engines, Markdown/MathLive components, design tokens, and Vite MathLive font plugin shared by `apps/studio/frontend` and `apps/web-viewer`.
- `apps/studio/`: Wails v2 desktop application (`main.go`, `app.go`, desktop-only `internal/{audio,desktop,stt,watcher}`, and `frontend/`).
- `apps/web-cli/`: Go CLI (`qst-web`) for static bundle compilation, local preview (`dev`), standalone export, and Cloudflare publishing.
- `apps/web-viewer/`: Learner-only web SPA (`@qst/web-viewer`).
- `apps/workers/`: Cloudflare Workers (`edge-router`, `publish-api`, and `shared/`).
- `apps/site/`: Public landing site (`@qst/site`).
- `examples/intro-graph/`: Sample Quest knowledge graph for local testing.

## Running Checks Locally

Install dependencies once from the repo root:

```bash
pnpm install
```

Run the full check, test, and build suites:

```bash
# TypeScript type checks + Go vet (pure-Go and studio)
make check

# All TypeScript/Vitest/Node tests + all Go tests
make test

# Production builds (all frontends + qst-web CLI)
make build
```

Or run individual subsets directly:

```bash
# Pure-Go packages and CLI (no WebKit/CGo needed)
go test -v -count=1 ./packages/... ./apps/web-cli/...

# Studio Go tests (Linux requires -tags webkit2_41 and non-empty apps/studio/frontend/dist)
make test-go-studio

# TypeScript workspace checks and tests
pnpm check && pnpm test && pnpm build
```

To run the desktop app with live reload:

```bash
make studio-dev
```

## Git Hooks & Commit Conventions

This repository uses Conventional Commits enforced by `.githooks/commit-msg`. Enable the repo hooks once:

```bash
git config core.hooksPath .githooks
```

## Pull Request Guidelines

1. Keep shared domain logic in `packages/qst-core/` (Go) or `packages/qst-ui/src/stores/` (TypeScript) so both Studio and Web stay consistent and unit-testable.
2. Keep desktop-only Go helpers (OS dialogs, recents, `xdg-open`, audio/STT, file watcher) in `apps/studio/internal/`.
3. Add or update unit tests when changing parsing, validation, bundling, persistence, or grading behavior.
4. Ensure `make check`, `make test`, and `make build` pass cleanly before submitting.
