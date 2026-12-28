# Agent guide

Quest is one Go module and one pnpm workspace. It holds a desktop app (Studio), a command-line publisher, a local MCP server, a web viewer, Cloudflare Workers and a landing site. Setup and everyday commands are in [README.md](./README.md).

## Map

| Folder | What it is |
|---|---|
| `packages/qst-core/` | Go: loads, validates and edits graphs, questions, quizzes, curriculums, practice history, learners, teaching styles and plans |
| `packages/qst-ui/` | React and MobX: learner components, stores, grading, Markdown and styles, used by Studio and the web viewer. `components/viewer/` and `stores/viewer/` are the whole viewer, which each app gives its own data and way to save progress |
| `packages/qst-editor/` | React and MobX: the guide, question, curriculum and graph settings editors with their stores. Each app shows them with `components/Studio.tsx`, and gives `StudioStore` a `StudioClient` that reads and saves graphs |
| `packages/whisper/` | Go: turns recordings into text with whisper.cpp, for Studio and `quest serve` |
| `apps/studio/` | Wails desktop app. `app.go` is the API the frontend calls, and `internal/` holds desktop-only code |
| `apps/studio/frontend/` | Studio's window: its start screen, folder dialogs, shortcuts and `WailsClient`, around the `qst-editor` components |
| `apps/web-cli/` | `qst-web`: compiles, previews and publishes a graph |
| `apps/local/` | `quest`: the MCP server, `quest check` and `quest serve`, planned in [docs/LOCAL_APP.md](./docs/LOCAL_APP.md) |
| `apps/local/frontend/` | The browser app that `quest serve` opens, built into the `quest` program |
| `apps/web-viewer/` | The learner app served for every published graph |
| `apps/workers/` | `publish-api`, `edge-router` and their `shared/` code |
| `apps/site/` | Landing page at qstweb.org |
| `examples/intro-graph/` | Small graph for manual testing |

Read [docs/WEB_PLATFORM.md](./docs/WEB_PLATFORM.md) before changing `web-cli`, `web-viewer` or `workers`. It has the privacy rules and data contracts.

## Rules

### Graphs and Go

- **The `qst` CLI defines graph syntax and validation.** Match its behavior here. If the CLI looks wrong, raise it and fix it there first, then align `quest`.
- **Find guide files the way `qst` does.** [qst's format guide](https://github.com/Carter907/qst/blob/main/docs/format.md#guide-files) defines the rule. `packages/qst-core/graph/testdata/guide_files.json` is a copy of the examples in `qst`, so change both together.
- **Change the segment resolvers together.** `packages/qst-core/graph/segments.go` and `packages/qst-ui/src/stores/segments.ts` share `packages/qst-core/graph/testdata/segments.json`. Add a case there for every behavior change.
- **Keep segments as the author wrote them.** Resolve `## Heading` and `@id` to lines only for display and links. Never save resolved lines over the original.
- **Rename and delete guides through `packages/qst-core/workspace`.** Renaming also updates questions, quizzes, curriculums and practice history. Deleting updates quizzes and curriculums, and can remove questions and their practice records. The places that name a guide are defined in [qst's format guide](https://github.com/Carter907/qst/blob/main/docs/format.md#study-files).
- **Keep desktop code out of `qst-core`.** Dialogs, the file watcher and audio belong in `apps/studio/internal/`, and dictation in `packages/whisper`.
- **Pause the watcher before Studio writes.** Any `app.go` method that changes visible workspace files calls `a.suppressWatcher()` first, or Studio treats its own save as an outside edit. Hidden files like `.practice_history.json` are already ignored.

- **Keep other sites out of `quest serve`.** Every `/api/` route goes through the checks in `apps/local/internal/webserver/webserver.go`: this computer only, no other host or origin, and the session cookie. Never add CORS headers. Whisper is the only program it may start, through `packages/whisper`, and never one found in a library. Routes for a graph go in `newOpenLibrary` in `library.go`, which also refuses pages left open from another library.

### Interface

- **Check every app after a `qst-ui` change.** Studio uses `StudioStore` in `qst-editor`, while the web viewer and the local app share `stores/viewer/viewerStore.ts`, so a shared change often needs an edit in both stores.
- **Resolve image paths the same way in every app.** `packages/qst-ui/src/imagePaths.ts` follows `apps/web-cli/internal/bundle/media.go`, so an image that loads on this computer also loads once published.
- **Keep authoring out of `qst-ui`.** It belongs in `qst-editor`, whose components wrap the shared ones and extend them through props such as `extraTabs`. CodeMirror is a dependency of `qst-editor` only.
- **Keep desktop code out of `qst-editor`.** Its components get their store from `useStudio()`, and reach files only through `StudioClient`.
- **Use `makeObservable` in `LayoutStore` and `CurriculumStore`.** `qst-editor` subclasses them, and `makeAutoObservable` doesn't support subclassing.
- **Use the color tokens in `packages/qst-ui/src/styles/tokens.css`.** Don't hardcode colors. JavaScript that needs a value, like the Mermaid renderer, calls `readCssToken()`.
- **Load heavy libraries on demand.** MathLive, Compute Engine and Mermaid must stay out of the viewer's first download.

### Generated files

- **`apps/studio/frontend/wailsjs/`:** run `make studio-bindings` instead of editing it.
- **App icons and favicons:** edit `packages/qst-ui/assets/brand/`, then run `make sync-brand`. `make check` fails if the copies differ.

## Adding a Studio backend method

1. Write and test the logic in `packages/qst-core/`, or in `apps/studio/internal/` if it's desktop-only.
2. Expose it on `App` in `apps/studio/app.go`.
3. Run `make studio-bindings`.
4. In `packages/qst-editor/src/`, add it to `StudioClient` with its types in `models.ts`. Then add it to `WailsClient` in `apps/studio/frontend/src/backend/`, and to `ServerClient` in `apps/local/frontend/src/studioClient.ts` with a route in `apps/local/internal/webserver/`.
5. Call it from a store as `client.yourMethod()`. Only `wailsClient.ts` may import `wailsjs/`, because the local app gives the editors `ServerClient` instead.

## Checks

Before showing a change, run `make check` and `make test`. Run `make build` too if you changed code.

- **Add tests** when you change parsing, validation, bundling, saving or grading.
- **Run Vite production builds one at a time.** Each can use over 2 GB of memory. `pnpm -r --workspace-concurrency=1 --if-present run build` does this.

## Commits

Use `git commit -s` and Conventional Commits with a concise subject and no changelog body. Split by subsystem and leave out unrelated uncommitted edits, including those in files you also changed.
