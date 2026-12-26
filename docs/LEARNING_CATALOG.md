---
title: "qst-web Onboarding & Learning Resource Catalog"
subtitle: "Skills, Curated Resources, Codebase Maps, and Readiness Checkpoints"
author: "qst-web Engineering"
date: "2026"
geometry: margin=0.85in
fontsize: 10pt
colorlinks: true
linkcolor: NavyBlue
urlcolor: NavyBlue
toc: true
toc-depth: 2
---

# How to Use This Catalog

This catalog is an onboarding curriculum for **CS students and junior-to-mid developers** joining `qst-web`. It assumes basic programming fluency (Git, one programming language, and introductory HTML/CSS/JavaScript) and bridges the gap to real-world static compilers, edge routing, cloud object storage, and client-side web applications.

`qst-web` is not a conventional CRUD web app. It has no user accounts, no relational database, and no backend grading server. Instead, it combines four cleanly separated layers:

| Layer | Directory | Core Tech | Primary Responsibility |
| :--- | :--- | :--- | :--- |
| **Shared Go Core** | `packages/qst-core/` | Go (stdlib + `yaml.v3`) | Shared manifest, guide, quiz, curriculum, and practice domain parsers/validators |
| **Shared UI Core** | `packages/qst-ui/` | React 19, TypeScript, MobX, Tailwind v4, MathLive | Shared learner UI, stores, Markdown/KaTeX renderer, symbolic math & practice grading |
| **CLI & Compiler** | `apps/web-cli/` | Go (stdlib) | Compiles `qst` workspaces into split JSON + media, runs local dev server, publishes atomically |
| **Learner Viewer** | `apps/web-viewer/` | React 19, TypeScript, MobX, Vite 7 | Web SPA shell composing `@qst/ui` with History API routing and `localStorage` progress |
| **Edge & Publish API** | `apps/workers/` | Cloudflare Workers, KV, R2, TypeScript | Handles presigned R2 uploads, atomic KV pointer swaps, wildcard subdomain serving, and GC |
| **Landing Site** | `apps/site/` | Vite 7, TypeScript, Tailwind v4, Wrangler | Public front-facing site (`qstweb.org`) deployed via Cloudflare Workers with Static Assets |

### Recommended Onboarding Strategy

1. **Everyone starts with Part 1 (Shared Foundation)** so you understand HTTP, DNS/TLS, web security, and how the layers talk to each other.
2. **Pick one Specialization Track (Part 2, 3, or 4)** to go deep on first and complete its **Capstone Checkpoint**.
3. **Cross-train into a second track** once you have shipped at least one real PR in your primary track.

Resources are **free-first** (official docs, interactive labs, and open guides). Occasional standout paid books are explicitly tagged as *(Optional Paid Book)*.

---

# Part 1: Shared Foundation (Required for All Contributors)

Before editing any single layer, every contributor needs a solid mental model of how browsers, DNS, HTTP caching, and web security work, plus how `qst-web` ties them together.

## 1.1 HTTP, Caching & Conditional Requests

### Concepts to Master
- Request/response lifecycle, idempotent vs. non-idempotent methods (`GET`, `HEAD`, `PUT`, `POST`, `DELETE`), and status codes (`200`, `304`, `400`, `401`, `403`, `404`, `405`).
- `Cache-Control` directives: `max-age`, `must-revalidate`, `immutable`, `no-store`, and why **browser caching** differs from **CDN/edge caching**.
- Conditional requests using `ETag` and `If-None-Match` to serve `304 Not Modified` without re-downloading payloads.
- MIME types (`Content-Type`) and `X-Content-Type-Options: nosniff`.

### Curated Resources
- **MDN: An Overview of HTTP** — <https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview>  
  *Why it matters:* Establishes the exact protocol vocabulary used across `devserver.go`, `publish-api`, and `edge-router`.
- **MDN: HTTP Caching** — <https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching>  
  *Why it matters:* Directly explains why `qst-web` serves `manifest.json` with `max-age=0, must-revalidate` while caching hashed `/assets/*` and R2 releases as `immutable`.
- **Julia Evans: HTTP: Learn Your Browser's Language** *(Optional Paid Zine)* — <https://wizardzines.com/zines/http/>  
  *Why it matters:* Fast, visual mental model of headers, caching, and status codes.

### Codebase Pointers
- `apps/workers/edge-router/src/index.ts` — `resolveRoute()`, `matchesIfNoneMatch()`, and `handleEdgeRequest()`.
- `apps/web-cli/internal/devserver/devserver.go` — local HTTP server serving `/data/*` and viewer assets.

