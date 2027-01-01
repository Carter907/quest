# Plan: local app and MCP server

- **Status:** design agreed 2026-12-28. Studio is retired, and what is left is in phase 6.
- **Goal:** build graphs and curriculums by talking to Claude, then read and edit them in one local browser app that replaces Quest Studio, the desktop app.

## Decisions

| Question | Decision |
|---|---|
| Desktop or browser | Browser only. Studio stayed until the new app matched it, and is now retired. |
| Repository | This one, in `apps/local/`, so the app can reuse `qst-ui` and the editors from Studio. The engine has since [moved to `qst`](./ENGINE_MOVE.md). |
| First users | The maintainer, from a terminal. Keep machine-specific assumptions out, and add installers later. |
| Modes | One app with a switch, labelled Read and Edit. Reader hides the editing tools, and Studio adds them around the same page. |
| What it opens | A library folder that holds several graphs, directly or one folder down, such as `Maps/PostGIS`. Opening a single graph also works. The app can switch to any other folder on the computer, one library at a time. |
| Where Claude runs | Claude Code or Claude Desktop, through MCP. The app has no chat of its own. |
| MCP process | A separate command, so it works with the app closed |
| Learners and teaching styles | Two separate things. A learner is who is studying: background, goals, time and preferences. A teaching style is how to teach: tone, guide structure and question mix. |
| Style rules | A graph names a shared style. Its own style guide wins where they differ. |
| Claude's changes | The user approves a plan in chat, then Claude writes real files through validated tools |
| Renames and deletes | Preview first, then confirm |
| Tailored curriculums | Saved in the graph in today's format, with no personal details |
| Progress | One file per graph, as today, and not split by learner |
| Reader's notes | One file per graph, like progress. Claude can't read them through MCP, but previews of renames and deletes say how many a guide has. |
| Sharing | A Share button downloads the graph as a website, which the user puts online. `quest build` makes it from a terminal. `quest` never uploads anything. |
| Authoring instructions | Supplied by the MCP server. The `quest-knowledge-graph` skill becomes a pointer to it. |

## How it fits together

