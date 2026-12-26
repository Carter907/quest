# Quest (`quest`) Codebase Atlas

A quick-reference map for navigating, reading, and modifying the consolidated `quest` monorepo (Quest Studio desktop app + Quest Web static publishing platform).

---

## 1. Mental Model & Workspace Architecture

The monorepo shares domain logic across a single root Go module (`github.com/Carter907/quest`) and a `pnpm` TypeScript workspace:

```text
  packages/qst-core (Go)               packages/qst-ui (React 19 + MobX + Tailwind v4)
   ├── graph, quiz, quizzes             ├── models, backend context, storage, markdown
   ├── curriculum, practice             ├── stores/* (Layout, Practice, Quiz, Curriculum, grading)
   └── workspace (cascades)             ├── components/* (Guide, Practice, Quizzes, Curriculums)
         ▲          ▲                   └── styles/* + vite/mathliveFontsPlugin.mjs
         │          │                         ▲                    ▲
         │          │                         │                    │
  apps/studio (Wails v2)        apps/web-cli (qst-web)      apps/web-viewer (SPA)
   ├── main.go, app.go           ├── cmd/qst-web             └── StaticWebBackend + router
   ├── internal/{audio,desktop,  └── internal/{bundle,
   │    stt,watcher}                  devserver,publish}    apps/workers (Cloudflare)
   └── frontend/ (WailsBackend                               ├── edge-router (*.qstweb.org)
        + Studio authoring UI)                               ├── publish-api (api.*)
                                                             └── shared/ (CSP, SigV4, crypto)
                                                            apps/site (qstweb.org landing)
```

Workspace files on disk (for any Quest knowledge graph):
- `manifest.yaml` / `qst.yaml` / `quest.yaml` — graph title, scopes, adherences, rules, tours
- `**/*.md` — guides (YAML frontmatter + Markdown body)
- `items.yaml` — guide-linked practice questions
- `quizzes/*.yaml` — standalone quizzes
- `curriculums/*.yaml` — study tracks / units
- `.materials/` and `.references/` — allowlisted local study materials
- `.practice_history.json` — desktop practice attempts, quiz scores, curriculum checkmarks

---

## 2. Shared Packages (`packages/`)

### Go Domain Core (`packages/qst-core/`)
| Path | Role |
|---|---|
| `packages/qst-core/graph/graph.go` | Loads manifest + scans `.md` guides tolerantly (`LoadFull`) or strictly (`LoadFullStrict` for `web-cli`), builds topological learning paths. |
| `packages/qst-core/graph/validate.go` | All `qst` graph validation rules (scopes, adherences, segments, coverage, cycles, orphans, tours) + `filterBlockingErrors`. |
| `packages/qst-core/graph/segments.go` | Port of the `qst` CLI segment resolver (lines, ranges, `## headings`, `@markers`). Its twin is `packages/qst-ui/src/stores/segments.ts`; both run `testdata/segments.json`. |
| `packages/qst-core/graph/questions.go` | Warns about `items.yaml` questions whose segment does not resolve. |
| `packages/qst-core/graph/mutate.go` | Guide mutations: `CreateGuide`, `SaveGuide`, `MoveGuide`, `PlanRename`/`ExecuteRename`, `PlanDelete`/`ExecuteDelete`. |
| `packages/qst-core/graph/manifest.go` | `CreateWorkspace`, `UpdateManifest` (strict), and `writeFileAtomic`. |
| `packages/qst-core/graph/stats.go` | Computes scope distribution, edge counts, and max graph depths. |
| `packages/qst-core/workspace/cascade.go` | Cross-workspace impact previews and atomic rename/delete cascades across guides, `items.yaml`, `curriculums/`, and `.practice_history.json`. |
| `packages/qst-core/quiz/quiz.go` | Parses/writes `items.yaml`, filters practice decks, cascades guide renames/deletes. |
| `packages/qst-core/quizzes/quizzes.go` | Loads standalone quizzes from `quizzes/*.yaml`. |
| `packages/qst-core/curriculum/curriculum.go` | Loads `curriculums/*.yaml` and resolves static track/unit definitions (progress rollups are hydrated client-side in `@qst/ui`). |
| `packages/qst-core/curriculum/mutate.go` | Atomic curriculum CRUD & lifecycle mutations (`Create`, `Save`, `Rename`, `Move`, `Duplicate`, `Delete`). |
| `packages/qst-core/curriculum/cascade.go` | Finds and updates guide references inside curriculum files on rename. |
| `packages/qst-core/curriculum/materials.go` | Symlink-safe `.materials/` & `.references/` path containment (`ValidateMaterialPath`, `ValidateMaterialPathWithExts`). |
| `packages/qst-core/practice/practice.go` | Reads/writes `.practice_history.json` (attempts, quiz runs, curriculum checkboxes). |

