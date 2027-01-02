# Commands

Every command of `quest`. If it isn't [on your `PATH`](./USING_QUEST.md#set-it-up), run it as `./quest`, or `.\quest.exe` on Windows.

| Command | What it does |
|---|---|
| [`quest serve`](#quest-serve) | Opens a folder of graphs in your browser |
| [`quest check`](#quest-check) | Finds problems in a graph |
| [`quest build`](#quest-build) | Makes a website from a graph, or from a folder of them |
| [`quest mcp`](#quest-mcp) | Lets Claude work with your graphs |
| `quest version` | Prints the version |
| `quest help` | Prints a summary of this page |

Options can go before or after the folder. Every command exits with 0 if it worked, and 1 if it didn't.

## `quest serve`

```bash
quest serve ~/graphs            # open a folder of graphs, or one graph
quest serve                     # reopen the last folder
quest serve ~/graphs --port 8080
```

It prints a link to open, and runs until you press Ctrl+C. Only this computer can open the link.

| Option | What it does |
|---|---|
| `--port <number>` | Uses another port than 4180 |

## `quest check`

```bash
quest check my-graph
quest check                     # the graph in the current folder
quest check --publish my-graph
```

It looks for problems in guides, links, questions, quizzes and curriculums, and never changes anything. Errors have to be fixed before you can share the graph, and make the command exit with 1. Warnings don't. It can't tell whether an answer is right.

| Option | What it does |
|---|---|
| `--publish` | Also checks [the public archive's rules](./WEB_PLATFORM.md#what-quest-check---publish-checks), such as a license, sizes and safe images |

## `quest build`

```bash
quest build my-graph --out site
quest build my-graph --include .materials/week-1.pdf --include .materials/week-2.pdf
quest build --library ./graphs --out site --allow-search
```

It makes the same website as Share, in a folder that you then [upload to a host](./SHARING.md). Without a folder, it uses the current one. If a graph has errors, it makes nothing.

| Option | What it does |
|---|---|
| `--out <folder>` | Where to put the website. The default is `public`, in the current folder. |
| `--include <file>` | Adds a course file, by its path in the graph. Repeat it for each file. It doesn't work with `--library`. |
| `--allow-search` | Lets search engines list the website |
| `--library` | Makes [one website from every graph in a folder](./SHARING.md#put-several-graphs-on-one-website) |

Building again updates the folder, and leaves files you added alone. It refuses a folder that already has files it didn't make.

## `quest mcp`

```bash
claude mcp add --scope user quest -- /path/to/quest mcp /path/to/graphs
```

You don't run this one yourself. Claude Code or Claude Desktop starts it, once you [connect it](./WRITING_WITH_CLAUDE.md#connect-it).