One new Go program, `quest`, has four commands. All use the engine in the [`qst`](https://github.com/Carter907/qst) repository:

- **`quest mcp`** is started by Claude Code or Claude Desktop.
- **`quest check [graph]`** runs the same checks as the server from a terminal. With `--publish`, it also checks [the public archive's rules](./PUBLIC_ARCHIVE.md#quest-check---publish).
- **`quest build [graph]`** makes the website that Share makes, in a folder. Building again removes only the files that it made before, which `.quest-build.json` in that folder lists. It refuses a folder that has files but no such list. With `--library`, it makes [one website from a folder of graphs](./PUBLIC_ARCHIVE.md#quest-build---library).
- **`quest serve [library]`** serves the browser app and its API, and sends file changes to the page as they happen. Edit mode lists the same problems as `quest check`, and refuses questions and curriculums that the MCP server would refuse.

`qst` stays. The web publishing tool that was planned alongside it has since been [removed](./PUBLIC_ARCHIVE.md), so `quest` now makes every website.

| Data | Location |
|---|---|
| Learners | `quest/learners/*.md` in the user's private config folder. Never written into a graph. |
| Recent folders | `quest/recent-folders.json` in the user's private config folder |
| When graphs were opened | `quest/opened-graphs.json` in the user's private config folder |
| Teaching styles | `<library>/.quest/styles/*.md`, tracked in Git |
| A graph's own rules | `.plans/style-guide.md` in the graph |
| Style choice, plan and approval | The graph's `.plans/` folder, so the graph format doesn't change |
| Progress | `.practice_history.json` in the graph |
| Reader's notes | `.notes.json` in the graph |

## Phases

### 1. Safe writes in the engine

The MCP server and an app can write to the same graph at once. Today there is no locking, and questions and progress are overwritten in place.

- [x] Use atomic writes for questions, progress, quizzes and curriculums.
- [x] Add a lock per graph that works across processes.
- [x] Reject a save if the file changed after it was read.
- [x] Add functions to create and save standalone quizzes.
- [x] Bring over any checks that only the skill's Python validators do.

### 2. MCP server

- [x] **Context:** list graphs, read guides, learners and styles, and get the authoring instructions.
- [x] **Learners and styles:** create and edit them.
- [x] **Planning:** save a plan and mark it approved. Approval covers the guides the plan lists, and `plans.CheckApproved` refuses any others.
- [x] **Writing:** create graphs, and create or edit guides, tours, questions, quizzes and curriculums. Content with mistakes is refused.
- [x] **Renames and deletes:** return a preview with a token. Confirming needs that token, which expires if the files, saved progress or notes change. Covers guides, questions, quizzes and curriculums.
- [x] **Limits:** touch only the library and the learner folder. Never publish or commit. A graph with a file that links outside the library is refused. The exceptions are a private temporary copy of the graph during a preview, and empty lock files in the user's cache folder on Windows.

### 3. Trial on a real graph

- [x] Build a graph with Claude from start to finish, and view it in Studio.
- [x] Reduce the skill to a pointer, and remove the Python validators once the checks match. `quest check` replaces them in a terminal.

### 4. Browser reader

- [x] **Library page:** `quest serve` lists the graphs: the five used last, then all of them by title, with a section for each folder. A library of ten or more has a filter, which looks in titles, folders, subjects and descriptions. The browser app is built into the program, so it runs from any folder.
- [x] **Graph data:** `quest serve` sends guides, questions, images and course files, and saves progress to the graph.
- [x] Reading, map, practice, quizzes and curriculums.
- [x] Live updates when files change.
- [x] Notes on passages of a guide.

### 5. Studio mode

- [x] Put Studio's calls to the desktop app behind one typed client.
- [x] Refuse a save if the file changed after the editor opened it.
- [x] Move the editors into a package that Studio and the local app share: `packages/qst-editor`.
- [x] Add editing to `quest serve`, at `/studio/<graph>`:
  - [x] Guides
  - [x] Questions
  - [x] Curriculums
  - [x] Graph settings
- [x] Add the switch between Reader and Studio. It keeps the open guide, quiz or curriculum.
- [x] Add a server-side folder browser, because a web page can't read a folder's real path. Create graphs from the library page.
- [x] Add screens for learners and teaching styles, as tabs of the library page. Each one is edited as Markdown. Only the app can delete one, after asking.
- [x] Record dictation in the browser and pass the audio to Whisper, which `quest serve` runs from the user's own folder, never from the library's.

### 6. Retire Studio

- [x] Check the new app against a list of Studio's features. Reading, practice, quizzes, curriculums, dictation, live updates and every editor match, because both apps share that code. The rest is below.
- [x] Close the gaps:
  - [x] **Downloads:** a `vX.Y.Z` tag builds them for Windows, macOS and Linux.
  - [x] **Recent folders:** `quest serve` without a folder reopens the last one, and Open Folder lists the others, up to ten in all.
  - [x] **Graphs with a broken file:** if a questions, quiz or curriculum file can't be read, the library page says so and opens the graph in Edit.
  - [x] **Graph settings:** a button beside the graph's title in Edit.
  - [x] **HTML course files:** pictures in the same folder load. Scripts are blocked on purpose.
- [ ] Try the downloads by hand:
  - [x] **Windows without WSL:** reading, editing, saving, live updates and `quest mcp` work on Windows 11 with Chrome. Dictation wasn't tried.
  - [ ] **macOS:** needs a volunteer with a Mac. Until then, releases only check that the Apple silicon download starts, and the Intel one has never been run.
- [x] Remove Studio and its build and release steps, after the maintainer agrees.

These differences are expected to stay:

- **Links to files outside the library:** a graph that has one is refused, and linked graph folders aren't listed, because a downloaded library could use them to show private files.
- **Closing with unsaved edits:** the browser shows its own warning, which can't offer to save.
- **Shortcuts:** Ctrl+O, Ctrl+R and, in Edit, Ctrl+scroll do what the browser does.

## Edge cases

- **Claude changes a guide with unsaved edits:** show the conflict. Never overwrite either version silently.
- **Other websites calling the local server:** listen on `127.0.0.1` only, check the `Host` and `Origin` headers, and require a session token. Never send CORS headers.
- **A tab left open after switching libraries:** refuse everything it asks for, so it can't change a graph with the same name in the new library. It works again once its library is reopened.
- **Graphs without an approved plan:** Claude can edit guides, but needs a short plan before it adds any. The user can add guides in Studio mode without one.
- **Studio still installed:** v0.13.0, its last release, doesn't lock files or refuse to save over newer ones, and saving a question drops the fields its editor doesn't show. Don't edit a graph in both apps at once.
- **Reused question IDs:** refuse an ID that exists. Catching deleted ones needs a record of retired IDs.

## Checks

Every phase must pass `make check`, `make test` and `make build`. Also confirm:

- **Phase 1:** two processes can write at once without losing data, and an interrupted write leaves the old file intact.
- **Phase 2:** an MCP client completes the full flow on a copy of a graph, including refused and outdated edits. The result passes `quest check`, and `quest build` makes a website from it.
- **Phases 4 and 5:** the app works in a real browser, including a Windows browser with the server in WSL.

## Known limit

The server can't prove that the user approved a plan. It relies on Claude to mark approval honestly.
