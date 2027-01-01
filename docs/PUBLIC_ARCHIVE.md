# Plan: public archive of graphs

- **Status:** design agreed 2026-12-31. The ticked [steps](#steps) are built.
- **Goal:** replace the upload service with a public archive. Authors send graphs as GitHub pull requests, and readers find them on a hub that looks like the landing page.

## How it fits together

```text
author ──> pull request ──> graphs repository ──> checks and review ──> merge
                                                                         │
                                                              quest build --library
                                                                         │
                       study.qstweb.org/calculus/  <── graphs, viewer and graphs.json
                                    ▲                          │
reader ──> graphs.qstweb.org (hub) ─┘ <── loads the list ──────┘
```

| Address | What it is | Made by |
|---|---|---|
| `qstweb.org` | Landing page | `apps/site` |
| `qstweb.org/catalog` | A few graphs picked by the maintainer | `apps/site` |
| `graphs.qstweb.org` | The hub, which lists every graph | `apps/hub`, new |
| `study.qstweb.org/<name>/` | The graphs themselves | `quest build --library`, run by the graphs repository |

## Decisions

### Archive and hub

| Question | Decision |
|---|---|
| Graphs that are already published | Start from scratch. Nothing is moved, and old addresses stop working at launch. |
| When the old system goes | First, so that nothing new has to support it |
| How graphs are submitted | A pull request to a public repository, with automatic checks and then human review. There is no upload server. |
| Hub and graphs on one address | Separate. A bad graph then can't act as a reader who is signed in to the hub, if it ever has accounts. Readers' progress is saved by address, so moving graphs later would lose it. |
| What the hub is | A React app of its own, in the landing page's style. `quest build` doesn't make it. |
| First version of the hub | Every graph by subject, with its title, description, authors and license. Graphs without a subject go under Other. |
| Catalog | A subset of the archive, and no longer a list of websites on any host |
| Search engines | May list the hub and every graph, since the archive is public. `quest build` still hides sites unless it gets `--allow-search`. |

### Commands

| Question | Decision |
|---|---|
| Command for several graphs | `quest build --library ./graphs --out site`. Building one graph and Share stay as they are, each with its own viewer. |
| HTML in guides and questions | Library sites show it as typed, so a guide can't show a fake sign-in form. Other sites and the local app don't change. |
| Missing course files | The publishing check and library builds warn and leave them out. Ordinary `quest check` still calls them errors. |
| Telling missing files from invalid ones | `qst` gives missing files their own code, because it defines validation |
| Where publishing rules live | `quest check --publish`, so authors run the same rules as the pull request. `quest build` doesn't apply them. |
| Licenses | Only the seven Creative Commons licenses that [`qst` knows](https://github.com/Carter907/qst/blob/main/docs/format.md#license) |
| Thin graphs | Warn. The reviewer decides. |
| Files that aren't part of the graph | Warn and list them, so authors can run the check on their real folder |
| Folders in a library that aren't graphs | Stop the build, so that a deleted manifest can't quietly take a graph offline |
| Size limits | 5 MB for each file and 50 MB for the graph |
| Images from other websites | Refuse. They can track readers, and can change after review. |

## `quest build --library`

```text
site/
  .nojekyll               lets GitHub Pages serve _viewer
  .quest-build.json       lists every file quest made, for all graphs
  graphs.json             what the hub and catalog show
  _viewer/assets/...      the only copy of the viewer
  calculus/index.html     loads ../_viewer/assets/
  calculus/data/...
```

- **`graphs.json`** has a format version. For each graph it gives the folder name, title, description, subjects, authors, license, and number of guides and questions. The hub is deployed separately, so only add fields.
- **Addresses** come from folder names: lowercase letters, numbers and single hyphens, such as `linear-algebra`. Any other name is refused, so none can clash with `_viewer` or `graphs.json`.
- **All or nothing.** A graph with errors stops the build. The message names the graph, and the old site stays as it was.
- **Every visible folder must be a graph**, directly inside the library. Hidden folders and `node_modules` are skipped. Unlike `quest serve`, graphs can't be one folder down.
- **Course files are always left out**, so `--include` is refused.
- **The output folder can't be in the library**, or the next build would take it for a graph. This includes the default, `public`, when the command runs in the library.
- **Links to files outside the library are refused**, as in `quest serve`.
- **`--allow-search`** applies to the whole site.
- **Removing a graph** removes its files on the next build, and leaves files that `quest` didn't make.
- **No home page** is made, because that's the hub's job.
- **Warnings** name their graph, and don't stop the build.

## `quest check --publish`

```bash
quest check --publish linear-algebra
```

It runs the ordinary checks, then these. It only reads, and exits with 1 if it finds errors.

**Errors:**

- No authors, or a license that isn't one of the seven
- A file or graph over the size limits, counting only files that are part of the graph
- An image whose content doesn't match its type
- An SVG with scripts, event handlers, `foreignObject` or outside links, because opening its address would run it on `study.qstweb.org`
- An image from another website, including reference-style Markdown images
- A curriculum link that isn't `http` or `https`. `qst` checks this for `sources`, but not for curriculums.
- A linked file or folder that is part of the graph

**Warnings:**

- A missing course file
- Files that would be public in the repository but aren't part of the graph, including hidden ones
- Fewer than five guides, no questions, or guides with no links between them
- HTML images, which library sites show as text
- A folder name that can't be an address. `quest build --library` refuses it.

**Details:**

- **Part of the graph** means the manifest, guides, questions, quizzes, curriculums, and the images that they show.
- **Course files** aren't part of it, so they don't count towards the sizes. Those that exist get the warning about other files, because they would be public.
- **Sizes** count a megabyte as a million bytes.
- **Ignored files:** it doesn't read `.gitignore`, because `quest` can't run Git. It also warns about files that Git would leave out.
- **Images in code samples** don't count, but those in Mermaid diagrams do. If it isn't clear whether something is a code sample, the image counts.
- **An SVG's DOCTYPE** can't have definitions, because they can hide scripts.

## Steps

Each is one commit in `quest`, unless it says otherwise.

### 1. Remove the old system

This changes only the code. The live service stays up, but can't be updated from here.

- [x] **Remove `qst-web`:** `apps/web-cli/`, and what only it uses in `packages/bundle/`, such as `WriteToDir`. It also previews viewer changes, so let `pnpm dev:viewer` read a folder made by `quest build` instead.
- [x] **Remove the Workers:** `apps/workers/` and `scripts/deploy-viewer.sh`.
- [x] **Keep one viewer build.** Drop the one for the top of a domain, so `isExport` and its branches go.
- [x] **Rewrite [WEB_PLATFORM.md](./WEB_PLATFORM.md)** around websites and the archive. Keep the rules that still apply, such as the data contracts for readers' progress.

Each commit also updates the Makefile, CI, `AGENTS.md`, the README and the commit hook where they name what it removes.

### 2. Add the commands

- [x] **In `qst`, give missing course files their own code.** Add `curriculum_missing_material` in `engine/curriculum/check.go`, still as an error. Other problems keep `curriculum_invalid_material`. `allowSavedMaterials` in `engine/workspace/save.go` must accept both, or editing a graph without its course files breaks.
- [x] **Update `qst` here**, once that commit is pushed.
- [x] **Add plain HTML to `packages/qst-ui/src/markdown.ts`.** One setting, off by default, covers every place that renders Markdown. It shows HTML as typed, hides comments, and allows only web and email links. A comment followed by a tag must hide only the comment. Escape the text shown when math can't be rendered, which isn't escaped today.
- [x] **Let graphs share a viewer.** Find the MathLive fonts beside the viewer's own files, not the graph's page. Turn on plain HTML when the page asks for it.
- [x] **Write library sites in `packages/bundle/`.** Split the file updating in `folder.go` from the list of files, so that one record covers all the graphs.
- [x] **Add `quest build --library`**, with docs.
- [x] **Add `quest check --publish`** in a new `apps/local/internal/publish/`, with docs.

### 3. Build the hub

- [ ] **Add `apps/hub/`:** a static React app with the landing page's header, footer and colors. It loads `graphs.json` and lists graphs by subject. It must show every value as plain text, and say so when the list can't be loaded.
- [ ] **Make the catalog a subset.** `pnpm catalog add calculus` copies a graph's details from `graphs.json`. The catalog page is still built ahead of time. Take out the old Calculus entry.
- [ ] **Link to the hub** from the landing page and catalog.

### 4. Launch

Each step here is public or can't be undone, so each needs the maintainer's yes.

- [ ] **Release `quest`** with the new commands, because the graphs repository runs a fixed release.
- [ ] **Create the graphs repository**, with one folder per graph and instructions for authors. Choose its name then.
- [ ] **Check pull requests.** A pull request may change only one graph's folder. Checks run without secrets, and never through `pull_request_target`.
- [ ] **Deploy `study.qstweb.org` on merge**, built with `--allow-search`. Its headers block scripts, forms and images from elsewhere, as a second layer if a check misses something. Only `graphs.json` may be read by other websites.
- [ ] **Deploy the hub**, then the catalog with its first picks.
- [ ] **Shut down the old service:** the Workers, their KV records and the R2 bucket. This deletes the published graphs for good.

## Checking it

- Run `make check`, `make test` and `make build` for every step.
- After phase 1, confirm that Share and `quest build` give the same website as before, apart from changes to the viewer's own files.
- Build a real graph and `examples/intro-graph` as a library, then use both in a browser: guides, images, the math editor and its fonts, HTML shown as text, and progress that survives a reload and stays separate.
- Remove a graph and build again. Then break one, and confirm that the site doesn't change.
- Run `--publish` on graphs that each break one rule.
- Open the hub with no graphs, with several, with a graph that has no subject, and with `graphs.json` missing.
- Before launch, send a good and a bad pull request from a second account.

## Later

The first version leaves room for these, but builds none of them:

| Idea | What it needs |
|---|---|
| A page for each graph, with its contents and changes over time | More fields in `graphs.json`, and the repository's history |
| Suggest a change | Links to the graph's folder, issues and pull requests on GitHub |
| Copy a graph to Quest | A download for each graph. Opening one in the local app needs a safe way to accept it. |
| Stars and comments | Sign-in, a database and moderation. This is the only one that needs a server, so it gets its own plan. |
| One look for the hub and the local app's library page | Move the graph list to `packages/qst-ui/` when the local app starts using it |
| Search on the hub | Worth adding once the list is long |
