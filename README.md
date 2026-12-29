# Quest

Quest turns a folder of Markdown and YAML files into an interactive study space, with linked guides, practice questions, quizzes and study plans. Your files stay on your computer in formats you can open anywhere.

- **Quest Studio** is a desktop app for writing and studying graphs offline.
- **`qst-web`** publishes a graph as an unlisted website that anyone with the link can study, with no account.

See it at [qstweb.org](https://qstweb.org).

## Use Quest Studio

1. Download Studio for macOS, Windows or Linux from the [latest release](https://github.com/Carter907/quest/releases/latest).
2. Open a folder that holds a graph, or create a new one.

A graph folder looks like this:

```text
my-graph/
├── manifest.yaml        # title, scopes and rules (qst.yaml and quest.yaml also work)
├── guides/*.md          # study guides
├── items.yaml           # practice questions
├── quizzes/*.yaml       # standalone quizzes
├── curriculums/*.yaml   # study plans
└── .materials/          # PDFs and handouts
```

**Dictation is optional.** To answer essay questions by voice in Studio or `quest serve`, put [whisper.cpp](https://github.com/ggml-org/whisper.cpp)'s `whisper-cli` and a model file in `qst-studio/stt` inside your system's config folder, or set `WHISPER_BIN` and `WHISPER_MODEL`. It runs offline.

## Develop

You need:

- **Go** 1.27+
- **Node.js** 22+ and **pnpm** 12+
- **Wails v2**, for Studio: `go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.1`
- **On Linux**, for Studio: `libgtk-3-dev` and `libwebkit2gtk-4.1-dev`

Set up once:

```bash
pnpm install
git config core.hooksPath .githooks   # checks commit messages
```

| Command | What it does |
|---|---|
| `make studio-dev` | Run Studio with live reload |
| `make viewer-dev` | Run the web viewer with live reload |
| `make local-dev` | Run the local browser app with live reload |
| `make site-dev` | Run the landing site with live reload |
| `make check` | Type checks and `go vet` |
| `make test` | All TypeScript and Go tests |
| `make build` | Build every frontend, `qst-web` and `quest` |

### Work on the web viewer

The viewer needs a graph to show, so run two terminals:

```bash
go run ./apps/web-cli/cmd/qst-web dev ./examples/intro-graph   # serves the graph
make viewer-dev                                                # then open http://localhost:5173
```

Edits in `apps/web-viewer` and `packages/qst-ui` appear immediately. Reload the page to see edits to the graph. If you change the `qst-web` port, set `QST_DEV_DATA_URL` to match.

### Work on the local app

`quest serve` opens a folder of graphs in your browser, where you can also create graphs, open another folder, and write the learners and teaching styles that Claude uses. Read and Edit at the top of a graph switch between studying it and changing it. It's unfinished, so Quest Studio still has features that it lacks. Run two terminals:

```bash
make build-local && ./apps/local/bin/quest serve ./examples   # prints a link
make local-dev                                                # then open that link with port 5173 instead of 4180
```

To try it without live reload, run only the first command and open its link. Without a folder, `quest serve` reopens the last one.

## Publish a graph

```bash
make build                                                        # builds the viewer and qst-web
./apps/web-cli/bin/qst-web dev ./my-graph                         # preview at http://127.0.0.1:4173
./apps/web-cli/bin/qst-web build ./my-graph --standalone --out ./site   # export for any static host
./apps/web-cli/bin/qst-web publish ./my-graph                     # publish to a Quest web host
```

Publishing needs a host's address and publisher key, in `QST_WEB_API_URL` and `QST_WEB_API_KEY`. Run `qst-web help` for the other commands.

## Deploy

- **Landing site:** `make site-preview` to test it, then `make site-deploy`.
- **Viewer and Workers:** see [Deploying](./docs/WEB_PLATFORM.md#deploying).
- **Studio:** push a `studio-vX.Y.Z` tag, and GitHub Actions builds the downloads and the release.

## More

- [docs/USING_THE_VIEWER.md](./docs/USING_THE_VIEWER.md): how to read, practice and save progress in the web viewer
- [docs/KNOWLEDGE_GRAPHS.md](./docs/KNOWLEDGE_GRAPHS.md): what a knowledge graph is, for learners
- [AGENTS.md](./AGENTS.md): codebase map and rules for changing the code
- [docs/WEB_PLATFORM.md](./docs/WEB_PLATFORM.md): how web publishing works and why

Licensed under the [GNU General Public License v3.0](./LICENSE).
