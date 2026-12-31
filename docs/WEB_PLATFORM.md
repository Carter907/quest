# Web platform

How Quest publishes a knowledge graph to the web, why it works this way, and the rules that keep it safe. Schemas, routes, limits and flags live in the code, linked throughout.

## How it fits together

```text
qst-web publish ──> publish-api ──> KV pointer: graph ID -> active release
       │                                          │
       └── presigned uploads ──> R2 files         │
                                    │             │
learner ──> <graph-id>.qstweb.org ──> edge-router ┘
```

| Part | Job |
|---|---|
| [`apps/web-cli`](../apps/web-cli) | Compiles a workspace into JSON and media, previews it and publishes it |
| [`apps/workers/publish-api`](../apps/workers/publish-api/src/index.ts) | Creates graphs, signs uploads, switches releases and deletes old ones |
| [`apps/workers/edge-router`](../apps/workers/edge-router/src/index.ts) | Serves each graph's subdomain from R2 |
| [`apps/web-viewer`](../apps/web-viewer) | The learner app, shared by every published graph |

A release holds only data. The viewer is uploaded separately under its own version, so its large math libraries and fonts aren't copied into every graph. Websites that people share from `quest` hold both, as [described below](#websites-for-any-host).

## Decisions

- **Each graph gets its own subdomain.** Browsers then keep each graph's progress and security policy separate, and root-relative paths like `/assets/app.js` work unchanged.
- **Graphs are unlisted, not private.** The 128-bit random graph ID is the only protection: anyone with the link can read the graph and share it. The [catalog](#catalog) lists only graphs that the maintainer adds.
- **The graph ID stays the same and the release hash changes.** Shared links survive edits. `qst-web publish --new` creates a separate graph instead.
- **Publishing switches one pointer.** Files upload under a new release hash first, then one KV write makes them live. Rollback points back to an earlier release without moving files.
- **Updates may take about a minute.** KV is eventually consistent, which is fine for study material and avoids running a database.
- **Uploads go straight to R2.** Presigned URLs keep large media out of the Worker's memory and time limits.
- **Serving and publishing are separate Workers.** The public one never needs the publisher key or the upload credentials.
- **Progress and notes stay in the learner's browser.** There are no accounts. Learners can export and import them to move devices.

## Websites for any host

Share in `quest`, `quest build` and `qst-web build --standalone` all make a whole website, which its author uploads to any static host. The rest of this guide is about `qstweb.org` and hosts like it, except where it names these websites. [`site.go`](../packages/bundle/site.go) makes them from the viewer's export build, `apps/web-viewer/dist-export/`.

- **They work in any folder.** Files load from relative addresses, and guide links look like `#/guide/Loops`, because a static host can't send every address to one page.
- **Progress belongs to the website's address and folder.** Two graphs on one host stay apart, and an updated website keeps its readers' progress. Moving it to another address starts them again.
- **Each website keeps the viewer it was made with.** A fix reaches its readers only when the author shares the graph again.
- **The author chooses the course files.** `quest` leaves them all out unless they're ticked, or named with `--include`. `qst-web` includes them all.
- **Search engines are asked to stay away.** Only the viewer's `robots` meta tag does this, and the author can remove it when sharing, or with `quest build --allow-search`. The host sets every header, so the rules below about headers don't apply.
- **Uploading is up to the author.** `quest` never sends a graph anywhere, and never holds a host's key.

## Catalog

[`catalog.json`](../apps/site/catalog.json) lists graphs that the maintainer picked for `qstweb.org`, on any host. `pnpm catalog` changes it by copying each graph's title, description and subjects from the `data/manifest.json` on its website.

```bash
pnpm catalog add https://example.com/calculus/   # list a graph
pnpm catalog refresh                             # copy the latest details of every graph
pnpm catalog remove https://example.com/calculus/
```

Nothing here runs by itself. After changing a listed graph's title, description or subjects:

1. Publish the graph again, and note the release hash that `qst-web publish` prints.
2. Run `pnpm catalog refresh`, and check that it prints the same hash. An update can take about a minute to reach the graph's website, so if the hash is different, wait and refresh again.
3. Commit `catalog.json`, then run `make site-deploy`. Pushing doesn't deploy the site.

Changes to guides and questions need only the first step. Rolling a graph back can change its details too, so refresh after that as well.

- **Only graphs with subjects can be listed.** Add them in the graph's settings, then publish it again first.
- **Use the same subject names in every graph.** Each name gets its own heading, and only differences in case are ignored, so "Math" and "Mathematics" would be two. `pnpm catalog` points out new headings and lists the ones already there. For a new subject, start with the names that the graph's settings suggest.
- **Listing a graph gives its address away for good.** Removing it from the catalog doesn't make the address secret again. To hide a graph on a Quest web host, take it off the catalog and deploy the site, then run `qst-web delete` and `qst-web publish --new`. The new address starts readers' progress again.
- **Take a graph off the catalog before you delete or suspend it.** Neither one changes the catalog, so its link would lead to a "Not Found" page. No check looks for dead links, but `pnpm catalog refresh` reports a graph that it can't read, and keeps it listed.
- **Publish a listed graph from the same folder each time.** `qst-web` remembers each graph by its folder's full path, in `published.json` in the user's config folder ([`store.go`](../apps/web-cli/internal/publish/store.go)). From a moved folder or another computer, `publish` creates a separate graph, and says `Published new graph` instead of `Updated`. The catalog keeps the old one, and `pnpm catalog refresh` finds nothing wrong.
- **To publish from a new place, bring the record along first.** Change the path in `published.json`, or copy the graph's record to the other computer. It holds the manage token, so keep it private. If the record is lost, add `--graph-id` with the first part of the graph's address, and use the publisher key. Do that every time, because it doesn't save a new record.
- **Other websites aren't trusted.** [`catalog.ts`](../apps/site/src/catalog.ts) checks every value, and pages must show them as plain text.
- **The list is part of the built page.** [`catalogHtml.ts`](../apps/site/src/catalogHtml.ts) writes it into `qstweb.org/catalog` when the site is built. A graph appears under each of its subjects.
- **Search engines can find the catalog page.** It links to every listed graph, but Google and Bing are still told not to show the graphs themselves.

## Privacy and security rules

- **Use one wildcard TLS certificate.** A certificate per graph would list every graph ID in public Certificate Transparency logs.
- **Return the same 404 whenever a graph can't be served.** Unknown, malformed, pending, suspended and deleted graphs all use `genericNotFoundResponse()`, so nobody can test which IDs exist.
- **Send the security headers on every edge response.** They're built in [`headers.ts`](../apps/workers/shared/src/headers.ts). `Referrer-Policy: no-referrer` matters most, because it keeps the secret URL from reaching sites a guide links to.
- **Keep graphs out of search.** The `X-Robots-Tag` header and the viewer's `robots` meta tag ask for this with `noindex`. `robots.txt` must let Google and Bing in, because they obey `noindex` only on pages they can read. It blocks every other crawler, so one that finds a link could still list a graph's address, but not its content.
- **Keep the script policy at `'self'`.** Don't add inline scripts or `unsafe-eval`. This is why the theme script is a separate file.
- **Block framing by default.** Only HTTPS origins listed in a graph's `embed_origins` may embed it.
- **Keep the R2 bucket private.** Learners reach files only through `edge-router`.
- **Never store a manage token in a workspace.** The CLI saves it in the user's config folder ([`store.go`](../apps/web-cli/internal/publish/store.go)), and the server keeps only a hash. Compare secrets with `timingSafeEqual()`.
- **Only the publisher key can suspend or restore a graph.** Publishing to a suspended graph doesn't bring it back.
- **Leave `auth_policy` in the KV record.** It's always `null` today and is reserved for per-graph access control.

## Data contracts

The CLI, viewer and Workers are deployed separately, and published graphs keep their old files. A change can pass every test here and still break a graph that's already live.

| Contract | Defined in | Must match |
|---|---|---|
| Release files and `manifest.json` | [`bundle.go`](../packages/bundle/bundle.go) | [`models.ts`](../packages/qst-ui/src/models.ts), and [`catalog.ts`](../apps/site/src/catalog.ts) for the title, description and subjects |
| KV records and publish API | [`types.ts`](../apps/workers/shared/src/types.ts) | [`client.go`](../apps/web-cli/internal/publish/client.go) |
| Allowed file types | `allowedMaterialExtensions` in `bundle.go` | `ALLOWED_DATA_EXTENSIONS` in [`validation.ts`](../apps/workers/shared/src/validation.ts), and `imageTypes` in [`files.go`](../apps/local/internal/webserver/files.go) for images |
| Saved learner progress | [`storage.ts`](../packages/qst-ui/src/storage.ts) | Progress already in learners' browsers |
| Learners' notes | [`browserNotes.ts`](../packages/qst-ui/src/stores/viewer/browserNotes.ts) | Notes already in learners' browsers, and [`journal.go`](https://github.com/Carter907/qst/blob/main/engine/journal/journal.go) in `qst`, because backups from the local app use the same format |

- **Keep shared websites updatable.** Their readers' progress is saved under names from `progressKey()` in `storage.ts`, so a new version must still find it.
- **Add fields instead of changing them.** Give each new field a safe default in [`provider.ts`](../apps/web-viewer/src/data/provider.ts), because older releases won't have it.
- **Bump `SchemaVersion` for a breaking change.** The viewer doesn't check the version, so it must also keep reading older releases.
- **Never publish local details.** The bundle structs leave out file paths, raw source and modified times. They also nest shared engine types such as `QuizItemDTO`, so a field added there is published too.
- **Keep the release hash repeatable.** The same content must always give the same hash, so leave timestamps and random values out of it.
- **Compile strictly.** The CLI uses `LoadFullStrict` and refuses source files that link outside the workspace. `quest` loads tolerantly because the author is still editing.

## Caching

The release hash or viewer version is part of every edge cache key, so a new release never serves stale files and nothing needs purging. Browsers recheck `manifest.json`, `items.json` and `index.html` on every load, and keep `/assets/*` for a year. Guides, quizzes and media are cached for an hour, so a learner may briefly see an old guide after an update.

## Deploying

- **Workers:** copy each `wrangler.example.toml` to `wrangler.toml`, which Git ignores, and fill in your own values. The publish API's secrets are listed in its example file.
- **Viewer:** run `./scripts/deploy-viewer.sh <version>`. It makes that version the latest only when `QST_WEB_API_URL` and `QST_WEB_API_KEY` are set. Graphs follow the latest viewer unless pinned to a version.
- **Cleanup:** a daily job deletes releases older than the retention period, except each graph's active and previous ones.
