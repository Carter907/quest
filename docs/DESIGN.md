# `qst-web` Design & Tech Stack Specification

> **Status:** Approved Design Blueprint  
> **Companion RFC:** [`ARCHITECTURE.md`](./ARCHITECTURE.md)  
> **Reference Desktop App:** `apps/studio` (React 19 + MobX + TypeScript + Go / Wails v2)

---

## 1. Executive Summary & Scope

`qst-web` is an end-to-end static web platform for publishing and studying Quest (`qst`) knowledge graphs. It reproduces `qst-studio`'s learner experience on the web—graph-aware reading, line-anchored active recall, and standalone concept quizzes—backed by the atomic, private (unlisted), subdomain-isolated hosting architecture defined in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

### End-to-End Components
1. **Go Bundle Builder & Publisher CLI (`apps/web-cli/`)**: Compiles a `qst` workspace into split static JSON + media releases using shared `packages/qst-core`, provides a local preview server (`qst-web dev`), supports self-contained offline static exports (`qst-web build --standalone`), and publishes/rolls back releases via the Publish API.
2. **React 19 Web Viewer (`apps/web-viewer/`)**: Learner-only web application built on shared `packages/qst-ui` (`@qst/ui`: React 19, MobX, Tailwind CSS v4, Vite 7, TypeScript)—enhanced with responsive mobile/tablet drawers, client-side URL deep linking, and origin-isolated `localStorage` progress with JSON backup/restore.
3. **Cloudflare Serve & Publish Planes (`apps/workers/`)**:
   - **Edge Router (`apps/workers/edge-router/`)**: Serves wildcard graph subdomains (`*.graphs.example.com`), composes a shared versioned viewer shell with per-graph data releases from R2, enforces anti-enumeration and security headers (including per-graph LMS iframe allowlists).
   - **Publish API (`apps/workers/publish-api/`)**: Authenticated control plane (`api.graphs.example.com`) issuing presigned R2 upload URLs, verifying uploaded releases, and performing atomic Workers KV pointer swaps.

---

## 2. Finalized Architectural Decisions