---

## 1.2 DNS, Wildcard Subdomains & Same-Origin Isolation

### Concepts to Master
- How DNS resolves `*.qstweb.org` vs. `qstweb.org` and `api.qstweb.org`.
- What a browser **Origin** (`scheme + host + port`) is, and why putting each graph on its own subdomain isolates `localStorage`, cookies, and CSP rules.
- Why wildcard TLS certificates prevent Certificate Transparency (CT) logs from leaking private graph IDs.

### Curated Resources
- **MDN: Same-Origin Policy** — <https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy>  
  *Why it matters:* Explains the core architectural decision in `ARCHITECTURE.md` (wildcard subdomains over path prefixes).
- **Cloudflare Learning Center: What is DNS? & Wildcard DNS** — <https://www.cloudflare.com/learning/dns/what-is-dns/>  
  *Why it matters:* Grounds how `*.qstweb.org` routes to `edge-router` while `api.qstweb.org` routes to `publish-api` and `qstweb.org` routes to the `qst-site` Worker (Static Assets).
- **Julia Evans: How DNS Works** *(Optional Paid Zine)* — <https://wizardzines.com/zines/dns/>  
  *Why it matters:* Demystifies records, CNAMEs, TTLs, and propagation.

### Codebase Pointers
- `docs/ARCHITECTURE.md` — Sections 2, 3, and 6 (Wildcard Subdomains, Capability URLs, CT Log Privacy).
- `apps/workers/shared/src/validation.ts` — `extractGraphIdFromHost()` and `RESERVED_SUBDOMAINS`.

---

## 1.3 Web Security Fundamentals

### Concepts to Master
- **Content Security Policy (CSP):** `default-src`, `script-src`, `style-src`, `frame-ancestors`, and `frame-src`.
- **Capability URLs & Anti-Enumeration:** Why 128-bit random base32 IDs + identical generic `404` responses + `Referrer-Policy: no-referrer` + `X-Robots-Tag: noindex` keep unlisted graphs private without user accounts.
- **Path Traversal & XSS:** Rejecting `..`, null bytes, and backslashes in relative paths; safely rendering author Markdown without script injection.
- **Timing-Safe Secret Comparison:** Preventing timing side channels when checking bearer tokens.

### Curated Resources
- **MDN: Content Security Policy (CSP)** — <https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP>  
  *Why it matters:* Explains every directive in `apps/workers/shared/src/headers.ts` and `apps/site/public/_headers`.
- **PortSwigger Web Security Academy** *(Free Interactive Labs)* — <https://portswigger.net/web-security>  
  *Focus on:* **Path Traversal**, **Cross-Site Scripting (XSS)**, **Clickjacking**, and **CORS**.  
  *Why it matters:* Hands-on labs that build real security instincts for file servers, Markdown renderers, and LMS `--allow-embed` framing.

### Codebase Pointers
- `apps/workers/shared/src/headers.ts` — `buildCSP()`, `applySecurityHeaders()`, and `genericNotFoundResponse()`.
- `apps/workers/shared/src/crypto.ts` — `timingSafeEqual()`, `generateGraphId()`, `sha256Hex()`.
- `apps/workers/shared/src/validation.ts` — `normalizeSafeRelPath()`.

---

## 1.4 Project Architecture & End-to-End Trace

### Concepts to Master
- Separating the **Control/Publish Plane** from the **Data/Serve Plane**.
- Content-addressed immutable storage (`graphs/<graph_id>/releases/<release_hash>/...`) + atomic KV pointer swaps.
- Decoupling the shared versioned viewer shell (`viewer/<version>/`) from per-graph data (`/data/*`).

### Required Reading in This Repo
1. `README.md` — Quickstart, commands, and test invocations.
2. `docs/ARCHITECTURE.md` — Hosting RFC, storage layout, pointer schema, and threat model.
3. `docs/DESIGN.md` — Full system design and tech-stack specification.

### Foundation Checkpoint (Do This Before Picking a Track)
- Run all verification suites locally from the repo root and confirm they pass:
  - `go vet ./packages/... ./apps/web-cli/... && go test -v -count=1 ./packages/... ./apps/web-cli/...`
  - `pnpm check && pnpm test && pnpm build`
- Trace a single file (e.g., `/data/manifest.json`) from compilation in `apps/web-cli/internal/bundle/bundle.go` through upload in `apps/web-cli/internal/publish/client.go`, storage in `apps/workers/publish-api/src/index.ts`, edge delivery in `apps/workers/edge-router/src/index.ts`, and consumption in `apps/web-viewer/src/data/provider.ts`.

