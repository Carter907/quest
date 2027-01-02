# Using Quest

`quest` is one program. It opens your graphs in your browser, where you can study and edit them, and everything stays on your computer. This page covers setting it up, opening and editing graphs, and where your files are.

To let Claude write with you, see [Writing with Claude](./WRITING_WITH_CLAUDE.md). To put a graph online, see [Sharing a graph](./SHARING.md). Every command is in [Commands](./COMMANDS.md).

## Set it up

1. Download `quest` from the [latest release](https://github.com/Carter907/quest/releases/latest), and unpack it:

   | System | File |
   |---|---|
   | Windows | `quest-windows-amd64.zip` |
   | macOS with Apple silicon | `quest-darwin-arm64.tar.gz` |
   | macOS with Intel | `quest-darwin-amd64.tar.gz` |
   | Linux | `quest-linux-amd64.tar.gz` |

2. Open a terminal in the unpacked folder, and run `quest` with a folder for your graphs. The folder can be empty.

   ```bash
   mkdir graphs
   ./quest serve graphs        # on Windows: .\quest.exe serve graphs
   ```

3. Open the link it prints. The link works until you stop `quest` with Ctrl+C.

**The first time,** your system may warn that it doesn't know the developer, because the downloads aren't signed. On Windows, choose More info, then Run anyway. On macOS, choose Open Anyway in System Settings, under Privacy & Security.

**To run it from any folder,** put the program in a folder on your `PATH`. On macOS and Linux, `/usr/local/bin` usually works. On Windows, add the folder that holds `quest.exe` to `Path`, under "Edit environment variables for your account". You can then type `quest` instead of `./quest`, as the rest of these pages do.

**To update,** replace the program with the one from a newer release. `quest version` says which one you have. Your graphs, progress and notes stay as they are.

## Open your graphs

The folder you open is your **library**. Its graphs can be directly inside it, or one folder down, such as `Maps/PostGIS`. You can also open a single graph.

- `quest serve` without a folder reopens the last one.
- **Open Folder…** switches to another folder, and lists the ones you used before.
- **New Graph…** makes an empty graph in the library.
- **Teaching styles** and **Learners** are for [writing with Claude](./WRITING_WITH_CLAUDE.md#teaching-styles-and-learners).

If a `.kng` file holds the graph, unpack it first with `qst free`. [`qst`](https://github.com/Carter907/qst) is a separate program for working with graphs in a terminal. You don't need it for anything else here.

## Read and edit

**Read** and **Edit**, at the top of a graph, switch between studying it and changing it. Read works as described in [Using the viewer](./USING_THE_VIEWER.md).

In Edit:

| To change | Do this |
|---|---|
| A guide's text | Open the guide, and click **Edit** above it |
| Its size, tags, prerequisites or smaller guides | Use the **Details** tab on the right while you edit the guide |
| The list of guides | Click **+** above the list to add one. Right-click a guide to rename, move or delete it. |
| Practice questions | Use the **Author** tab on the right |
| Curriculums | Open **Curriculums**. Click **+** to add one, or **Edit** to change the open unit. |
| The title, subjects, authors, license, sizes and tours | Click the settings button beside the graph's title |
| Quizzes | Edit the files in `quizzes/`, or ask Claude. The app can't edit them yet. |

The bottom right corner says whether the graph is valid. Click it to see the problems, which are the same ones that `quest check` finds.

You can also edit the files in any text editor. The app shows the changes within a couple of seconds. If a file changes while you're editing it in the app, `quest` asks which version to keep.

## What is in a graph

A graph is a folder of Markdown and YAML files. This is one way to lay it out. Guides can go in other folders, such as one for each topic:

```text
my-graph/
├── manifest.yaml        # title, scopes and rules (quest.yaml also works)
├── guides/*.md          # study guides
├── items.yaml           # practice questions
├── quizzes/*.yaml       # standalone quizzes
├── curriculums/*.yaml   # study plans
└── .materials/          # PDFs and handouts
```

To write these files by hand, see:

- **Guides and the manifest:** the [format guide](https://github.com/Carter907/qst/blob/main/docs/format.md)
- **Questions and quizzes:** [their fields and types](../apps/local/internal/mcpserver/instructions/practice.md)
- **Curriculums:** [their fields](../apps/local/internal/mcpserver/instructions/curriculums.md)

The last two pages are the instructions that Claude gets, so they also describe its tools.

## Where your files are

| What | Where |
|---|---|
| Your answers and progress | `.practice_history.json` in the graph |
| Your notes | `.notes.json` in the graph |
| Claude's plans, and the graph's own style guide | `.plans/` in the graph |
| Teaching styles | `.quest/styles/` in the library |
| Learners | `quest/learners/` in your settings folder |
| The list of folders you opened | `quest/recent-folders.json` in your settings folder |

Your settings folder is `%AppData%` on Windows, `~/Library/Application Support` on macOS, and usually `~/.config` on Linux.

**To back up,** copy your library and the `learners` folder. Names that start with a dot are hidden on macOS and Linux, so check that your copy includes them.

**If you share a graph's folder yourself,** leave out `.practice_history.json`, `.notes.json` and anything in `.materials/` that isn't yours to share. Websites made with Quest already leave out your progress and notes.

## Answer essays by voice

Dictation is optional, and runs on your computer. It needs [whisper.cpp](https://github.com/ggml-org/whisper.cpp)'s `whisper-cli` program and a model file, such as `ggml-base.en.bin`.

Put both in `qst-studio/stt` inside your settings folder, or set `WHISPER_BIN` and `WHISPER_MODEL` to their paths.

## If something goes wrong

- **"can't use port 4180":** another program uses it, perhaps another `quest`. Run `quest serve --port 4181`.
- **The link stopped working:** each start of `quest` makes a new one, so open the link it printed last.
- **A graph isn't in the list:** it needs a `manifest.yaml`, and can't be more than one folder down.
- **A graph opens only for editing:** one of its question, quiz or curriculum files can't be read. The library page says which.