| Area | Decision | Rationale |
| :--- | :--- | :--- |
| **Delivery Scope** | Full end-to-end system (Viewer + Go CLI + Cloudflare Serve & Publish planes) | Ensures data schemas, edge routing, and upload workflows stay tightly aligned from day one. |
| **Viewer Packaging** | **Hybrid:** Shared versioned viewer shell on R2 + data-only graph releases; optional `--standalone` CLI export | Avoids duplicating multi-MB MathLive, Cortex Compute Engine, KaTeX, and font assets across 100k graphs; enables instant fleet-wide viewer fixes while preserving offline/external hosting. |
| **Viewer Feature Scope** | **Learner-only:** Graph reading, Details/Prerequisites/Sub-guides/Tours, Graph-Aware Practice, Standalone Quizzes | Removes desktop-only authoring (`Author` tab, `Open Directory`, `Recents`, filesystem watcher) to keep the web viewer focused, fast, and stateless on the server. |
| **Frontend Stack** | Standalone **React 19 + MobX + Tailwind CSS v4 + Vite 7 + TypeScript** app in `qst-web` | Adapts `qst-studio`'s components, CSS tokens, and client-side grading logic to React + MobX without Wails bindings or upfront cross-repo monorepo overhead. |
| **Web UX & Routing** | 3-pane desktop layout + responsive mobile/tablet drawers + client-side URL deep linking (`/guide/:id`, `/quizzes/:id`, `?lines=...`) | Preserves `qst-studio` familiarity on desktop while supporting mobile/tablet learners and bookmarkable/shareable intra-graph links. |
| **Data Bundle Format** | **Split JSON files:** `manifest.json`, `guides/<id>.json`, `items.json`, `quizzes/<id>.json`, `media/*` | Maps directly to `qst-studio`'s async data model (`LoadGraph`, `GetGuide`, `GetStandaloneQuiz`), keeping initial page load fast even for large graphs. |
| **Learner Persistence** | Origin-isolated `localStorage` + Export/Import Progress JSON | Zero backend database; synchronous and simple; per-subdomain origin isolation prevents collisions across graphs; JSON backup prevents data loss across devices. |
| **Cloud Provider** | **Cloudflare** (Workers + R2 + Workers KV + Managed Wildcard TLS) | Zero R2 egress fees, native wildcard edge routing, minimal operational overhead, and low cost at scale. |
| **Worker Runtimes** | Separate TypeScript Workers: `edge-router` (Serve) and `publish-api` (Hono, Control); CLI in Go | Clean blast-radius separation between public serving and authenticated publishing; native R2/KV bindings in Workers; single-binary Go CLI alongside `qst`. |
| **Pointer Store** | **Cloudflare Workers KV** (~60s eventual consistency) | Sub-millisecond edge reads and minimal cost; ~60s propagation on updates/rollbacks is acceptable for study material. |
| **Upload Mechanism** | **Presigned R2 URLs** (`init` → parallel direct-to-R2 `PUT`s → `commit`) | Avoids Cloudflare Worker memory/CPU limits when uploading media-heavy graphs and maximizes upload concurrency. |
| **Publish Default** | **Mutable stable `graph_id`** by default; `--new` flag mints a fresh `graph_id` | Shared links remain stable across content fixes while preserving an easy opt-in path for immutable snapshots. |
| **Iframe Embedding** | `frame-ancestors 'none'` by default + per-graph `embed_origins` allowlist in KV | Safe against clickjacking by default while supporting Canvas/LMS iframe embedding when explicitly enabled. |
| **Publish Plane Auth** | Publisher API key (Worker secret) to mint graphs + per-graph `manage_token` (SHA-256 hashed in KV) | Matches `ARCHITECTURE.md` §8; isolates CI/CD or per-repo credentials to a single `graph_id`. |

---

## 3. Monorepo Layout

```text
quest/
├── go.mod / pnpm-workspace.yaml  # Unified Go module + pnpm TypeScript workspace
├── docs/
│   ├── ARCHITECTURE.md           # Original hosting RFC
│   └── DESIGN.md                 # This finalized design & tech-stack specification
├── packages/
│   ├── qst-core/                 # Shared Go parsers & domain logic (graph, quiz, quizzes, curriculum, practice)
│   └── qst-ui/                   # Shared React 19 + MobX stores, grading engines, components, styles, Vite plugin
├── apps/
│   ├── studio/                   # Quest Studio desktop app (Wails v2 + React authoring UI)
│   ├── web-cli/                  # Go CLI: bundle compiler, local preview, publish CLI
│   │   ├── cmd/qst-web/main.go   # CLI entrypoint (build, dev, publish, rollback, delete)
│   │   └── internal/
│   │       ├── bundle/           # Split JSON + media compiler, release_hash, standalone exporter
│   │       ├── devserver/        # Local HTTP preview server (serves viewer + compiled /data/*)
│   │       └── publish/          # Publish API client, presigned R2 uploader, workspace state
│   ├── web-viewer/               # React 19 + MobX + Vite 7 + TypeScript learner web app
│   │   ├── package.json
│   │   ├── vite.config.ts
│   │   └── src/
│   │       ├── App.tsx
│   │       ├── state.ts          # Learner-only reactive MobX state backed by StaticWebBackend
│   │       ├── router.ts         # History API router (/guide/:id, /quizzes/:id, /curriculums/:id, ?lines=...)
│   │       ├── backend/          # StaticWebBackend adapter over FetchDataProvider + localStorage
│   │       └── data/             # FetchDataProvider (/data/*)
│   ├── workers/                  # Cloudflare Workers (pnpm workspace member @qst/workers)
│   │   ├── shared/               # Shared TS types: KVPointerRecord, Publish API schemas, CSP builder
│   │   ├── edge-router/          # Cloudflare Worker (*.graphs.example.com/*)
│   │   └── publish-api/          # Cloudflare Worker (api.graphs.example.com)
│   └── site/                     # Public landing site (qstweb.org)
└── examples/intro-graph/         # Sample Quest knowledge graph workspace
```

