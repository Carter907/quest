# Quest

Quest turns a folder of Markdown and YAML files into an interactive study space, with linked guides, practice questions, quizzes and study plans. Your files stay on your computer in formats you can open anywhere.

- **`quest`** opens your graphs in your browser, to study and edit them offline, and lets Claude help you write them. It can also turn a graph into a website that you put online yourself.
- **`qst-web`** is for running your own Quest web host. It publishes graphs there as unlisted websites.

See it at [qstweb.org](https://qstweb.org).

## Use Quest

1. Download `quest` from the [latest release](https://github.com/Carter907/quest/releases/latest), and unpack it:

   | System | File |
   |---|---|
   | Windows | `quest-windows-amd64.zip` |
   | macOS with Apple silicon | `quest-darwin-arm64.tar.gz` |
   | macOS with Intel | `quest-darwin-amd64.tar.gz` |
   | Linux | `quest-linux-amd64.tar.gz` |

2. In a terminal, go to the unpacked folder and run `./quest serve` with the folder that holds your graphs, such as `./quest serve ~/graphs`. Next time, `./quest serve` reopens it.
3. Open the link it prints. The link works until you stop `quest` with Ctrl+C.

A graph folder looks like this:

```text
my-graph/
├── manifest.yaml        # title, scopes and rules (quest.yaml also works)
├── guides/*.md          # study guides
├── items.yaml           # practice questions
├── quizzes/*.yaml       # standalone quizzes
├── curriculums/*.yaml   # study plans
└── .materials/          # PDFs and handouts
```

**The first time,** your system may warn that it doesn't know the developer, because the downloads aren't signed. On Windows, choose More info, then Run anyway. On macOS, choose Open Anyway in System Settings, under Privacy & Security.

**To write graphs with Claude Code,** run `claude mcp add quest -- /path/to/quest mcp /path/to/graphs`.

**Dictation is optional.** To answer essay questions by voice, put [whisper.cpp](https://github.com/ggml-org/whisper.cpp)'s `whisper-cli` and a model file in `qst-studio/stt` inside your system's config folder, or set `WHISPER_BIN` and `WHISPER_MODEL`. It runs offline.

**Quest Studio,** the earlier desktop app, is retired and gets no more fixes. `quest` opens the same folders.

## Share a graph

A shared graph is a website that anyone with the link can read and practice with, with no account.

1. Open the graph in `quest`, and click **Share** beside its title. In a narrow window, the button is only in Read.
2. Tick the course files to include. Only share files you have the right to. The others show as unavailable. Images in your guides are always included.
3. Click **Download website**.
4. Create a free [Netlify](https://app.netlify.com) account, add a project, and drop in the ZIP file. When Netlify asks, publish it publicly.
5. If you want a different name in the link, change it before you send the link to anyone.

Any other host for static websites works too, in any folder of the site. Some need you to unzip the file first. The website needs a host, so opening its `index.html` on your computer shows nothing.

To make the website in a terminal, run `quest build` in the graph's folder. It writes the website to a folder named `public`, or to the one you give with `--out`. It lists the course files it left out, and `--include` adds one by its path in the graph, such as `--include .materials/week-1.pdf`.

- **To update it,** share the graph again or run `quest build` again, and upload the result to the same site. On Netlify, drop it on the project's Deploys page. Keep the same address, because a new one breaks the old link and readers lose their progress.
- **Anyone with the link can open it.** Search engines are asked not to list it, unless you allow them when you share, or with `--allow-search`.
- **Your own progress and notes are never included.**
- **Large course files can be a problem.** [Netlify suggests](https://docs.netlify.com/start/quickstarts/netlify-drop-quickstart/) staying under 50 MB in total and 10 MB for each file. The website itself takes about 15 MB, before your images and course files.
- **Free Netlify sites show a [Powered by Netlify badge](https://docs.netlify.com/manage/projects/powered-by-netlify-badge/).** Newer free accounts can't turn it off, but each reader can close it.

## Develop

You need:

- **Go** 1.27+
- **Node.js** 22.19+ and **pnpm** 12+

Set up once:

```bash
pnpm install
git config core.hooksPath .githooks   # checks commit messages
```

| Command | What it does |
|---|---|
| `make viewer-dev` | Run the web viewer with live reload |
| `make local-dev` | Run the local browser app with live reload |
| `make site-dev` | Run the landing site with live reload |
| `make check` | Type checks, `go vet`, and checks that copied files match |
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

`quest serve` opens a folder of graphs in your browser, where you can also create graphs, open another folder, and write the learners and teaching styles that Claude uses. Read and Edit at the top of a graph switch between studying it and changing it. Run two terminals:

```bash
make build-local && ./apps/local/bin/quest serve ./examples   # prints a link
make local-dev                                                # then open that link with port 5173 instead of 4180
```

To try it without live reload, run only the first command and open its link. Without a folder, `quest serve` reopens the last one.

## Publish to a Quest web host

To put one graph online, [share it](#share-a-graph) instead. This is for a host that you run yourself.

```bash
make build                                                        # builds the viewer and qst-web
./apps/web-cli/bin/qst-web dev ./my-graph                         # preview at http://127.0.0.1:4173
./apps/web-cli/bin/qst-web build ./my-graph --standalone --out ./site   # the website that Share makes, with every course file
./apps/web-cli/bin/qst-web publish ./my-graph                     # publish to a Quest web host
```

Publishing needs a host's address and publisher key, in `QST_WEB_API_URL` and `QST_WEB_API_KEY`. Each graph gets an unlisted address that stays the same when you publish again.

- **To undo an update,** run `qst-web rollback ./my-graph`.
- **To show the graph inside another website,** such as Canvas, add `--allow-embed https://canvas.example.edu` when you publish.

Run `qst-web help` for the other commands.

## Deploy

- **Landing site:** `make site-preview` to test it, then `make site-deploy`.
- **Viewer and Workers:** see [Deploying](./docs/WEB_PLATFORM.md#deploying).
- **`quest`:** push a `vX.Y.Z` tag, following [the versioning rules](https://github.com/Carter907/qst/blob/main/docs/versioning.md). GitHub Actions builds the downloads, starts them on Linux, Windows and macOS, then publishes the release. To test the downloads without publishing, run the "Release quest" workflow by hand.

## More

- [docs/USING_THE_VIEWER.md](./docs/USING_THE_VIEWER.md): how to read, practice and save progress in the web viewer
- [docs/KNOWLEDGE_GRAPHS.md](./docs/KNOWLEDGE_GRAPHS.md): what a knowledge graph is, for learners
- [AGENTS.md](./AGENTS.md): codebase map and rules for changing the code
- [docs/WEB_PLATFORM.md](./docs/WEB_PLATFORM.md): how web publishing works and why

Licensed under the [GNU Affero General Public License v3.0](./LICENSE).