---

# Part 2: Track A — Go CLI & Static Bundle Compiler (`apps/web-cli/`, `packages/qst-core/`)

Focus on this track if you will work on workspace compilation, graph/quiz parsing, local dev tooling, or the publishing client.

## 2.1 Idiomatic Go & Standard Library Tooling

### Concepts to Master
- Go packages, `internal/` visibility rules, structs, slices, maps, and explicit error wrapping (`fmt.Errorf("...: %w", err)`).
- Standard library I/O: `os`, `path/filepath`, `io`, `io/fs`, `encoding/json`, and `crypto/sha256`.
- CLI argument parsing with `flag.FlagSet` and clean exit codes.
- Table-driven unit tests (`testing.T`), `t.TempDir()`, and `httptest.NewServer` for testing HTTP clients without real networks.

### Curated Resources
- **A Tour of Go** — <https://go.dev/tour/>  
  *Why it matters:* Fast, interactive ramp-up on Go syntax, slices, maps, and interfaces.
- **Effective Go** — <https://go.dev/doc/effective_go>  
  *Why it matters:* Teaches idiomatic error handling, naming, and package structure.
- **Learn Go with Tests** — <https://quii.gitbook.io/learn-go-with-tests>  
  *Why it matters:* Directly mirrors `cli/`'s test-first, stdlib-heavy style (`httptest`, dependency injection via interfaces, table-driven tests).
- **Let's Go** by Alex Edwards *(Optional Paid Book)* — <https://lets-go.alexedwards.net/>  
  *Why it matters:* Practical deep dive into Go `net/http`, handlers, middleware, and project structure.

### Codebase Pointers
- `apps/web-cli/cmd/qst-web/main.go` — subcommand dispatch (`build`, `dev`, `inspect`, `publish`, `list`, `rollback`, `status`, `settings`, `delete`).
- `apps/web-cli/internal/devserver/devserver.go` and `apps/web-cli/internal/devserver/devserver_test.go`.

---

## 2.2 Compilers, Content Hashing & Media Rewriting

### Concepts to Master
- Deterministic builds: sorting file paths and keys before hashing so identical inputs always produce the same `release_hash`.
- Split-JSON compilation: separating lightweight entrypoints (`manifest.json`) from lazy-loaded guide and quiz payloads.
- Safe media discovery and relative path normalization (preventing broken links and path traversal outside the workspace).
- Standalone static export: merging compiled `/data/*` with `apps/web-viewer/dist/`.

### Curated Resources
- **Go `crypto/sha256` & `path/filepath` Stdlib Docs** — <https://pkg.go.dev/crypto/sha256> and <https://pkg.go.dev/path/filepath>  
  *Why it matters:* Core primitives behind `bundle.Compile()` and `media.go`.
- **Content-Addressable Storage Concepts (Git Internals — Git Objects)** — <https://git-scm.com/book/en/v2/Git-Internals-Git-Objects>  
  *Why it matters:* Builds deep intuition for why content-addressed releases make atomic deploys and rollbacks trivial.

### Codebase Pointers
- `apps/web-cli/internal/bundle/bundle.go` and `apps/web-cli/internal/bundle/bundle_test.go`.
- `apps/web-cli/internal/bundle/media.go`.
- `packages/qst-core/graph/graph.go`, `packages/qst-core/quiz/quiz.go`, `packages/qst-core/quizzes/quizzes.go`, `packages/qst-core/curriculum/curriculum.go`.

---

## 2.3 HTTP Clients, Presigned Uploads & Local State

### Concepts to Master
- Two-phase atomic publish protocol: `init` (request presigned PUT URLs) -> parallel/sequential upload directly to R2 -> `commit` (swap KV pointer).
- Persisting local publish credentials (`~/.config/qst-web/published.json`) with restrictive file permissions (`0600`).
- Context timeouts, HTTP error handling, and mocking the Publish API in unit tests.

### Curated Resources
- **Go `net/http` Client Best Practices** — <https://pkg.go.dev/net/http>  
  *Why it matters:* Understanding `http.Client`, `context.Context`, body closing (`defer resp.Body.Close()`), and custom headers (`Authorization: Bearer ...`).

