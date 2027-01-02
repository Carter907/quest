# Web platform

How graphs get onto the web, why it works this way, and the rules that keep readers safe.

Authors can make a website from a graph and host it themselves, or send the graph to the [public archive](#public-archive).

## Websites for any host

Share in `quest` downloads a graph as a website in a ZIP, and `quest build` writes the same website to a folder. The author uploads it to any static host. It holds the viewer, built from [`apps/web-viewer`](../apps/web-viewer), and the graph's data. [`bundle.go`](../packages/bundle/bundle.go) compiles the data, and [`site.go`](../packages/bundle/site.go) puts the two together.

- **It works in any folder.** Files load from relative addresses, and guide links look like `#/guide/Loops`, because a static host can't send every address to one page.
- **Progress and notes stay in the reader's browser.** There are no accounts. Readers can export and import them to move devices.
- **Progress belongs to the website's address and folder.** Graphs in different folders of one host are saved apart, and an updated website keeps its readers' progress. Moving it to another address starts them again.
- **Each website keeps the viewer it was made with.** A fix to the viewer reaches readers only after a new `quest` release, when the author makes and uploads the website again.
- **The author chooses the course files.** All are left out unless they're ticked in Share, or named with `--include`.
- **Search engines are asked to stay away.** Only the page's `robots` meta tag does this, and the author can remove it when sharing, or with `quest build --allow-search`.
- **Uploading is up to the author.** `quest` never sends a graph anywhere, and never holds a host's key. The host sets the response headers.

## Public archive

Authors send graphs as pull requests to [`quest-graphs`](https://github.com/Carter907/quest-graphs). After checks and human review, merging one publishes it. There is no upload server.

| Address | What it is | Deployed by |
|---|---|---|
| `qstweb.org` | Landing page, from [`apps/site`](../apps/site) | `make site-deploy` |
| `qstweb.org/catalog` | [Graphs picked by the maintainer](#catalog) | `make site-deploy` |
| `graphs.qstweb.org` | [A hub](#hub) that lists every graph in the archive, from [`apps/hub`](../apps/hub) | `make hub-deploy` |
| `study.qstweb.org/<name>/` | The graphs, sharing one copy of the viewer | A merge in `quest-graphs` |

- **The hub and the graphs have separate addresses.** A bad graph then can't act as a reader who is signed in to the hub, if it ever has accounts. Readers' progress is saved by address, so moving the graphs would lose it.
- **Search engines may list the hub and every graph,** because the archive is public.
- **Checks on pull requests run without secrets,** and never through `pull_request_target`.

It uses two commands: [`quest build --library`](#library-websites) makes the website, and [`quest check --publish`](#what-quest-check---publish-checks) applies the archive's rules, so authors can run the same checks as their pull request.

## Library websites

`quest build --library ./graphs --out site` makes one website from a folder of graphs. [`library.go`](../packages/bundle/library.go) puts it together:

```text
site/
  .nojekyll               lets GitHub Pages serve _viewer
  .quest-build.json       lists every file quest made, for all graphs
  graphs.json             what the hub and catalog show
  _viewer/assets/...      the only copy of the viewer
  calculus/index.html     loads ../_viewer/assets/
  calculus/data/...
```

- **HTML in guides and questions shows as typed.** All the graphs share one address, so a script in one could change readers' progress in another, or show a fake sign-in form.
- **`graphs.json`** has a format version. For each graph it gives the folder name, title, description, subjects, authors, license, and number of guides and questions.
- **Addresses** come from folder names: lowercase letters, numbers and single hyphens, such as `linear-algebra`. Any other name is refused, so none can clash with `_viewer` or `graphs.json`.
- **All or nothing.** A graph with errors stops the build. The message names the graph, and the old site stays as it was. Warnings don't stop it.
- **Every visible folder must be a graph,** directly inside the library, so that a deleted manifest can't quietly take a graph offline. Hidden folders and `node_modules` are skipped. Unlike in `quest serve`, graphs can't be one folder down.
- **Course files are always left out,** so `--include` is refused. Missing ones are only a warning.
- **The output folder can't be in the library,** or the next build would take it for a graph. This includes the default, `public`, when the command runs in the library.
- **Links to files outside the library are refused,** as in `quest serve`.
- **`--allow-search`** applies to the whole site.
- **Removing a graph** removes its files on the next build, and leaves files that `quest` didn't make.
- **No home page** is made, because that's the hub's job.

## What `quest check --publish` checks

It runs the ordinary checks, then these. It only reads, and exits with 1 if it finds errors. `quest build` doesn't apply these rules.

**Errors:**

- No authors, or a license that isn't one of the seven Creative Commons licenses that [`qst` knows](https://github.com/Carter907/qst/blob/main/docs/format.md#license)
- A file over 5 MB, or a graph over 50 MB, counting only files that are part of the graph
- An image whose content doesn't match its type
- An SVG with scripts, event handlers, `foreignObject` or outside links, because opening its address would run it on `study.qstweb.org`
- An image from another website, including reference-style Markdown images. It can track readers, and can change after review.
- A curriculum link that isn't `http` or `https`. `qst` checks this for `sources`, but not for curriculums.
- A linked file or folder that is part of the graph

**Warnings:**

- A missing course file, which the ordinary check calls an error
- Files that would be public in the repository but aren't part of the graph, including hidden ones
- Fewer than five guides, no questions, or guides with no links between them
- HTML images, which library websites show as text
- A folder name that can't be an address, which `quest build --library` refuses

**Details:**

- **Part of the graph** means the manifest, guides, questions, quizzes, curriculums, and the images that they show.
- **Course files** aren't part of it, so they don't count towards the sizes. Those that exist get the warning about other files, because they would be public.
- **Sizes** count a megabyte as a million bytes.
- **Ignored files:** it doesn't read `.gitignore`, because `quest` can't run Git. It also warns about files that Git would leave out.
- **Images in code samples** don't count, but those in Mermaid diagrams do. If it isn't clear whether something is a code sample, the image counts.
- **An SVG's DOCTYPE** can't have definitions, because they can hide scripts.

## Hub

The hub lists every graph in the archive by subject. When it opens, it reads `https://study.qstweb.org/graphs.json`, so new graphs appear without deploying it again. The catalog is a short list that the maintainer picks.

- **The list isn't trusted.** Its text comes from many authors. [`library.ts`](../apps/hub/src/library.ts) checks every value, and the page shows them as plain text.
- **Graph links come only from folder names** that could be addresses in a library, and license links only go to creativecommons.org.
- **A graph that can't be shown is left out,** so it doesn't hide the others. If none can be, the page says that the list didn't load, not that the archive is empty.
- **`study.qstweb.org` must let other websites read `graphs.json`,** with an `Access-Control-Allow-Origin` header on that file only.
- **Its headers allow data only from `study.qstweb.org`.** They also block inline scripts and styles, so keep `style` attributes out of `index.html`. They are in [`_headers`](../apps/hub/public/_headers).

## Catalog

[`catalog.json`](../apps/site/catalog.json) lists graphs that the maintainer picked from the archive for `qstweb.org`. `pnpm catalog` changes it by copying each graph's title, description and subjects from `https://study.qstweb.org/graphs.json`. A graph is named by its folder in the archive.

```bash
pnpm catalog add linear-algebra      # list a graph
pnpm catalog refresh                 # copy the latest details of every graph
pnpm catalog remove linear-algebra
```

Nothing here runs by itself. After a listed graph's title, description or subjects change in the archive:

1. Run `pnpm catalog refresh`.
2. Commit `catalog.json`, then run `make site-deploy`. Pushing doesn't deploy the site.

Changes to guides and questions need neither.

- **Only graphs with subjects can be listed.** The hub puts the others under Other, but the catalog has no such heading.
- **Use the same subject names in every graph.** Each name gets its own heading, and only differences in case are ignored, so "Math" and "Mathematics" would be two. `pnpm catalog` points out new headings and lists the ones already there.
- **Take a graph off the catalog before it leaves the archive.** No check looks for dead links, but `pnpm catalog refresh` reports a graph that isn't in the archive, and keeps it listed.
- **The archive's list isn't trusted.** Its text comes from many authors. [`catalog.ts`](../apps/site/src/catalog.ts) checks every value, links come only from folder names, and pages must show the values as plain text.
- **The list is part of the built page.** [`catalogHtml.ts`](../apps/site/src/catalogHtml.ts) writes it into `qstweb.org/catalog` when the site is built. A graph appears under each of its subjects.

## Privacy and safety

- **A website runs what its author wrote,** except a library website. HTML in guides and questions isn't removed, so scripts in it can run. Websites in different folders of one address share the browser's storage, so put only graphs you trust on the same one.
- **Everything in a website is public to anyone with its address.** That includes every image that the graph's text links to inside the graph's folder. Images from other websites stay as links, so those websites can see who reads the graph.
- **Keep inline scripts out of the viewer.** The theme script is a separate file, so that a host, including the archive, can block inline scripts with its headers.

## Data contracts

Published websites keep the viewer and data they were made with, but readers' browsers carry over to newer code, and the hub and catalog are deployed apart from the graphs. A change can pass every test here and still lose a reader's progress or break the hub.

| Contract | Defined in | Must match |
|---|---|---|
| Website data files and `manifest.json` | [`bundle.go`](../packages/bundle/bundle.go) | [`models.ts`](../packages/qst-ui/src/models.ts) |
| `graphs.json` | [`library.go`](../packages/bundle/library.go) | [`library.ts`](../apps/hub/src/library.ts) in the hub and [`catalog.ts`](../apps/site/src/catalog.ts) in the site, which refuse another `schema_version` |
| Saved reader progress | [`storage.ts`](../packages/qst-ui/src/storage.ts) | Progress already in readers' browsers, and backups that readers exported |
| Readers' notes | [`browserNotes.ts`](../packages/qst-ui/src/stores/viewer/browserNotes.ts) | Notes already in readers' browsers, and [`journal.go`](https://github.com/Carter907/qst/blob/main/engine/journal/journal.go) in `qst`, because backups from the local app use the same format |

- **Keep shared websites updatable.** Their readers' progress is saved under names from `progressKey()` in `storage.ts`, so a new version must still find it.
- **Only add fields to `graphs.json`,** because the hub and catalog are deployed separately from the graphs.
- **Never publish local details.** The bundle structs leave out the graph's location on disk, raw source and modified times. They also nest shared engine types such as `QuizItemDTO`, so a field added there is published too.
- **Keep the release hash repeatable.** `release_hash` in `manifest.json` must be the same for the same content, so leave timestamps and random values out of it.
- **Compile strictly.** `Compile` uses `LoadFullStrict` and refuses source files that link outside the graph. The local app loads tolerantly because the author is still editing.

## Ideas for later

None of these is planned yet, but the current design leaves room for them:

- **A page for each graph on the hub,** with its contents and changes over time. It needs more fields in `graphs.json`.
- **Suggesting a change** from a graph's page, through links to GitHub.
- **Copying a graph to Quest.** The local app needs a safe way to accept a download.
- **Stars and comments.** These need sign-in, a database and moderation, so they need a plan of their own.
- **Search on the hub,** once the list is long.