---

## 4. Storage Layout & Data Contracts

### 4.1 Cloudflare R2 Bucket Layout

A single private R2 bucket (public access disabled) stores both shared viewer builds and per-graph immutable data releases:

```text
r2://<bucket>/
├── viewer/
│   └── <viewer_version>/                  # e.g., v0.1.0 or git short SHA
│       ├── index.html
│       └── assets/
│           ├── index.<hash>.js
│           ├── index.<hash>.css
│           └── fonts/...
└── graphs/
    └── <graph_id>/
        └── releases/
            └── <release_hash>/            # First 16-32 hex chars of deterministic manifest SHA-256
                ├── manifest.json
                ├── items.json
                ├── guides/
                │   └── <slug>.json        # URL-safe guide file (mapped in manifest.json)
                ├── quizzes/
                │   └── <slug>.json        # URL-safe quiz file (mapped in manifest.json)
                └── media/
                    └── <rel_path>         # Referenced images/assets from workspace
```

> **Note on Guide/Quiz Slugs:** Because `qst` guide IDs or quiz IDs may contain spaces, uppercase characters, or nested slashes (e.g. `unit-1/limits`), `manifest.json` maps each logical `id` to its exact relative data path (`data_path`, e.g., `guides/a1b2c3d4.json` or normalized path) so URLs and R2 keys are always safe and unambiguous.

### 4.2 Compiled Data Schemas

All DTO field names mirror `qst-studio`'s existing JSON serialization so frontend components and grading stores port with minimal changes.

#### `manifest.json`
```json
{
  "schema_version": 1,
  "release_hash": "9f86d081884c7d65",
  "built_at": "2026-12-06T05:00:00Z",
  "graph": {
    "title": "Linear Algebra",
    "description": "Foundational vector spaces and transformations",
    "scopes": ["definition", "explanation", "example"],
    "adherences": ["strict", "loose"],
    "tours": [
      { "name": "Core Foundations", "guides": ["Vectors", "Linear Independence"] }
    ],
    "guides": [
      {
        "id": "Vectors",
        "scope": "definition",
        "line_count": 42,
        "prerequisites": [],
        "sub_guides": [
          { "guide": "Scalars", "adherence": "strict", "segment": "5-12" }
        ],
        "data_path": "guides/vectors.json"
      }
    ]
  },
  "standalone_quizzes": [
    {
      "id": "unit-1/vectors-drill",
      "title": "Vectors Drill",
      "description": "Core vector arithmetic practice",
      "folder_path": "unit-1",
      "tags": ["vectors"],
      "related_guides": ["Vectors"],
      "item_count": 12,
      "data_path": "quizzes/unit-1__vectors-drill.json"
    }
  ],
  "item_counts_by_guide": {
    "Vectors": 6
  }
}
```

#### `guides/<slug>.json`
```json
{
  "id": "Vectors",
  "scope": "definition",
  "body": "# Vectors\n...",
  "line_count": 42,
  "prerequisites": [],
  "sub_guides": [
    { "guide": "Scalars", "adherence": "strict", "segment": "5-12" }
  ],
  "tags": ["foundations"]
}
```
A `segment` is stored exactly as written in the source file and uses the syntax of the `qst` CLI: comma-separated lines (`4`), ranges (`4-8`), headings (`## Limits`) and markers (`@limits`, wrapped by `<!-- @limits -->` and `<!-- /@limits -->` lines). The viewer resolves it against the guide `body`, whose line 1 is the first line after the frontmatter and whose final newline is stripped.

*(Local markdown image links such as `![diagram](./images/vec.png)` are rewritten by the Go compiler to `/data/media/images/vec.png` and copied into `media/`.)*