### Codebase Pointers
- `apps/web-cli/internal/publish/client.go` — API calls (`CreateGraph`, `InitRelease`, `UploadFile`, `CommitRelease`, `Rollback`, `Delete`).
- `apps/web-cli/internal/publish/store.go` — local `published.json` registry.
- `apps/web-cli/internal/publish/publish_test.go` — end-to-end mocked publish flow tests.

### Track A Capstone & Readiness Checklist
- **Capstone Exercise:** Add a `--json` flag to `qst-web inspect <workspace-dir>` (or add a new bundle validation warning for missing guide references) along with table-driven unit tests in `apps/web-cli/internal/bundle/bundle_test.go`.
- **Ready to Contribute When You Can:**
  - [ ] Explain how `release_hash` is computed and why file order matters.
  - [ ] Write a Go test using `httptest.NewServer` and `t.TempDir()`.
  - [ ] Trace `qst-web publish` from local workspace read to KV pointer commit.

---

# Part 3: Track B — React 19, MobX & Client-Side Grading (`packages/qst-ui/`, `apps/web-viewer/`, `apps/site/`)

Focus on this track if you will work on the learner UI, study guide renderer, graph navigation, math/quiz grading engines, or the `qstweb.org` landing site.

## 3.1 Modern TypeScript & React 19

### Concepts to Master
- Strict TypeScript: discriminated unions (for heterogeneous practice item types: choice, blank, numerical, math, matching, ordering, essay), generics, and `tsc --noEmit`.
- React 19 functional components, `useEffect` cleanup (global keyboard shortcuts, `popstate`, `resize`), and avoiding unnecessary re-renders.
- Vite 7 build pipeline, static asset handling, and dev proxy configuration (`/data` proxied to `qst-web dev`).

### Curated Resources
- **TypeScript Handbook** — <https://www.typescriptlang.org/docs/handbook/intro.html>  
  *Why it matters:* Especially *Narrowing* and *Creating Types from Types* for `packages/qst-ui/src/models.ts` and `packages/qst-ui/src/stores/types.ts`.
- **React Official Docs (`react.dev`)** — <https://react.dev/learn>  
  *Why it matters:* Clear mental model of rendering, effects, and refs.
- **Vite Guide** — <https://vite.dev/guide/>  
  *Why it matters:* Explains custom Vite plugins (such as `mathliveFontsPlugin` in `packages/qst-ui/vite/mathliveFontsPlugin.mjs` used by `apps/web-viewer/vite.config.ts`), `import.meta.env`, and production asset hashing.

### Codebase Pointers
- `apps/web-viewer/src/App.tsx` — global keyboard shortcuts, responsive 3-pane grid, and lifecycle wiring.
- `apps/web-viewer/vite.config.ts`, `packages/qst-ui/vite/mathliveFontsPlugin.mjs`, and `apps/site/vite.config.ts`.
- `apps/web-viewer/src/router.ts` and `apps/web-viewer/src/router.test.ts`.

---

## 3.2 Reactive State with MobX & Local Persistence

### Concepts to Master
- MobX observables, computed values, actions (`makeAutoObservable`), and wrapping React components in `observer(...)` from `mobx-react-lite`.
- Designing client-side state machines for quiz/practice sessions (`sessionRunner.ts`).
- Safe `localStorage` serialization, schema versioning, and graceful fallback when storage is unavailable or corrupted.

### Curated Resources
- **MobX: The Gist of MobX** — <https://mobx.js.org/the-gist-of-mobx.html>  
  *Why it matters:* A 20-minute read that explains nearly everything used in `apps/web-viewer/src/state.ts` and `packages/qst-ui/src/stores/`.
- **MDN: Web Storage API (`localStorage`)** — <https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage>  
  *Why it matters:* Shows how learner progress is stored per subdomain origin in `packages/qst-ui/src/storage.ts`.

### Codebase Pointers
- `apps/web-viewer/src/state.ts` — central learner MobX store composing `@qst/ui` domain stores.
- `packages/qst-ui/src/stores/sessionRunner.ts` and `packages/qst-ui/src/stores/sessionRunner.test.ts`.
- `packages/qst-ui/src/storage.ts` and `apps/web-viewer/src/data/provider.ts`.

---

## 3.3 Tailwind CSS v4 & Accessible UI

### Concepts to Master
- Tailwind CSS v4 CSS-first configuration (`@import "tailwindcss";` and `@theme` custom design tokens).
- Responsive layouts (desktop 3-pane studio grid vs. mobile drawers) and keyboard-first accessibility (`aria-selected`, `role="tab"`, `Escape` handling, command palette).

