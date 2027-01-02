# Agent guide

Quest is one Go module and one pnpm workspace. It holds a local browser app with an MCP server, a web viewer, a landing site and a graph hub. Setup and everyday commands are in [CONTRIBUTING.md](./CONTRIBUTING.md).

## Map

| Folder | What it is |
|---|---|
| `packages/qst-ui/` | React and MobX: learner components, stores, grading, Markdown and styles, used by the local app and the web viewer. `components/viewer/` and `stores/viewer/` are the whole viewer, which each app gives its own data and way to save progress |
| `packages/qst-editor/` | React and MobX: the guide, question, curriculum and graph settings editors with their stores. Each app shows them with `components/Studio.tsx`, and gives `StudioStore` a `StudioClient` that reads and saves graphs |
| `packages/whisper/` | Go: turns recordings into text with whisper.cpp, for `quest serve` |
| `packages/bundle/` | Go: compiles a graph into the files that the web viewer reads, and into a whole website for Share and `quest build` |
| `apps/local/` | `quest`: the MCP server, `quest check`, `quest build` and `quest serve`, described in [docs/LOCAL_APP.md](./docs/LOCAL_APP.md) |
| `apps/local/frontend/` | The browser app that `quest serve` opens, built into the `quest` program |
| `apps/web-viewer/` | The learner app for websites made from graphs. Its build, `dist-export/`, works in any folder of any host and is built into the `quest` program |
| `apps/site/` | Landing page at qstweb.org and its `/catalog` page, built from `catalog.json`. [Updating it](./docs/WEB_PLATFORM.md#catalog) takes `pnpm catalog` and a deploy |
| `apps/hub/` | The page at graphs.qstweb.org that lists every graph in the public archive. It [reads `graphs.json`](./docs/WEB_PLATFORM.md#hub) from the archive's website when it opens |
| `examples/intro-graph/` | Small graph for manual testing |

**The engine** is in the [`qst`](https://github.com/Carter907/qst) repository, in `engine/`. This Go code loads, validates and edits graphs, questions, quizzes, curriculums, practice history, readers' notes, learners, teaching styles and plans. In this guide, `engine/` always means that folder. [Changing it](#changing-the-engine) takes a commit in `qst` first.

Read [docs/WEB_PLATFORM.md](./docs/WEB_PLATFORM.md) before changing `web-viewer` or `hub`. It has the privacy rules and data contracts.

## Rules

### Graphs and Go

- **`qst` defines graph syntax and validation.** Its [format guide](https://github.com/Carter907/qst/blob/main/docs/format.md) has the rules, including which files are guides. Read and check graphs with the engine, and don't write a second version of a rule here. If a rule looks wrong, raise it and fix it in `qst`.
- **Change the segment resolvers together.** `engine/graph/segments.go` and `packages/qst-ui/src/stores/segments.ts` share `engine/graph/testdata/segments.json`. Add a case there for every behavior change, then run `make sync-segments` to copy it to `packages/qst-ui`.
- **Keep segments as the author wrote them.** Resolve `## Heading` and `@id` to lines only for display and links. Never save resolved lines over the original.
- **Rename and delete guides through `engine/workspace`.** Renaming also updates questions, quizzes, curriculums, practice history and readers' notes. Deleting updates quizzes and curriculums, and can remove questions and their practice records, but keeps the notes. The places that name a guide are defined in [qst's format guide](https://github.com/Carter907/qst/blob/main/docs/format.md#study-files).
- **Never lose a reader's notes.** They can't be redone like answers. `engine/journal` and `packages/qst-ui/src/stores/viewer/browserNotes.ts` follow the same rules: refuse to save over a newer version, and never write over notes that can't be read.
- **Keep app code out of the engine.** Pages and requests belong in `apps/local/internal/`, and dictation in `packages/whisper`.
- **Keep other sites out of `quest serve`.** Every `/api/` route goes through the checks in `apps/local/internal/webserver/webserver.go`: this computer only, no other host or origin, and the session cookie. Never add CORS headers. Whisper is the only program it may start, through `packages/whisper`, and never one found in a library. Routes for a graph go in `newOpenLibrary` in `library.go`, which also refuses pages left open from another library.

### Interface

- **Check every app after a `qst-ui` change.** Editing uses `StudioStore` in `qst-editor`, while the web viewer and reading in the local app share `stores/viewer/viewerStore.ts`, so a shared change often needs an edit in both stores.
- **Resolve image paths the same way in every app.** `packages/qst-ui/src/imagePaths.ts` follows `packages/bundle/media.go`, so an image that loads on this computer also loads once published.
- **Keep authoring out of `qst-ui`.** It belongs in `qst-editor`, whose components wrap the shared ones and extend them through props such as `extraTabs`. CodeMirror is a dependency of `qst-editor` only.
- **Keep requests to the server out of `qst-editor`.** Its components get their store from `useStudio()`, and reach files only through `StudioClient`.
- **Use `makeObservable` in `LayoutStore` and `CurriculumStore`.** `qst-editor` subclasses them, and `makeAutoObservable` doesn't support subclassing.
- **Use the color tokens in `packages/qst-ui/src/styles/tokens.css`.** Don't hardcode colors. JavaScript that needs a value, like the Mermaid renderer, calls `readCssToken()`.
- **Check the landing site and the hub together.** They share `packages/qst-ui/src/styles/landing.css`.
- **Load heavy libraries on demand.** MathLive, Compute Engine and Mermaid must stay out of the viewer's first download.

### Generated files

- **Icons:** edit `packages/qst-ui/assets/brand/`, then run `make sync-brand`. `make check` fails if the copies differ.
- **Segment cases:** `packages/qst-ui/src/stores/testdata/segments.json` is a copy from the version of `qst` in `go.mod`. Run `make sync-segments` to update it. `make check` and CI fail if it differs.

## Changing the engine

1. Change and test it in `qst`, following the `AGENTS.md` there. To try it with `quest` first, run `go work init . ../qst` here, if both repositories are in the same folder. Never commit `go.work`, or a `replace` line in `go.mod`.
2. Once the commit is pushed, run `go get github.com/Carter907/qst@<commit>` and `go mod tidy` here. It doesn't need a release.
3. Run `make sync-segments`, then the [checks](#checks).

## Adding a request to the editors

1. Write and test the logic in [the engine](#changing-the-engine).
2. Add a route in `apps/local/internal/webserver/`.
3. In `packages/qst-editor/src/`, add it to `StudioClient` with its types in `models.ts`. No check compares those types with Go's, so match them by hand.
4. Add it to `ServerClient` in `apps/local/frontend/src/studioClient.ts`, and call it from a store as `client.yourMethod()`.

## Checks

Before showing a change, run `make check` and `make test`. Run `make build` too if you changed code.

- **Add tests** when you change parsing, validation, bundling, saving or grading.
- **Run Vite production builds one at a time.** Each can use over 2 GB of memory. `pnpm -r --workspace-concurrency=1 --if-present run build` does this.

## Releases

[qst's versioning rules](https://github.com/Carter907/qst/blob/main/docs/versioning.md) also cover `quest`: how to choose a version number, what counts as a breaking change, and how to tag. [docs/RELEASING.md](./docs/RELEASING.md) has the steps. Only tag a release when the user asks.

- **Check tags the way `qst` does.** `scripts/check-release-tag.sh` is a copy of the script in `qst`, so change both together.
- **New manifest formats** go in the table in [qst's format guide](https://github.com/Carter907/qst/blob/main/docs/format.md#format-version), with the first version of `quest` that supports them.

## Commits

Use `git commit -s` and Conventional Commits with a concise subject and no changelog body. Split by subsystem and leave out unrelated uncommitted edits, including those in files you also changed.