### Shared UI Package (`packages/qst-ui/`, `@qst/ui`)
| Path | Role |
|---|---|
| `packages/qst-ui/src/models.ts` | Shared TypeScript DTO contracts matching `qst-core` and compiled web bundles. |
| `packages/qst-ui/src/backend.tsx` | `QstBackend`, `QstAppState`, and `QstProvider` React context bridging Studio (`WailsBackend`) and Web Viewer (`StaticWebBackend`). |
| `packages/qst-ui/src/storage.ts` | Shared `localStorage` preference keys, progress persistence, and JSON backup/restore helpers. |
| `packages/qst-ui/src/markdown.ts` & `mermaidRenderer.ts` | Markdown + KaTeX line-indexed block renderer and Mermaid diagram renderer. |
| `packages/qst-ui/src/styles/` | Design tokens (`tokens.css` — `@theme` dark/light palettes, `--hljs-*`, `--metro-*`, MathLive keyboard), `base.css`, `primitives.css`, `prose.css`, `highlight.css`, `integrations.css`. |
| `packages/qst-ui/src/themeTokens.ts` | Runtime `readCssToken()` helper for JS-only renderers (e.g. Mermaid). |
| `packages/qst-ui/src/stores/` | Subclassable MobX stores (`LayoutStore`, `PracticeStore`, `QuizStore`, `CurriculumStore`) plus pure helpers & Vitest suites (`curriculumProgress`, `curriculumHelpers`, `curriculumTree`, `guideTree`, `quizTree`, `graphAlgo`, `metroMapLayout`, `sessionRunner`, `practiceGrading`, `numericGrading`, `mathGrading`, `spellingGrading`, `panelWidths`, `segments`). |
| `packages/qst-ui/src/components/` | Shared learner components (`layout/`, `guide/`, `practice/`, `quizzes/`, `curriculums/`, `shared/MarkdownView.tsx`). |
| `packages/qst-ui/vite/mathliveFontsPlugin.mjs` | Shared parameterized Vite plugin resolving `mathlive` fonts from `@qst/ui` for offline/static builds. |

---

## 3. Applications (`apps/`)

### Quest Studio Desktop App (`apps/studio/`)
- **Go backend**:
  - `apps/studio/main.go` — Wails app bootstrap, window options, embedded `frontend/dist`.
  - `apps/studio/app.go` — Thin RPC surface exposed to JS/TS + DTO type aliases.
  - `apps/studio/internal/desktop/desktop.go` — OS-specific recent workspaces (`recents.json`) and `OpenMaterial` launcher.
  - `apps/studio/internal/watcher/watcher.go` — `fsnotify` workspace watcher with 250ms debounce and self-write suppression.
  - `apps/studio/internal/audio/recorder.go` & `internal/stt/whisper.go` — Offline microphone capture and Whisper speech-to-text dictation.