### Curated Resources
- **Tailwind CSS v4 Docs** — <https://tailwindcss.com/docs/theme>  
  *Why it matters:* Explains the `@theme` design tokens in `packages/qst-ui/src/styles/tokens.css` and `apps/site/src/style.css`.

### Codebase Pointers
- `packages/qst-ui/src/styles/tokens.css`, `apps/web-viewer/src/style.css`, and `apps/site/src/style.css`.
- `packages/qst-ui/src/components/layout/TopBar.tsx`, `CommandPalette.tsx`, `StatusBar.tsx`.

---

## 3.4 Client-Side Math, Markdown & Graph Algorithms

### Concepts to Master
- Markdown -> HTML rendering (`marked`) combined with math typesetting (`KaTeX`).
- Symbolic math input (`MathLive` web component) and algebraic equivalence checking (`@cortex-js/compute-engine`) — why `"6(3x+1)"` and `"18x+6"` must grade as equivalent without a server.
- Numerical grading with tolerances and unit/format normalization.
- Directed Acyclic Graph (DAG) traversal: topological ordering, prerequisite lookups, and unlock paths.
- Unit testing pure grading and graph logic with **Vitest**.

### Curated Resources
- **MathLive & CortexJS Compute Engine Docs** — <https://cortexjs.io/mathlive/> and <https://cortexjs.io/compute-engine/>  
  *Why it matters:* Directly powers `MathFieldInput.tsx` and `mathGrading.ts`.
- **KaTeX Docs** — <https://katex.org/docs/api.html>  
  *Why it matters:* Used for fast static math rendering in `packages/qst-ui/src/markdown.ts`.
- **Vitest Guide** — <https://vitest.dev/guide/>  
  *Why it matters:* Fast unit testing for grading engines, router, and graph algorithms.

### Codebase Pointers
- `packages/qst-ui/src/stores/mathGrading.ts`, `numericGrading.ts`, `practiceGrading.ts`, and `grading.test.ts`.
- `packages/qst-ui/src/stores/graphAlgo.ts` and `graphAlgo.test.ts`.
- `packages/qst-ui/src/components/practice/MathFieldInput.tsx` and `PracticeMathCard.tsx`.

### Track B Capstone & Readiness Checklist
- **Capstone Exercise:** Add a new edge-case test suite to `packages/qst-ui/src/stores/grading.test.ts` (for example, symbolic trigonometric or fraction equivalence, or numeric tolerance boundary cases) and implement a small UI enhancement in `packages/qst-ui/src/components/` or `apps/site/`.
- **Ready to Contribute When You Can:**
  - [ ] Explain why `observer()` is required on MobX-connected React components.
  - [ ] Run and debug Vitest tests for `mathGrading.ts` and `graphAlgo.ts`.
  - [ ] Explain how `packages/qst-ui/vite/mathliveFontsPlugin.mjs` and `apps/web-viewer/public/assets/theme-init.js` keep strict `'self'` CSP working.

---

# Part 4: Track C — Cloudflare Edge Router, Publish API & Storage (`apps/workers/`)

Focus on this track if you will work on edge request routing, R2 presigning, KV pointer management, garbage collection crons, or deployment automation.

## 4.1 Cloudflare Workers Runtime, KV & R2

### Concepts to Master
- V8 isolate runtime model (Web Standard `Request`, `Response`, `Headers`, `URL`, `crypto.subtle`, `caches.default`, and `ctx.waitUntil()`).
- **Cloudflare KV:** Eventually consistent global key-value reads, pointer schema (`graph:<id>` -> `active_release`, `previous_release`, `embed_origins`, `viewer_version`, `status`).
- **Cloudflare R2:** S3-compatible object storage with zero egress fees; reading objects via binding (`env.GRAPHS_BUCKET.get(...)`) vs. direct client uploads via presigned URLs.
- **Scheduled Workers (Crons):** Triggering periodic garbage collection (`0 3 * * *`) to prune expired unreferenced releases while protecting active and rollback releases.

### Curated Resources
- **Cloudflare Workers Docs** — <https://developers.cloudflare.com/workers/>  
  *Focus on:* *How Workers Works*, *Fetch Handler*, *Cache API*, and *Cron Triggers*.
- **Cloudflare KV Docs** — <https://developers.cloudflare.com/kv/>  
  *Why it matters:* Understand consistency guarantees and read/write patterns for pointer swaps.
- **Cloudflare R2 Docs** — <https://developers.cloudflare.com/r2/>  
  *Focus on:* *Workers API* and *Presigned URLs*.
