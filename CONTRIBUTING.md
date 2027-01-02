# Contribute to Quest

This is for changing Quest itself. To add a graph to the public archive, see [`quest-graphs`](https://github.com/Carter907/quest-graphs/blob/main/CONTRIBUTING.md). To report a bug or suggest a feature, [open an issue](https://github.com/Carter907/quest/issues).

Changes to how graphs are read, checked or edited usually belong in [`qst`](https://github.com/Carter907/qst), which holds the engine. [Changing the engine](./AGENTS.md#changing-the-engine) has the steps.

## Set up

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

## Work on the web viewer

The viewer needs a graph to show, so build one as a website first:

```bash
make build-local && ./apps/local/bin/quest build ./examples/intro-graph   # makes ./public
make viewer-dev                                                            # then open http://localhost:5173
```

Edits in `apps/web-viewer` and `packages/qst-ui` appear immediately. To see edits to the graph, build it again and reload the page. To show a website in another folder, set `QST_DEV_SITE` to its path, either full or from the repository's root.

## Work on the local app

`quest serve` opens a folder of graphs in your browser, where you can also create graphs, open another folder, and write the learners and teaching styles that Claude uses. Read and Edit at the top of a graph switch between studying it and changing it. Run two terminals:

```bash
make build-local && ./apps/local/bin/quest serve ./examples   # prints a link
make local-dev                                                # then open that link with port 5173 instead of 4180
```

To try it without live reload, run only the first command and open its link. Without a folder, `quest serve` reopens the last one.

## Work on the graph hub

The hub lists the graphs of a library website, so build one and serve it on port 8000. Run two terminals:

```bash
make build-local && ./apps/local/bin/quest build --library ./examples --out /tmp/study
python3 -m http.server 8000 --directory /tmp/study
make hub-dev                                        # in the second one, then open http://localhost:5173
```

## Send a change

1. Read the [rules](./AGENTS.md#rules) for the part you're changing. [AGENTS.md](./AGENTS.md) also has a map of the folders.
2. Run `make check` and `make test`. If you changed code, run `make build` too.
3. Commit with `git commit -s`, and a subject such as `fix(site): correct the download link`. The hook from the setup refuses other formats.
4. Open a pull request to `main`. CI checks and tests it again.

If you change what a command, a button or a file does, update its page in [`docs/`](./docs) in the same pull request. `docs/USING_THE_VIEWER.md` and `docs/KNOWLEDGE_GRAPHS.md` have to keep their names, because websites that are already online link to them.