- **React frontend (`apps/studio/frontend/`, `@qst/studio-frontend`)**:
  - `src/state.ts` — Root MobX coordinator composing `StudioLayoutStore`, `EditorStore`, `BuilderStore`, `PracticeStore`, `QuizStore`, and `StudioCurriculumStore`.
  - `src/backend/wailsBackend.ts` — `QstBackend` adapter calling Wails RPCs.
  - `src/components/` — Authoring extensions (`GuideEditor`, `QuestionBuilder`, `GraphHealthDrawer`, `WorkspaceSettingsModal`, `CurriculumUnitEditor`, lifecycle modals, `EssayDictationSlot`).
  - `wailsjs/` — **Auto-generated** Wails JS/TS bindings (`make studio-bindings`). Do not hand-edit.

### Quest Web CLI (`apps/web-cli/`)
- `apps/web-cli/cmd/qst-web/main.go` — CLI entrypoint (`build`, `dev`, `inspect`, `publish`, `list`, `rollback`, `status`, `settings`, `delete`).
- `apps/web-cli/internal/bundle/` — Strict split-JSON + media compiler, web-safe DTO projection (strips local paths/`raw_content`/`modified_at`), deterministic `release_hash`, symlink-safe material bundling, refusal of guides, YAML files and manifests that link outside the workspace, and `--standalone` exporter.
- `apps/web-cli/internal/devserver/` — Local HTTP preview server serving `/data/*` and built `apps/web-viewer/dist`.
- `apps/web-cli/internal/publish/` — Publish API client, presigned R2 uploader, and local `published.json` registry.

### Quest Web Viewer (`apps/web-viewer/`, `@qst/web-viewer`)
- `src/state.ts` & `src/backend/staticWebBackend.ts` — Learner-only MobX coordinator backed by `FetchDataProvider` (`/data/*`) and `localStorage`.
- `src/router.ts` — Client-side History API routing (`/guide/:id`, `/quizzes/:id`, `/curriculums/:id`, `?lines=`).
- `public/assets/theme-init.js` — External anti-FOUC theme initializer compatible with strict `script-src 'self'` CSP.

### Cloudflare Workers (`apps/workers/`, `@qst/workers`) & Landing Site (`apps/site/`, `@qst/site`)
- `apps/workers/edge-router/` — Serves `*.qstweb.org`, composes versioned viewer shell + per-graph R2 data releases, enforces CSP and anti-enumeration 404s.
- `apps/workers/publish-api/` — Authenticated control plane for presigned R2 uploads, atomic KV pointer swaps, rollback, and scheduled GC.
- `apps/workers/shared/` — Shared KV/API schemas, CSP header builder, SigV4 presigner, and crypto/path validation helpers.
- `apps/site/` — Standalone Vite landing page deployed via Cloudflare Workers with Static Assets (`wrangler.toml`).

---

## 4. How to Make Common Changes

- **Change shared styling or UI primitives**: Edit `packages/qst-ui/src/styles/tokens.css` or `primitives.css` (never hardcode hex colors or raw Tailwind palette classes in TS/TSX; use `var(--color-*)` or `readCssToken()`). Keep studio-only CodeMirror editor tokens in `apps/studio/frontend/src/style.css`.
- **Add/modify shared frontend logic or components**: Put it in `packages/qst-ui/src/stores/` or `packages/qst-ui/src/components/` with a matching `*.test.ts`. Base stores meant for subclassing (`LayoutStore`, `CurriculumStore`) must use explicit `makeObservable` rather than `makeAutoObservable`.
- **Add or change a Go backend method for Studio**:
  1. Implement & unit-test shared domain logic in `packages/qst-core/<domain>/` (or desktop-only helpers in `apps/studio/internal/`).
  2. Expose it on `App` in `apps/studio/app.go`.
  3. Regenerate bindings with `make studio-bindings` (or `make studio-dev`).
  4. Wire it in `apps/studio/frontend/src/backend/wailsBackend.ts` or `src/state.ts`.

---

## 5. Monorepo Guardrails & Evolution Triggers