- **Wrangler CLI Docs** — <https://developers.cloudflare.com/workers/wrangler/>  
  *Why it matters:* Used in `apps/workers/package.json` and `scripts/deploy-viewer.sh` for deploying Workers, secrets, and R2 objects.

### Codebase Pointers
- `apps/workers/edge-router/src/index.ts` and `apps/workers/edge-router/wrangler.example.toml`.
- `apps/workers/publish-api/src/index.ts` and `apps/workers/publish-api/wrangler.example.toml`.
- `scripts/deploy-viewer.sh`.

---

## 4.2 AWS SigV4 Presigning & Web Crypto API

### Concepts to Master
- How **AWS Signature Version 4 (SigV4)** signs an S3/R2 `PUT` URL using HMAC-SHA256 without exposing long-lived R2 credentials to the CLI or browser.
- Using Web Crypto (`crypto.subtle.digest`, `crypto.subtle.importKey`, `crypto.subtle.sign`) in a zero-dependency Worker runtime.
- Enforcing upload constraints (file count limits, total bundle size limits, allowed file extensions, and path sanitization) *before* issuing presigned URLs.

### Curated Resources
- **AWS Docs: Authenticating Requests (SigV4 Query Parameters)** — <https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html>  
  *Why it matters:* Exact specification implemented in `apps/workers/shared/src/s3Sign.ts`.
- **MDN: SubtleCrypto (Web Crypto API)** — <https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto>  
  *Why it matters:* Used in `apps/workers/shared/src/crypto.ts` and `s3Sign.ts`.

### Codebase Pointers
- `apps/workers/shared/src/s3Sign.ts` — pure Web Crypto SigV4 presigner.
- `apps/workers/shared/src/validation.ts` — `validateInitReleaseRequest()`, `MAX_BUNDLE_BYTES`, `MAX_FILE_COUNT`, `ALLOWED_DATA_EXTENSIONS`.

---

## 4.3 Edge Integration Testing with Mocks

### Concepts to Master
- Writing fast, deterministic integration tests for Workers using Node's built-in test runner (`node --test`) and in-memory mocks for `KVNamespace`, `R2Bucket`, and `Cache`.
- Testing security invariants explicitly: verifying unknown/deleted/suspended graphs all return identical `404` responses, verifying `frame-ancestors` updates when `embed_origins` changes, and verifying GC never deletes `active_release` or `previous_release`.

### Curated Resources
- **Node.js Test Runner Docs (`node:test`)** — <https://nodejs.org/api/test.html>  
  *Why it matters:* `apps/workers/` uses zero-dependency `node --test` rather than a heavy test framework.

### Codebase Pointers
- `apps/workers/test/mocks.ts` — in-memory KV, R2, and Edge Cache implementations.
- `apps/workers/test/workers.test.ts` — full Publish API -> Edge Router -> Rollback -> GC integration tests.

### Track C Capstone & Readiness Checklist
- **Capstone Exercise:** Write a new integration test in `apps/workers/test/workers.test.ts` verifying an edge case (e.g., `HEAD` request returning headers with empty body, `If-None-Match` returning `304`, or path-traversal attempts like `/data/../secret` returning a generic `404`).
- **Ready to Contribute When You Can:**
  - [ ] Explain why `edge-router` uses a separate internal `cacheKey` containing `activeRelease` instead of caching directly by public URL.
  - [ ] Explain how `publish-api` authenticates `PUBLISHER_API_KEY` vs. per-graph `manage_token`.
  - [ ] Trace what happens during a `rollback` and during the `0 3 * * *` GC cron job.

---

# Appendix: Quick Reference — Recommended 4-Week Ramp-Up Schedule

| Week | Focus | Concrete Deliverable |
| :--- | :--- | :--- |
| **Week 1** | **Part 1 (Shared Foundation)** | Run all 4 test suites; trace `/data/manifest.json` end-to-end; complete PortSwigger Path Traversal & XSS labs |
| **Week 2** | **Primary Track Core Concepts** | Read core modules and tests in your chosen track (`apps/web-cli/`, `packages/qst-ui/` + `apps/web-viewer/`, or `apps/workers/`) |
| **Week 3** | **Primary Track Capstone** | Complete your track's Capstone Exercise and open a small, well-tested PR |
| **Week 4** | **Cross-Layer Feature** | Implement a feature touching two layers (e.g., new metadata in `packages/qst-core/` + `apps/web-cli/` rendered in `packages/qst-ui/`, or a new setting in `apps/web-cli/` + `apps/workers/`) |
