# `qst-web`

Atomic, private (unlisted), subdomain-isolated static web hosting and learner viewer for [Quest (`qst`)](https://github.com/Carter907/qst) knowledge graphs, sharing `qst-studio`'s base layout and client-side grading engines.

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the hosting RFC and [`DESIGN.md`](./DESIGN.md) for the full design and tech-stack specification.

---

## Repository Structure

```text
qst-web/
├── cli/                     # Go CLI: split-JSON compiler, local preview server, publisher
├── site/                    # Vite + Tailwind CSS v4 front-facing landing site (qstweb.org)
├── viewer/                  # React 19 + MobX + Tailwind CSS v4 + Vite 7 learner web app
├── workers/
│   ├── shared/              # Shared types, base32/crypto, CSP headers, R2 SigV4 presigner
│   ├── edge-router/         # Cloudflare Worker (*.graphs.example.com/*)
│   ├── publish-api/         # Cloudflare Worker (api.graphs.example.com) + GC cron
│   └── test/                # End-to-end Worker test suite
└── scripts/
    └── deploy-viewer.sh     # Builds and deploys shared viewer/<version>/ to R2
```

---

## Quickstart: Local Preview & Standalone Export

1. **Build the React viewer** (once, or run `npm run dev` for HMR):
   ```bash
   cd viewer
   npm ci
   npm run check && npm run build
   ```

2. **Preview any `qst` knowledge graph locally:**
   ```bash
   cd cli
   go run ./cmd/qst-web dev /path/to/my-graph
   # Open http://127.0.0.1:4173/ (auto-rebuilds when you refresh)
   ```

3. **Export a self-contained static site** (for offline use or external static hosts):
   ```bash
   cd cli
   go run ./cmd/qst-web build /path/to/my-graph --standalone --viewer-dir ../viewer/dist --out ./dist
   ```

---

## Publishing to Cloudflare

### 1. Deploy Workers & Shared Viewer Shell
Copy the example Wrangler configs and fill in your domain, KV namespace ID, and R2 bucket name:
```bash
cp workers/edge-router/wrangler.example.toml workers/edge-router/wrangler.toml
cp workers/publish-api/wrangler.example.toml workers/publish-api/wrangler.toml
```

Install Worker dependencies and deploy both Workers:
```bash
cd workers
npm install
npm run deploy:edge
npm run deploy:publish
```

Set Publish API secrets:
```bash
npx wrangler secret put PUBLISHER_API_KEY -c publish-api/wrangler.toml
npx wrangler secret put R2_ACCOUNT_ID -c publish-api/wrangler.toml
npx wrangler secret put R2_ACCESS_KEY_ID -c publish-api/wrangler.toml
npx wrangler secret put R2_SECRET_ACCESS_KEY -c publish-api/wrangler.toml
```

Upload and promote the shared viewer shell:
```bash
cd ..
QST_WEB_API_URL=https://api.graphs.example.com \
QST_WEB_API_KEY=your-publisher-key \
./scripts/deploy-viewer.sh v0.1.0 qst-web-graphs
```

### 2. Publish & Manage Graphs with `qst-web`
```bash
export QST_WEB_API_URL=https://api.graphs.example.com
export QST_WEB_API_KEY=your-publisher-key

# First publish mints a 128-bit base32 graph_id and remembers its manage_token in ~/.config/qst-web/published.json
qst-web publish /path/to/my-graph

# Subsequent publishes update the same stable URL atomically
qst-web publish /path/to/my-graph

# Optional: allow LMS iframe embedding (e.g. Canvas) or mint a fresh immutable URL
qst-web publish /path/to/my-graph --allow-embed https://canvas.example.edu
qst-web publish /path/to/my-graph --new

# Lifecycle commands
qst-web list
qst-web list --local
qst-web status /path/to/my-graph
qst-web rollback /path/to/my-graph
qst-web settings /path/to/my-graph --clear-embed
qst-web delete /path/to/my-graph
```

---

## Landing Site (`qstweb.org`)

The `site/` directory contains the public front-facing landing page deployed to Cloudflare Pages (completely isolated from private `*.qstweb.org` graph subdomains):

```bash
cd site
npm install
npm run dev       # Local dev server
npm run check && npm run build
```

- **Cloudflare Pages settings:** Root directory `site`, Build command `npm run build`, Build output directory `dist`.
- **Optional live demo embed:** Publish a curated demo graph with `--allow-embed https://qstweb.org` and set `VITE_DEMO_GRAPH_URL=https://<demo-id>.qstweb.org` in Cloudflare Pages environment variables. When unset, the page renders a built-in interactive preview.

---

## Running Tests & Checks

```bash
# 1. Go CLI & Publisher tests
cd cli && go vet ./... && go test -v -count=1 ./...

# 2. React Viewer typecheck & build
cd ../viewer && npm run check && npm run build

# 3. Landing Site typecheck & build
cd ../site && npm run check && npm run build

# 4. Cloudflare Workers typecheck & integration tests
cd ../workers && npm run typecheck && npm test
```
