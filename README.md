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

## For developers

- [CONTRIBUTING.md](./CONTRIBUTING.md): set up the code, run each app, and send a change
- [AGENTS.md](./AGENTS.md): codebase map and rules for changing the code
- [docs/LOCAL_APP.md](./docs/LOCAL_APP.md): how `quest` is designed
- [docs/WEB_PLATFORM.md](./docs/WEB_PLATFORM.md): how web publishing works and why
- [docs/RELEASING.md](./docs/RELEASING.md): releases, deploys, and how a change reaches readers

Licensed under the [GNU Affero General Public License v3.0](./LICENSE).