#### `items.json`
Array of `QuizItemDTO` objects matching `qst-studio`'s `internal/quiz` schema (`id`, `guide`, `segment`, `title`, `prompt`, `type`, `choices`, `numeric`, `math`, `blanks`, `pairs`, `distractors`, `items`, `top_label`, `bottom_label`, `solution`).

An item's `segment` uses the same syntax. An empty value, `ALL`, or `1-1` on a guide with more than one line means the whole guide. Reader links carry resolved line numbers, for example `/guide/Vectors?lines=4-8,12`.

#### `quizzes/<slug>.json`
Matches `StandaloneQuizDetailDTO` (`id`, `title`, `description`, `folder_path`, `tags`, `related_guides`, `items`).

### 4.3 Cloudflare Workers KV Pointer Schema

Two KV key families live in the Edge Pointer Store:

1. **Active Viewer Pointer (`viewer:latest`)**:
   ```json
   {
     "version": "v0.1.0",
     "updated_at": "2026-12-06T05:00:00Z"
   }
   ```
2. **Graph Pointer (`graph:<graph_id>`)**:
   ```json
   {
     "graph_id": "k7m2p9x4q8r3t6v2w5y8z3b4c6",
     "active_release": "9f86d081884c7d65",
     "previous_release": "4b227777d4dd1fc6",
     "viewer_version": "latest",
     "status": "active",
     "embed_origins": [],
     "manage_token_hash": "<hex-sha256-of-manage-token>",
     "auth_policy": null,
     "updated_at": "2026-12-06T05:00:00Z"
   }
   ```

- `status`: `"active" | "suspended" | "deleted"`. Any status other than `"active"` returns the identical generic `404 Not Found`.
- `viewer_version`: `"latest"` (resolves via `viewer:latest`) or an explicit version string (e.g., `"v0.1.0"`) for pinning.
- `embed_origins`: Optional array of allowed HTTPS origins for LMS iframe embedding (e.g., `["https://canvas.example.edu"]`).

---

## 5. Edge Router Specification (`workers/edge-router`)

Bound to `*.graphs.example.com/*` behind Cloudflare Managed Wildcard TLS.

### 5.1 Request Routing Table

On every `GET` / `HEAD` request to `https://<host><pathname>`:

1. **Validate Host:**
   - Extract leftmost label `<graph_id>`. Reject apex domain, multi-level subdomains, reserved labels (`www`, `api`, `admin`), or labels failing `^[a-z2-7]{26}$` with a generic `404 Not Found`.
2. **Synthetic `/robots.txt`:**
   - Return `200 OK` with `User-agent: *\nDisallow: /`.
3. **Lookup KV Pointer:**
   - Read `graph:<graph_id>` from KV. If missing or `status !== "active"`, return generic `404 Not Found`.
   - Resolve `viewer_version` (if `"latest"`, read `viewer:latest` with short in-isolate/edge caching).
4. **Resolve Object Key & Cache Policy:**

| Request Path | R2 Object Key | Edge Cache Key | Browser `Cache-Control` |
| :--- | :--- | :--- | :--- |
| `/data/manifest.json`, `/data/items.json` | `graphs/<id>/releases/<rel>/<subpath>` | `<id>:<rel>:<subpath>` | `public, max-age=0, must-revalidate` + `ETag: "<rel>"` |
| `/data/guides/*`, `/data/quizzes/*`, `/data/media/*` | `graphs/<id>/releases/<rel>/<subpath>` | `<id>:<rel>:<subpath>` | `public, max-age=3600` + `ETag: "<rel>"` |
| `/assets/*` (viewer static assets) | `viewer/<ver>/assets/*` | `viewer:<ver>:assets/*` | `public, max-age=31536000, immutable` |
| `/` or any other HTML route (e.g., `/guide/:id`, `/quizzes/:id`) | `viewer/<ver>/index.html` | `viewer:<ver>:index.html` | `public, max-age=0, must-revalidate` + `ETag: "<ver>"` |

