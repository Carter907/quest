# Web platform

How graphs get onto the web, why it works this way, and the rules that keep readers safe.

Today, authors make a website from a graph and host it themselves. A public archive of graphs is [planned](#planned-public-archive) but not built. Graphs that the old upload service published at `<graph-id>.qstweb.org` stay online until the archive launches, but the code here can't update them.

## Websites for any host

Share in `quest` downloads a graph as a website in a ZIP, and `quest build` writes the same website to a folder. The author uploads it to any static host. It holds the viewer, built from [`apps/web-viewer`](../apps/web-viewer), and the graph's data. [`bundle.go`](../packages/bundle/bundle.go) compiles the data, and [`site.go`](../packages/bundle/site.go) puts the two together.

- **It works in any folder.** Files load from relative addresses, and guide links look like `#/guide/Loops`, because a static host can't send every address to one page.
- **Progress and notes stay in the reader's browser.** There are no accounts. Readers can export and import them to move devices.
- **Progress belongs to the website's address and folder.** Graphs in different folders of one host are saved apart, and an updated website keeps its readers' progress. Moving it to another address starts them again.
- **Each website keeps the viewer it was made with.** A fix to the viewer reaches readers only after a new `quest` release, when the author makes and uploads the website again.
- **The author chooses the course files.** All are left out unless they're ticked in Share, or named with `--include`.
- **Search engines are asked to stay away.** Only the page's `robots` meta tag does this, and the author can remove it when sharing, or with `quest build --allow-search`.
- **Uploading is up to the author.** `quest` never sends a graph anywhere, and never holds a host's key. The host sets the response headers.

## Planned: public archive

**Not online yet.** [The plan](./PUBLIC_ARCHIVE.md) has the decisions, checks and steps.

Authors will send graphs as pull requests to a public repository. After checks and human review, merging one publishes it.

| Address | What it is | Built? |
|---|---|---|
| `qstweb.org` | Landing page, from [`apps/site`](../apps/site) | Yes |
| `qstweb.org/catalog` | Graphs picked by the maintainer | Yes, as a [list of websites on any host](#catalog). It will list only graphs from the archive. |
| `graphs.qstweb.org` | [A hub](#hub) that lists every graph in the archive, from [`apps/hub`](../apps/hub) | Yes, but not online yet |
| `study.qstweb.org/<name>/` | The graphs, sharing one copy of the viewer | No |

The commands that it needs are built:

- **`quest build --library`** makes [one website from a folder of graphs](./PUBLIC_ARCHIVE.md#quest-build---library), with a `graphs.json` that lists them. [`library.go`](../packages/bundle/library.go) puts it together.
- **`quest check --publish`** applies [the archive's rules](./PUBLIC_ARCHIVE.md#quest-check---publish), so authors can run the same checks as their pull request.

**HTML in guides and questions shows as typed** on library websites. All the graphs there share one address, so a script in one could change readers' progress in another.

## Hub

The hub lists every graph in the archive by subject. When it opens, it reads `https://study.qstweb.org/graphs.json`, so new graphs appear without deploying it again. The catalog is a short list that the maintainer picks.

- **The list isn't trusted.** Its text comes from many authors. [`library.ts`](../apps/hub/src/library.ts) checks every value, and the page shows them as plain text.
- **Graph links come only from folder names** that could be addresses in a library, and license links only go to creativecommons.org.
- **A graph that can't be shown is left out,** so it doesn't hide the others. If none can be, the page says that the list didn't load, not that the archive is empty.
- **`study.qstweb.org` must let other websites read `graphs.json`,** with an `Access-Control-Allow-Origin` header on that file only.
- **Its headers allow data only from `study.qstweb.org`.** They also block inline scripts and styles, so keep `style` attributes out of `index.html`. They are in [`_headers`](../apps/hub/public/_headers).

## Catalog

[`catalog.json`](../apps/site/catalog.json) lists graphs that the maintainer picked for `qstweb.org`, on any host. `pnpm catalog` changes it by copying each graph's title, description and subjects from the `data/manifest.json` on its website.

```bash
pnpm catalog add https://example.com/calculus/   # list a graph
pnpm catalog refresh                             # copy the latest details of every graph
pnpm catalog remove https://example.com/calculus/
```

Nothing here runs by itself. After changing a listed graph's title, description or subjects:

1. Make the website again, and upload it to the same address.
2. Run `pnpm catalog refresh`. If it says `No change`, the host may still be serving the old files, so wait and run it again.
3. Commit `catalog.json`, then run `make site-deploy`. Pushing doesn't deploy the site.

Changes to guides and questions need only the first step.

- **Only graphs with subjects can be listed.** Add them in the graph's settings, then upload the website again first.
- **Use the same subject names in every graph.** Each name gets its own heading, and only differences in case are ignored, so "Math" and "Mathematics" would be two. `pnpm catalog` points out new headings and lists the ones already there.
- **Listing a graph gives its address away for good.** Removing it from the catalog doesn't take the website down or make its address secret again.
- **Take a graph off the catalog before you take its website down.** No check looks for dead links, but `pnpm catalog refresh` reports a graph that it can't read, and keeps it listed.
- **Other websites aren't trusted.** [`catalog.ts`](../apps/site/src/catalog.ts) checks every value, and pages must show them as plain text.
- **The list is part of the built page.** [`catalogHtml.ts`](../apps/site/src/catalogHtml.ts) writes it into `qstweb.org/catalog` when the site is built. A graph appears under each of its subjects.
- **Search engines can find the catalog page,** and follow its links to every listed graph. Each website still asks them not to list it, unless its author allowed that.

## Privacy and safety

- **A website runs what its author wrote,** except a library website. HTML in guides and questions isn't removed, so scripts in it can run. Websites in different folders of one address share the browser's storage, so put only graphs you trust on the same one.
- **Everything in a website is public to anyone with its address.** That includes every image that the graph's text links to inside the graph's folder. Images from other websites stay as links, so those websites can see who reads the graph.
- **Keep inline scripts out of the viewer.** The theme script is a separate file, so that a host, including the planned archive, can block inline scripts with its headers.

## Data contracts

Published websites keep the viewer and data they were made with, but readers' browsers and the catalog carry over to newer code. A change can pass every test here and still lose a reader's progress or break the catalog.

| Contract | Defined in | Must match |
|---|---|---|
| Website data files and `manifest.json` | [`bundle.go`](../packages/bundle/bundle.go) | [`models.ts`](../packages/qst-ui/src/models.ts), and [`catalog.ts`](../apps/site/src/catalog.ts) for the title, description and subjects |
| `graphs.json` | [`library.go`](../packages/bundle/library.go) | [`library.ts`](../apps/hub/src/library.ts), which refuses another `schema_version` |
| Saved reader progress | [`storage.ts`](../packages/qst-ui/src/storage.ts) | Progress already in readers' browsers, and backups that readers exported |
| Readers' notes | [`browserNotes.ts`](../packages/qst-ui/src/stores/viewer/browserNotes.ts) | Notes already in readers' browsers, and [`journal.go`](https://github.com/Carter907/qst/blob/main/engine/journal/journal.go) in `qst`, because backups from the local app use the same format |

- **Keep shared websites updatable.** Their readers' progress is saved under names from `progressKey()` in `storage.ts`, so a new version must still find it.
- **Don't rename or move the catalog's fields.** It reads `manifest.json` from websites made by older and newer versions of `quest`.
- **Only add fields to `graphs.json`,** because the hub will be deployed separately from the graphs.
- **Never publish local details.** The bundle structs leave out the graph's location on disk, raw source and modified times. They also nest shared engine types such as `QuizItemDTO`, so a field added there is published too.
- **Keep the release hash repeatable.** `release_hash` in `manifest.json` must be the same for the same content, so leave timestamps and random values out of it.
- **Compile strictly.** `Compile` uses `LoadFullStrict` and refuses source files that link outside the graph. The local app loads tolerantly because the author is still editing.
