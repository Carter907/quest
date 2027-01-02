# Local app and MCP server

How `quest` is designed, and why. It lets people build graphs with Claude, then read and edit them in a browser app on their own computer. For how to run it, see the [README](../README.md).

## The commands

All of them use the engine in the [`qst`](https://github.com/Carter907/qst) repository.

- **`quest serve [library]`** serves the browser app and its API, and sends file changes to the page as they happen. Edit lists the same problems as `quest check`, and refuses questions and curriculums that the MCP server would refuse.
- **`quest mcp <library>`** is started by Claude Code or Claude Desktop. It's a separate command, so it works with the app closed. The app has no chat of its own.
- **`quest check [graph]`** runs the same checks as the server from a terminal. With `--publish`, it also checks [the public archive's rules](./WEB_PLATFORM.md#what-quest-check---publish-checks).
- **`quest build [graph]`** makes the website that Share makes, in a folder. Building again removes only the files that it made before, which `.quest-build.json` in that folder lists. It refuses a folder that has files but no such list. With `--library`, it makes [one website from a folder of graphs](./WEB_PLATFORM.md#library-websites).

A library is a folder that holds graphs, directly or one folder down, such as `Maps/PostGIS`. Opening a single graph also works. The app opens one library at a time.

## Where data is kept

| Data | Location |
|---|---|
| Learners | `quest/learners/*.md` in the user's private config folder. Never written into a graph. |
| Recent folders | `quest/recent-folders.json` in the user's private config folder |
| When graphs were opened | `quest/opened-graphs.json` in the user's private config folder |
| Teaching styles | `<library>/.quest/styles/*.md`, tracked in Git |
| A graph's own rules | `.plans/style-guide.md` in the graph |
| Style choice, plan and approval | The graph's `.plans/` folder, so the graph format doesn't change |
| Progress | `.practice_history.json` in the graph, and not split by learner |
| Reader's notes | `.notes.json` in the graph |

A learner is who is studying: background, goals, time and preferences. A teaching style is how to teach: tone, guide structure and question mix. A graph names a shared style, and its own rules win where they differ.

## Rules for Claude's changes

- **The user approves a plan in chat first.** Approval covers the guides that the plan lists, and the server refuses to create any others. The user can add guides in Edit without a plan. The server can't prove that the user approved, so it relies on Claude to record that honestly.
- **Content with mistakes is refused.** The server supplies the writing instructions, from `apps/local/internal/mcpserver/instructions/`.
- **Renames and deletes need a preview first.** Confirming needs the preview's token, which expires if the files, saved progress or notes change.
- **Claude can't read a reader's notes.** Previews only say how many a guide has.
- **Curriculums made for a learner hold no personal details.**
- **The server touches only the library and the learner folder,** and never publishes or commits. The exceptions are a private temporary copy of the graph during a preview, and empty lock files in the user's cache folder on Windows.

## Edge cases

- **Two programs write at once:** saves are atomic, and each graph has a lock that works across processes. A save is refused if the file changed after it was read, so neither version is lost silently.
- **Other websites call the local server:** it listens on `127.0.0.1` only, checks the `Host` and `Origin` headers, and requires a session token. It never sends CORS headers.
- **A tab is left open after switching libraries:** everything it asks for is refused, so it can't change a graph with the same name in the new library. It works again once its library is reopened.
- **A graph has a broken questions, quiz or curriculum file:** the library page says so, and opens the graph in Edit.
- **A graph links to files outside the library:** it's refused, and linked graph folders aren't listed, because a downloaded library could use them to show private files.
- **Course files in HTML:** pictures in the same folder load. Scripts are blocked on purpose.
- **Question IDs:** an ID that exists is refused. IDs of deleted questions aren't recorded, so reusing one isn't caught.
- **The page is closed with unsaved edits:** the browser shows its own warning, which can't offer to save.

## Not tested yet

**macOS** needs a volunteer with a Mac. Releases only check that the Apple silicon download starts, and the Intel one has never been run. Dictation hasn't been tried on Windows.
