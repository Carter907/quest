# Knowledge Graph Static Hosting Architecture

> **Status:** Proposal / RFC  
> **Audience:** Web & Platform Engineering  
> **Scope:** Atomic, private (unlisted), and horizontally scalable web hosting for static knowledge graph sites (e.g., exported `qst` / `qst-studio` bundles).

---

## 1. Overview & Objectives

This document defines an architecture for hosting standalone static knowledge graph sites on the web such that each graph is **isolated**, **atomic to deploy**, **unlisted by default**, and **scalable to hundreds of thousands of graphs** with minimal operational overhead.

### Goals
- **Atomic deployments & instant rollbacks:** Publishing a new version of a graph must never serve a half-uploaded state.
- **Zero-discovery privacy (capability URLs):** Users with a link to Graph A must not be able to enumerate, discover, or infer the existence of Graph B.
- **Browser-level isolation:** Each graph runs in its own browser origin so client-side state (e.g., learner practice history in `localStorage`, service workers, cookies) cannot collide across graphs.
- **Static-first scalability:** Serve traffic directly from edge caches and object storage with no per-graph compute or database provisioning.
- **Zero path-rewriting friction:** Static site bundles should work unmodified when served from root (`/`).

### Non-Goals (Phase 1)
- **User accounts, RBAC, or SSO:** Capability URLs provide *unlisted* access (anyone with the link can view it). Per-graph authentication/passphrases are an additive Phase 2 extension (see [Section 6.5](#65-threat-model--future-access-control)).
- **Public directory, search, or discovery feed:** Intentionally omitted by design.

---

## 2. High-Level Architecture

The system splits cleanly into a **Control/Publish Plane** (authenticated uploads & pointer updates) and a **Data/Serve Plane** (stateless edge routing from object storage).

```mermaid
flowchart LR
    subgraph Publish["Publish Plane (Authenticated)"]
        CLI["Author CLI / qst-studio / CI"]
        API["Publish API"]
    end

    subgraph Storage["Storage & State"]
        OBJ["Object Storage\n(R2 / S3)\ngraphs/{graph_id}/releases/{hash}/..."]
        KV["Edge Pointer Store\n(KV / DynamoDB)\ngraph_id -> active_release"]
    end

    subgraph Serve["Serve Plane (Public Edge)"]
        DNS["Wildcard DNS + TLS\n*.graphs.example.com"]
        EDGE["Edge Router\n(Worker / CloudFront Function)"]
        CACHE["Edge CDN Cache"]
    end

    USER["Learner Browser"]

    CLI -->|"1. Upload static bundle"| API
    API -->|"2. Write immutable files"| OBJ
    API -->|"3. Atomic pointer swap"| KV

    USER -->|"HTTPS GET https://{graph_id}.graphs.example.com/..."| DNS
    DNS --> EDGE
    EDGE -->|"4. Resolve active_release"| KV
    EDGE -->|"5. Cache lookup / fetch"| CACHE
    CACHE -.->|"Cache miss"| OBJ
```

---

## 3. URL & Identity Design

### 3.1 Wildcard Subdomains vs. Path Prefixes

**Decision:** Use **wildcard subdomains** (`https://<graph-id>.graphs.example.com/`).

| Dimension | Wildcard Subdomain (`<id>.graphs.example.com`) | Path Prefix (`graphs.example.com/g/<id>/`) |
| :--- | :--- | :--- |
| **Origin isolation** | **Strong.** Dedicated `localStorage`, IndexedDB, cookies, and CSP scope per graph. | **Shared.** All graphs share one origin; client code must manually namespace all storage keys. |
| **Static asset paths** | **Zero config.** Standard root-relative paths (`/assets/app.js`) work out of the box. | **Requires build config.** Must compile with relative paths or a dynamic base path. |
| **DNS & TLS** | Requires one wildcard DNS record (`*.graphs.example.com`) and one wildcard TLS certificate. | Single apex/subdomain cert; no wildcard setup needed. |
| **Privacy (CT Logs)** | Safe **only** with a wildcard cert (see [Section 6.1](#61-certificate-transparency-leak-prevention)). | Safe by default (paths are never in TLS certs). |

Because knowledge graph viewers store per-graph study progress client-side and bundle standard SPA/static assets, origin isolation strongly favors wildcard subdomains.

### 3.2 Identifier Strategy: Opaque Graph ID + Content Release Hash

Use **two distinct identifiers** to separate shareable identity from build immutability:

1. **`graph_id` (Subdomain — Stable, Unguessable)**
   - **Format:** 128-bit cryptographically random value encoded in lowercase RFC 4648 base32 without padding (`a-z`, `2-7`, 26 characters).
   - **Example:** `k7m2p9x4q8r3t6v2w5y8z3b4c6.graphs.example.com`
   - **Properties:** DNS-label compliant (lowercase alphanumeric, well under the 63-char label limit), immune to brute-force enumeration ($2^{128}$ keyspace), and stable across content updates so shared links do not break when typos are fixed.
2. **`release_hash` (Internal — Content-Addressed, Immutable)**
   - **Format:** Truncated SHA-256 (e.g., first 16–32 hex chars) of the release manifest/tarball.
   - **Properties:** Enables atomic deployments, immutable edge caching, and instant rollbacks.

> **Alternative (Purely Immutable Snapshots):** If stable mutable links are *not* desired, `graph_id` can be omitted and the subdomain can directly address a salted content hash. However, separating `graph_id` from `release_hash` supports both workflows (simply never update a `graph_id` to keep it immutable).

---

## 4. Storage Layout & Atomic Deployments

### 4.1 Object Storage Layout

All builds are stored under immutable, content-addressed prefixes inside a single private bucket (public bucket listing disabled):

```text
s3://<bucket>/
└── graphs/
    └── <graph_id>/
        └── releases/
            ├── <release_hash_v1>/
            │   ├── index.html
            │   ├── graph.json
            │   └── assets/
            │       ├── app.<hash>.js
            │       └── style.<hash>.css
            └── <release_hash_v2>/
                ├── index.html
                └── ...
```

### 4.2 Pointer Store Schema

A low-latency key-value store maps each `graph_id` to its currently active release:

```json
{
  "graph_id": "k7m2p9x4q8r3t6v2w5y8z3b4c6",
  "active_release": "9f86d081884c7d65",
  "previous_release": "4b227777d4dd1fc6",
  "status": "active",
  "updated_at": "2026-12-06T05:00:00Z",
  "auth_policy": null
}
```

### 4.3 Atomic Publish Flow

1. **Upload:** Client uploads all files for `<release_hash>` to `graphs/<graph_id>/releases/<release_hash>/` (either directly via presigned URLs or as a single compressed archive unpacked by the Publish API).
2. **Verify:** Publish API verifies `index.html` exists, enforces size/file-count limits, and validates allowed MIME types.
3. **Commit (Atomic Swap):** Publish API updates `active_release` in the Pointer Store in a single atomic write.
4. **Rollback:** Instant—swap `active_release` back to `previous_release` with zero file movement.
5. **Garbage Collection:** A periodic background job deletes unreferenced release prefixes older than a retention window (e.g., 7–30 days, keeping the last $N$ releases for rollback).

---

## 5. Edge Request Routing & Caching

### 5.1 Request Resolution Flow

On every incoming HTTPS request to `https://<host><path>`:

1. **Parse & Validate Host:**
   - Extract `<graph_id>` as the leftmost label of `<host>`.
   - Reject apex requests, multi-level subdomains (`a.b.graphs.example.com`), reserved labels (`www`, `api`, `admin`), or malformed IDs (must match `^[a-z2-7]{26}$`) with a generic `404 Not Found`.
2. **Special Routes:**
   - `/robots.txt` → Return synthetic `200 OK` with `User-agent: *\nDisallow: /`.
3. **Pointer Lookup:**
   - Fetch `<graph_id>` metadata from the Pointer Store.
   - If missing or `status !== "active"`, return generic `404 Not Found`.
4. **Object Fetch & Path Normalization:**
   - Normalize `<path>` (prevent directory traversal, map `/` and trailing `/` to `index.html`).
   - Fetch `graphs/<graph_id>/releases/<active_release>/<normalized_path>` from Object Storage.
   - If the object does not exist and the request accepts `text/html` (for SPA client-side routing), optionally fall back to `index.html`; otherwise return `404 Not Found`.
5. **Attach Security & Cache Headers** and stream response to the client.

### 5.2 Caching Strategy

Because the edge router resolves `active_release` *before* constructing the cache key, the CDN cache key can include `<release_hash>`:

```text
Cache Key = <graph_id>:<active_release>:<normalized_path>
```

This eliminates stale-cache bugs during atomic deploys:
- **Edge CDN cache:** Every file under `<release_hash>` is immutable and can be cached aggressively at the edge.
- **Browser `Cache-Control`:**
  - Fingerprinted static assets (`/assets/*`): `public, max-age=31536000, immutable`
  - Entrypoints (`index.html`, `graph.json`): `public, max-age=0, must-revalidate` (or `max-age=60`) with `ETag: "<release_hash>"`

---

## 6. Privacy, Security & Anti-Enumeration

Capability URLs only remain private if all side channels that could leak subdomains or allow enumeration are closed.

### 6.1 Certificate Transparency (CT) Leak Prevention
- **Requirement:** Provision a **single wildcard TLS certificate** for `*.graphs.example.com` (via DNS-01 validation or managed edge TLS).
- **Why:** Issuing per-subdomain certificates (e.g., individual Let's Encrypt certs per `graph_id`) publishes every subdomain to public Certificate Transparency logs, which are continuously scraped and would immediately expose all hosted graphs.

### 6.2 Search Engine & Crawler Exclusion
- Serve `/robots.txt` (`User-agent: *\nDisallow: /`) on every subdomain.
- Inject HTTP response header `X-Robots-Tag: noindex, nofollow, noarchive` on all responses.
- Include `<meta name="robots" content="noindex, nofollow">` in exported HTML templates.

### 6.3 HTTP Security Headers
The edge router must enforce the following headers on all served graph responses:

| Header | Value | Purpose |
| :--- | :--- | :--- |
| `Referrer-Policy` | `no-referrer` | Prevents leaking the secret `<graph_id>` URL in `Referer` headers when learners click external links inside a graph. |
| `X-Robots-Tag` | `noindex, nofollow, noarchive` | Prevents indexing even if a link is posted publicly. |
| `X-Content-Type-Options` | `nosniff` | Prevents MIME-type confusion attacks. |
| `Content-Security-Policy` | `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; frame-ancestors 'none';` | Limits XSS blast radius and prevents unauthorized clickjacking/embedding (adjust `frame-ancestors` if LMS iframe embedding is desired). |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Forces HTTPS across all graph subdomains. |

### 6.4 Anti-Enumeration & Storage Isolation
- Object storage bucket must be **strictly private** (no public read ACLs, no bucket listing). Only the Edge Router and Publish API hold credentials.
- Unknown, malformed, deleted, and suspended `graph_id`s must all return an identical, generic `404 Not Found` response body and status code.
- Apply edge rate limiting per IP to deter scanning.

### 6.5 Threat Model & Future Access Control
- **Current guarantee:** Protection against unauthenticated discovery and enumeration. Anyone who possesses the URL can view or forward it.
- **Phase 2 extensibility:** Because every request passes through the Edge Router and reads the Pointer Store record, per-graph access control can be added later without changing static builds or storage:
  - **Passphrase-protected graphs:** Store a salted password hash in `auth_policy`; edge router checks an `HttpOnly` signed session cookie scoped to `<graph_id>.graphs.example.com` and serves a lightweight unlock form if missing.
  - **Expiring links / JWT:** Validate a signed query token or cookie at the edge.

---

## 7. Reference Implementation Stacks

### Option A: Cloudflare (Recommended — Lowest Cost & Complexity)
- **Object Storage:** Cloudflare R2 (zero egress fees)
- **Pointer Store:** Cloudflare Workers KV (globally replicated, sub-millisecond reads; ~60s eventual consistency on pointer swap) or Durable Objects (if strong instant consistency is required)
- **Edge Router:** Cloudflare Worker bound to wildcard route `*.graphs.example.com/*`
- **TLS:** Cloudflare Universal SSL / Advanced Certificate Manager (wildcard `*.graphs.example.com`)
- **Publish API:** Separate Worker or lightweight Go/Node service authenticated via API tokens.

### Option B: AWS
- **Object Storage:** Amazon S3 (private bucket, Origin Access Control)
- **Pointer Store:** CloudFront KeyValueStore (edge-native) or DynamoDB
- **Edge Router:** CloudFront Function / Lambda@Edge
- **TLS:** AWS Certificate Manager (ACM) wildcard certificate (`*.graphs.example.com`)
- **Publish API:** API Gateway + Lambda (or ECS/Fargate) issuing S3 presigned URLs.

### Option C: Self-Hosted / Single-Region
- **Edge Router & TLS:** Caddy with DNS-01 wildcard plugin (`*.graphs.example.com`) reverse-proxying to a lightweight Go HTTP server.
- **Storage & State:** MinIO (or local disk) + SQLite/PostgreSQL.
- **Trade-off:** Simplest to run on a single VPS, but lacks global CDN edge caching unless fronted by a CDN.

---

## 8. Publish API Contract (Draft)

All Publish Plane endpoints require an author API key (`Authorization: Bearer <token>`) and are hosted on a separate control domain (e.g., `api.graphs.example.com`).

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/v1/graphs` | `POST` | Provisions a new `graph_id` and returns its URL + `manage_token` (or binds to caller's account). |
| `/v1/graphs/{graph_id}/releases` | `POST` | Initiates a release upload (accepts a `.tar.gz`/`.zip` bundle or returns presigned upload URLs) and atomically promotes `active_release` upon verification. |
| `/v1/graphs/{graph_id}/rollback` | `POST` | Atomically swaps `active_release` to a specified prior `release_hash`. |
| `/v1/graphs/{graph_id}` | `DELETE` | Marks `status: "deleted"` in the Pointer Store (immediately returning `404` at the edge) and queues object storage cleanup. |

---

## 9. Operational Considerations & Open Decisions

### Operational Guardrails
- **Bundle Quotas:** Enforce max bundle size (e.g., 50 MB), max file count (e.g., 2,000 files), and upload rate limits per API key.
- **Abuse & Takedown:** Setting `status: "suspended"` in the Pointer Store immediately disables a graph globally without deleting forensic artifacts.
- **Observability:** Log request counts, 4xx/5xx rates, and egress by `graph_id` in internal telemetry (never expose metrics publicly).

### Open Decisions for Engineering Alignment
1. **Cloud provider choice:** Cloudflare (R2 + Workers + KV) vs. AWS (S3 + CloudFront + KVS) vs. self-hosted?
2. **Mutable vs. immutable default:** Should `qst publish` update an existing `graph_id` in place (stable URL) or generate a fresh `graph_id` per publish?
3. **Iframe embedding:** Should `Content-Security-Policy` allow embedding graphs inside LMS platforms (e.g., Canvas) via `frame-ancestors`, or block framing by default?
4. **Consistency SLA on updates:** Is ~60s global propagation (Workers KV) acceptable for graph updates, or do we require immediate strong consistency?
5. **Upload mechanism:** Direct zip/tarball upload to the Publish API (simpler CLI, bounded by worker/API payload limits) vs. presigned multi-file object storage uploads (scales to very large media-heavy graphs)?