Because `quest` houses both desktop (`apps/studio`) and web (`apps/web-cli`, `apps/web-viewer`, `apps/workers`, `apps/site`) surfaces over shared packages, passing monorepo CI alone is not enough to prevent subtle cross-boundary regressions. Follow these invariants and revisit the evolution triggers when their conditions are met.

### Active Invariants

1. **Treat Wire Schemas as Versioned Contracts (Decoupled Deploy Cadences)**
   - `apps/studio` (desktop binaries), `apps/web-cli` (bundle compiler), `apps/web-viewer` (versioned R2 assets), and `apps/workers` (live Cloudflare Workers) deploy on independent schedules.
   - Changing a JSON field in `packages/qst-core` and `packages/qst-ui` in the same PR will pass CI even if it breaks already-published R2 bundles or older pinned viewer versions.
   - Treat `BundleManifest` (`schema_version`), compiled bundle JSON (`guides/*.json`, `items.json`, `curriculums/*.json`), and `apps/workers` Publish API / KV pointer schemas as versioned contracts: prefer additive fields with safe defaults, and bump `schema_version` for breaking changes.

2. **Enforce Strict Desktop vs. Web Package Boundaries**
   - Keep `packages/qst-ui` learner-first and extensible via narrow slots (`extraTabs`, `detailsOverride`, `renderEssayDictationSlot`) rather than leaking Studio authoring flags/editors into shared components.
   - Keep desktop/OS-specific Go helpers (dialogs, recents, `xdg-open`, file watcher, audio/STT) in `apps/studio/internal/`, never in `packages/qst-core`.
   - Keep `apps/web-cli/internal/bundle/` projecting explicit web-safe DTOs so studio-only fields (`path`, `file_path`, `raw_content`, `modified_at`, `parse_error`) never leak into web releases or break deterministic `release_hash`.
   - Keep `packages/qst-core/graph.LoadFullStrict` for `web-cli` compilation (fail fast on malformed YAML/frontmatter) while `apps/studio` uses tolerant `LoadFull`.
   - Keep subclassable MobX base stores in `@qst/ui` (`LayoutStore`, `CurriculumStore`) on explicit `makeObservable` rather than `makeAutoObservable`.

3. **Guard `apps/web-viewer` Bundle Size**
   - Never add authoring-only dependencies (e.g., CodeMirror) to `packages/qst-ui/package.json`; keep them in `apps/studio/frontend/package.json`.
   - Keep heavy learner views and engines (`MetroMapView`, `QuizWorkspace`, `CurriculumWorkspace`, MathLive / Compute Engine, Mermaid) isolated or lazy-loaded so the public web viewer stays fast over the network.

### Evolution Triggers (When to Split)

- **Go Modules (`go.work`)**: Keep the single root `go.mod` while `packages/qst-core` and `apps/web-cli` are internal (using `Makefile` and `ci.yml` to run pure-Go targets separately from CGo/Wails `apps/studio`). Split into a root `go.work` with separate `go.mod` files (`packages/qst-core`, `apps/web-cli`, `apps/studio`) if `qst-core` or `qst-web` is ever distributed for external `go get` / `go install`.
- **CI Path Filtering**: Add path-based job gating or `pnpm --filter ...[origin/main]` to `.github/workflows/ci.yml` once full-workspace Vite builds or Studio WebKitGTK Go tests become a noticeable feedback bottleneck.

---

## 6. Dev, Test & Build Commands

```bash
# Run desktop app in hot-reload dev mode (Linux uses -tags webkit2_41 via wails.json)
make studio-dev

# TypeScript checks & unit tests across all workspaces
pnpm check && pnpm test

# Pure-Go vet & tests (qst-core + web-cli)
go vet ./packages/... ./apps/web-cli/...
go test -count=1 ./packages/... ./apps/web-cli/...

# Studio Go vet & tests
make test-go-studio

# Full check, test, or production build
make check
make test
make build
```