- Normalize all paths to block `..` traversal and null bytes.
- Non-HTML missing `/data/*` or `/assets/*` paths return `404 Not Found` (no SPA fallback for missing data/assets).

### 5.2 Enforced Security Headers

Attached to every served response:
- `Referrer-Policy: no-referrer`
- `X-Robots-Tag: noindex, nofollow, noarchive`
- `X-Content-Type-Options: nosniff`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`
- `Content-Security-Policy`:
  - Base directives: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: https:; connect-src 'self';`
  - Framing directive:
    - If `embed_origins` is empty: `frame-ancestors 'none';`
    - If `embed_origins` is non-empty: `frame-ancestors <validated-https-origins>;`

*(Note: verify MathLive's runtime font/CSS requirements during Step 2 and keep CSP as tight as possible without `'unsafe-eval'`.)*

---

## 6. Publish API Specification (`workers/publish-api`)

Hosted on `api.graphs.example.com` using Hono on Cloudflare Workers.

### 6.1 Authentication
- **Publisher API Key** (`Authorization: Bearer <PUBLISHER_API_KEY>`, stored as a Worker secret): Required to mint new graphs (`POST /v1/graphs`) and deploy viewer shell pointers; also permitted as admin override on graph operations.
- **Per-Graph `manage_token`** (`Authorization: Bearer <manage_token>`): Returned once on `POST /v1/graphs`, stored as `SHA-256` hex in `graph:<graph_id>.manage_token_hash`, and verified in constant time for releases, rollbacks, settings updates, and deletes on that graph.

### 6.2 Endpoints

| Method | Path | Auth | Behavior |
| :--- | :--- | :--- | :--- |
| `POST` | `/v1/graphs` | Publisher Key | Generates 128-bit base32 `graph_id` + 256-bit `manage_token`, writes initial KV record (`status: "pending"` until first commit, or `"active"` upon first commit), returns `{ graph_id, url, manage_token }`. |
| `POST` | `/v1/graphs/:graph_id/releases/init` | Manage Token / Publisher Key | Validates file manifest (total size ≤ 50 MB, file count ≤ 2,000, allowed extensions/MIME types, required `manifest.json`), returns short-lived presigned R2 `PUT` URLs (via `aws4fetch` against R2 S3 endpoint) for each file under `graphs/<graph_id>/releases/<release_hash>/`. |
| `POST` | `/v1/graphs/:graph_id/releases/:release_hash/commit` | Manage Token / Publisher Key | Verifies `manifest.json` (and declared files) exist in R2 via `HEAD`, validates optional `embed_origins` / `viewer_version`, and atomically swaps `active_release` (shifting prior release to `previous_release`) and sets `status: "active"` in KV. |
| `POST` | `/v1/graphs/:graph_id/rollback` | Manage Token / Publisher Key | Swaps `active_release` to a requested prior `release_hash` (or `previous_release` if omitted) after confirming its `manifest.json` still exists in R2. |
| `PATCH` | `/v1/graphs/:graph_id/settings` | Manage Token / Publisher Key | Updates mutable metadata (`embed_origins`, `viewer_version`, `status` for suspend/unsuspend by Publisher Key). |
| `DELETE` | `/v1/graphs/:graph_id` | Manage Token / Publisher Key | Sets `status: "deleted"` in KV (immediate edge 404 after KV propagation) and deletes or queues cleanup of R2 objects. |

### 6.3 Garbage Collection
- A scheduled Cloudflare Worker cron trigger (or periodic cleanup job) sweeps unreferenced `graphs/<graph_id>/releases/<hash>/` prefixes older than a configurable retention window (e.g., 14 days), retaining at least `active_release` and `previous_release` for rollback.

---

## 7. Web Viewer Design (`apps/web-viewer/` & `packages/qst-ui/`)

### 7.1 Shared UI vs. Web Viewer Specialization

| Module | Location / Disposition | Key Responsibilities |
| :--- | :--- | :--- |
| `App.tsx` | **App shell (`apps/web-viewer/src/App.tsx`)** | Shows loading/error state while fetching `/data/manifest.json`; mounts shared `@qst/ui` components inside `<QstProvider>` with responsive mobile drawers and URL route synchronization. |
| `state.ts` & `StaticWebBackend` | **App state (`apps/web-viewer/src/`)** | Composes shared `@qst/ui` stores (`LayoutStore`, `PracticeStore`, `QuizStore`, `CurriculumStore`) backed by `FetchDataProvider` and origin-isolated `localStorage` persistence. |
| `TopBar.tsx` & `ProgressMenu.tsx` | **Shared + slot (`packages/qst-ui`, `apps/web-viewer`)** | Uses shared `@qst/ui` `TopBar` with a static graph title badge and web-only `ProgressMenu` (Export/Import/Reset Progress) instead of Studio's workspace switcher. |
| `NodeInspector.tsx`, `GuideSidebar.tsx`, `GuideViewer.tsx`, `MetroMapView.tsx` | **Shared (`packages/qst-ui/src/components/guide/`)** | Full learner parity (scope filters, mastery indicators, Markdown + KaTeX + Mermaid, clickable line anchors `?lines=start-end`, interactive Blueprint Map) without Studio's authoring tabs/editors. |
| `components/builder/*` & `GuideEditor.tsx` | **Studio-only (`apps/studio/frontend/`)** | Desktop authoring only. |
| `components/practice/*`, `components/quizzes/*`, `components/curriculums/*` | **Shared (`packages/qst-ui/src/components/`)** | Full parity for all 9 question types (MC, MA, T/F, Fill-in-the-Blank, Matching, Ordering, Essay, Numerical, Symbolic Math via MathLive + Compute Engine), standalone quizzes, and read-only curriculums. |
| `stores/*` | **Shared (`packages/qst-ui/src/stores/`)** | Shared grading engines (`practiceGrading`, `numericGrading`, `mathGrading`, `spellingGrading`), `sessionRunner`, `graphAlgo`, `curriculumProgress`, `blueprintLayout`, `panelWidths`, and tree builders. |

### 7.2 URL Routing & Deep Linking

Client-side History API routing (`router.ts`), with Edge Router falling back to `index.html`:
- `/` → Opens the first guide (or tour entrypoint) in `graph` mode.
- `/guide/<encoded-guide-id>` → Selects that guide in `graph` mode.
- `/guide/<encoded-guide-id>?lines=10-18` → Selects guide and highlights/scrolls to lines 10–18.
- `/quizzes` → Switches to `quizzes` mode.
- `/quizzes/<encoded-quiz-id>` → Opens that standalone quiz in `quizzes` mode.

### 7.3 Responsive Behavior
- **Desktop (`>= 1024px`)**: Preserves `qst-studio`'s exact 3-pane grid (`220px 1fr 320px`) with collapsible left/right panes.
- **Tablet (`768px–1023px`)**: Main `GuideViewer` takes full width; Left (`Guides`) or Right (`Inspector/Practice`) opens as a docked overlay drawer (mutually exclusive).
- **Mobile (`< 768px`)**: Single-column reader with compact `TopBar`, slide-over drawers for `Guides` and `Inspector/Practice`, and touch-friendly quiz cards.

### 7.4 Client-Side Storage & Backup (`storage.ts`)
- Keys scoped naturally to `<graph_id>.graphs.example.com`:
  - `qst_web_practice_history_v1` → `Record<string, PracticeRecordDTO>`
  - `qst_web_quiz_history_v1` → `Record<string, QuizPracticeRecordDTO>`
  - `qst_web_prefs_v1` → deck filters, shuffle toggles, anchor timing, zoom level
- **Export/Import Progress:** TopBar menu exports a single JSON file (`{ schema_version: 1, exported_at, practice_history, quiz_history }`) and validates/merges on import, plus a confirmed Reset Progress action.

---

## 8. Go CLI Specification (`apps/web-cli/`)

### 8.1 Commands

```bash
# Compile a qst workspace into split static data files (default) or a standalone static site
qst-web build <dir> --out ./dist [--standalone --viewer-dir ./apps/web-viewer/dist]

# Compile & preview a workspace locally with live rebuilds on refresh
qst-web dev <dir> [--port 4173] [--viewer-dir ./apps/web-viewer/dist]

# Publish workspace (updates remembered graph_id in place by default; --new mints a fresh graph_id)
qst-web publish <dir> [--new] [--allow-embed https://canvas.example.edu ...] [--api https://api.graphs.example.com]

# Roll back a published graph to previous or specific release hash
qst-web rollback [<dir> | --graph-id <id>] [--release <hash>]

# Permanently disable/delete a published graph
qst-web delete [<dir> | --graph-id <id>]
```

### 8.2 Local Publish State
- To avoid accidentally leaking `manage_token` into git repositories, workspace publish bindings (`workspace_path -> { api_url, graph_id, manage_token, url }`) are stored in the user's OS config directory (`$XDG_CONFIG_HOME/qst-web/published.json` / `os.UserConfigDir()`), with env var overrides (`QST_WEB_API_URL`, `QST_WEB_API_KEY`, `QST_WEB_GRAPH_ID`, `QST_WEB_MANAGE_TOKEN`) for CI/CD.

---

## 9. Phased Implementation Roadmap

### Phase 1: Go CLI Bundle Builder & Local Preview (`cli/`)
- Initialize `cli/` Go module and port read-only `graph`, `quiz`, and `quizzes` parsers from `qst-studio`.
- Implement `internal/bundle`: deterministic `release_hash` computation, split JSON emission (`manifest.json`, `guides/*.json`, `items.json`, `quizzes/*.json`), markdown media discovery & path rewriting, and `--standalone` bundling.
- Implement `qst-web build` and `qst-web dev` (serving `/data/*` + viewer shell locally) with unit tests against `examples/intro-graph`.

### Phase 2: React 19 Web Viewer (`viewer/`)
- Initialize `viewer/` (React 19 + MobX + Tailwind CSS v4 + Vite 7 + TypeScript) and port styles, Markdown/KaTeX renderer, grading stores, and learner components from `qst-studio`.
- Implement `FetchDataProvider`, `graphAlgo.ts` (client-side learning path/subtree/deck builder), History API deep-link router, `localStorage` persistence + JSON progress export/import, and responsive mobile/tablet drawers.
- Verify end-to-end against `qst-web dev` with `examples/intro-graph` (both Graph mode and Standalone Quizzes mode).

### Phase 3: Cloudflare Workers (`workers/`)
- Set up `workers/shared`, `workers/edge-router`, and `workers/publish-api` with `wrangler` configs and automated tests (`vitest` + `@cloudflare/vitest-pool-workers` / Miniflare).
- Implement `edge-router`: strict host validation, `/robots.txt`, KV lookup, viewer/data routing, versioned cache keys, CSP + dynamic `frame-ancestors`, and anti-enumeration 404s.
- Implement `publish-api`: Hono routes, Publisher Key + hashed `manage_token` auth, quota/MIME validation, presigned R2 `PUT` generation, commit verification, rollback, settings, and delete.

### Phase 4: CLI Publish Lifecycle & Deployment
- Implement `cli/internal/publish`: `POST /v1/graphs`, `init` → concurrent R2 `PUT` uploads → `commit`, `rollback`, `delete`, and user-config state persistence.
- Add a viewer deployment script (`viewer/` build → upload to `viewer/<version>/` on R2 + update `viewer:latest` in KV).
- Run end-to-end smoke test: `qst-web publish` → verify wildcard HTTPS subdomain, CSP headers, `robots.txt`, practice progress isolation, rollback, and delete.
