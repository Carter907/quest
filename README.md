# Quest

Quest turns a folder of Markdown and YAML files into an interactive study space, with linked guides, practice questions, quizzes and study plans. Your files stay on your computer in formats you can open anywhere.

`quest` opens your graphs in your browser, to study and edit them offline, and lets Claude help you write them. It can also turn a graph into a website that you put online yourself.

See it at [qstweb.org](https://qstweb.org).

## Use Quest

1. Download `quest` for Windows, macOS or Linux from the [latest release](https://github.com/Carter907/quest/releases/latest), and unpack it.
2. Open a terminal in the unpacked folder, and run it with a folder for your graphs:

   ```bash
   mkdir graphs
   ./quest serve graphs        # on Windows: .\quest.exe serve graphs
   ```

3. Open the link it prints, and click **New Graph…**.

If your system blocks the program, or you're not sure which file to download, see [Set it up](./docs/USING_QUEST.md#set-it-up).

To study a graph that someone else made, you don't need to install anything. Pick one at [graphs.qstweb.org](https://graphs.qstweb.org).

## Share a graph

Click **Share** in the app to download your graph as a website, then put it on any web host. You can also build it in a terminal, or send it to the [public archive](https://github.com/Carter907/quest-graphs). [Sharing a graph](./docs/SHARING.md) explains each way.

## Learn more

| Page | What it covers |
|---|---|
| [What is a knowledge graph?](./docs/KNOWLEDGE_GRAPHS.md) | The idea, and how to study with one |
| [Using the viewer](./docs/USING_THE_VIEWER.md) | Reading, notes, the map, practice and saved progress |
| [Using Quest](./docs/USING_QUEST.md) | Setup, editing graphs, and where your files are |
| [Writing with Claude](./docs/WRITING_WITH_CLAUDE.md) | Connecting Claude, and making a graph together |
| [Sharing a graph](./docs/SHARING.md) | Every way to put a graph online |
| [Commands](./docs/COMMANDS.md) | Every command and option |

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
| `make hub-dev` | Run the graph hub with live reload |
| `make check` | Type checks, `go vet`, and checks that copied files match |
| `make test` | All TypeScript and Go tests |
| `make build` | Build every frontend and `quest` |

### Work on the web viewer

The viewer needs a graph to show, so build one as a website first:

```bash
make build-local && ./apps/local/bin/quest build ./examples/intro-graph   # makes ./public
make viewer-dev                                                            # then open http://localhost:5173
```

Edits in `apps/web-viewer` and `packages/qst-ui` appear immediately. To see edits to the graph, build it again and reload the page. To show a website in another folder, set `QST_DEV_SITE` to its path, either full or from the repository's root.

### Work on the local app

`quest serve` opens a folder of graphs in your browser, where you can also create graphs, open another folder, and write the learners and teaching styles that Claude uses. Read and Edit at the top of a graph switch between studying it and changing it. Run two terminals:

```bash
make build-local && ./apps/local/bin/quest serve ./examples   # prints a link
make local-dev                                                # then open that link with port 5173 instead of 4180
```

To try it without live reload, run only the first command and open its link. Without a folder, `quest serve` reopens the last one.

### Work on the graph hub

The hub lists the graphs of a library website, so build one and serve it on port 8000. Run two terminals:

```bash
make build-local && ./apps/local/bin/quest build --library ./examples --out /tmp/study
python3 -m http.server 8000 --directory /tmp/study
make hub-dev                                        # in the second one, then open http://localhost:5173
```

## Deploy

- **Landing site:** `make site-preview` to test it, then `make site-deploy`.
- **Graph hub:** `make hub-preview`, then `make hub-deploy`.
- **`quest`:** push a `vX.Y.Z` tag, following [the versioning rules](https://github.com/Carter907/qst/blob/main/docs/versioning.md). GitHub Actions builds the downloads, starts them on Linux, Windows and macOS, then publishes the release. To test the downloads without publishing, run the "Release quest" workflow by hand.

## For developers

- [AGENTS.md](./AGENTS.md): codebase map and rules for changing the code
- [docs/LOCAL_APP.md](./docs/LOCAL_APP.md): how `quest` is designed
- [docs/WEB_PLATFORM.md](./docs/WEB_PLATFORM.md): how web publishing works and why

Licensed under the [GNU Affero General Public License v3.0](./LICENSE).
