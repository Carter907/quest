<p align="center">
  <img src="build/appicon.png" alt="Quest Studio Icon" width="96" height="96" />
</p>

<h1 align="center">Quest Studio (<code>qst-studio</code>)</h1>

<p align="center">
  A fast, local-first desktop studio for <strong><a href="https://github.com/Carter907/qst"><code>qst</code></a></strong> knowledge graphs—author and validate guides, visualize learning paths, build line-anchored active-recall questions, and study through graph-aware practice, standalone quizzes, and structured curriculums. Built with <strong>Wails v2 (Go)</strong>, <strong>React 19 (TypeScript)</strong>, <strong>MobX</strong>, and <strong>Tailwind CSS v4</strong>.
</p>

---

## Installation

Download the latest prebuilt binary for your platform from **[GitHub Releases](https://github.com/Carter907/qst-studio/releases)**:

| Platform | Artifact | Notes |
| :--- | :--- | :--- |
| **Linux (`x86_64`)** | `qst-studio-linux-amd64.tar.gz` | Extract and run `./qst-studio`. Requires GTK 3 and WebKitGTK 4.1 (`libgtk-3-0t64` and `libwebkit2gtk-4.1-0` on Ubuntu 24.04+). |
| **Windows (`x86_64`)** | `qst-studio-windows-amd64-installer.exe` or `qst-studio-windows-amd64.zip` | Use the NSIS installer for Start Menu/Desktop shortcuts (includes WebView2 bootstrapper), or extract the portable `.zip`. |
| **macOS (`Universal`)** | `qst-studio-darwin-universal.zip` | Unzip and move `qst-studio.app` to Applications. Unsigned builds may require **Right-click → Open** (or clearing quarantine via `xattr -cr`) on first launch. |

---

## Quickstart

`qst-studio` works directly on plain files in any folder—no database or CLI setup required—while remaining 100% file-compatible with the [`qst`](https://github.com/Carter907/qst) CLI.

1. **Create or open a workspace**:
   - Launch `qst-studio` and click **New Graph** to initialize a fresh workspace, or press `Ctrl+O` (**Open Directory...**) to open an existing graph (such as the bundled [`examples/intro-graph`](examples/intro-graph)).
2. **Author guides & structure your graph**:
   - Create, edit (`Ctrl+E`), rename, drag-and-drop move, or delete Markdown guides right inside the app, with live validation in the **Graph Health** drawer.
   - Manage prerequisites, `sub_guides`, scopes, and tours from the **Inspector**, **Metro Map**, or **Workspace Settings**.
   - External edits made in another editor or via the `qst` CLI are picked up automatically by the built-in file watcher.
3. **Build questions & study**:
   - Switch to the **Author** tab to create line-anchored questions in `items.yaml`, then switch to **Practice** to drill by **Guide**, **Subtree**, **Learning Path**, **Tour**, or **Whole Graph**.
   - Use the top mode switcher to jump between **Graph**, **Quizzes**, and **Curriculums**.

### Workspace Files

`qst-studio` reads and writes plain workspace files directly on disk (recent workspace paths are stored in your OS user config directory under `qst-studio/recents.json`):

| File | Access | Purpose |
| :--- | :--- | :--- |
| `manifest.yaml` / `qst.yaml` / `quest.yaml` | Read / Write | Graph title, declared `scopes` ladder, `adherences`, validation rules, and `tours`. |
| `**/*.md` | Read / Write | Tiered Markdown guides with YAML frontmatter (`scope`, `prerequisites`, `sub_guides`, `tags`). |
| `items.yaml` | Read / Write | Line-anchored question bank authored in the **Author** tab (or externally). |
| `quizzes/*.yaml` | Read | Standalone quiz decks organized in optional subfolders. |
| `curriculums/*.yaml` | Read / Write* | Study tracks and units (*updated automatically on guide rename cascades). |
| `.materials/**` | Read | Local study materials (PDFs, sheets, etc.) opened safely with your OS default handler. |
| `.practice_history.json` | Read / Write | Per-question attempt history, standalone quiz scores, and curriculum checkmarks. |

---

## Features

### 1. Knowledge Graph Workspace
- **Inline Guide Authoring**: CodeMirror 6 editor with **Read**, **Edit**, **Split**, and **Raw** modes, structured frontmatter editing in the Inspector, tolerant frontmatter recovery banners, and external-edit conflict detection.
- **Full Graph CRUD with Atomic Cascades**: Create new workspaces, create/rename/delete guides, and drag-and-drop move guides across folders—automatically previewing and updating references across guides, `items.yaml`, `curriculums/`, and `.practice_history.json`.
- **Interactive Metro Map**: Visualize your knowledge graph topology and prerequisites, and right-click edges/nodes to link or unlink relationships directly.
- **Graph Health & Workspace Settings**: Built-in `qst` validation engine (scopes, adherences, segments, coverage, cycles, orphans, tours) grouped **By Guide** or **By Rule**, plus graph statistics and a visual manifest/tours editor.
- **Rich Guide Rendering**: Markdown with **KaTeX** inline (`$...$`) and display (`$$...$$`) math, **Mermaid** diagrams, syntax-highlighted code blocks, and clickable 1-based line-range anchors (`L#`) in the gutter.

### 2. Question Authoring (`items.yaml`) & Graph-Aware Practice
- **Visual Question Builder** with live Markdown/KaTeX preview for **10 question types**:
  - **Multiple Choice** (`multiple_choice`, with mixed prose support) & **Multiple Answers** (`multiple_answers`)
  - **True / False** (`true_false`)
  - **Fill in the Blank** (`fill_in_the_blank` — text, dropdown, numeric, and symbolic math blanks)
  - **Numerical** (`numerical` — exact value with absolute/percent tolerance or range, plus units)
  - **Math Expression** (`math_expression` — MathLive input with Compute Engine symbolic equivalence or exact grading)
  - **Spelling** (`spelling` — masked word tiles with ghost hints)
  - **Matching** (`matching` — pairs with optional distractors)
  - **Ordering** (`ordering` — drag/reorder sequences)
  - **Essay** (`essay` — open response with reference solution, self-grading, and optional voice dictation)
- **5 Practice Deck Scopes**: **Guide**, **Subtree** (bottom-up foundational leaves first), **Learning Path** (topological upstream prerequisites), **Tour**, and **Whole Graph**.
- **Flexible Filtering & Anchoring**: Combine manifest `scopes` with status filters (**All**, **Unseen**, **Needs Review**), auto-anchor the reader to each card's guide and lines, and track mastery via `.practice_history.json`.

### 3. Standalone Quizzes (`quizzes/*.yaml`)
- Browse quiz decks in a collapsible folder tree with breadcrumbs and search.
- Filter decks by **All**, **Unseen**, or **Needs Review**, run all 10 question types through the shared session runner, and persist per-quiz attempt history.

### 4. Curriculums (`curriculums/*.yaml`)
- Follow structured multi-unit study tracks organized into **Learn**, **Practice**, and **Verify** stages.
- Track per-unit and per-track completion checklists, inspect resources, and open local `.materials/` files directly in your OS handler.

### 5. Desktop Experience
- **Live File Watcher**: Automatic debounced reload when workspace files change on disk.
- **Fast Navigation & Layout**: Command Palette (`Ctrl+K` / `Ctrl+P`), collapsible folder/flat trees, resizable side panels with persisted widths, **Light / Dark** themes, recent workspaces switcher, and UI zoom (`70%–200%`).

---

## Offline Voice Dictation (Optional)

Free-response (`essay`) questions in both **Standalone Quizzes** and **Graph Practice** support optional offline speech-to-text powered by [`whisper.cpp`](https://github.com/ggml-org/whisper.cpp). Typing always works without any setup; to enable the **Dictate** button:

1. Obtain `whisper-cli` (`whisper-cli.exe` + accompanying `.dll` files on Windows) from [`ggml-org/whisper.cpp`](https://github.com/ggml-org/whisper.cpp/releases) (or build it from source).
2. Download a GGML model (for example `ggml-base.en.bin` from Hugging Face `ggerganov/whisper.cpp`).
3. Place them in your OS user config directory (or put `whisper-cli` on your `PATH`):

| Platform | Binary Location | Model Location |
| :--- | :--- | :--- |
| **Linux** | `~/.config/qst-studio/stt/bin/whisper-cli` | `~/.config/qst-studio/stt/models/ggml-base.en.bin` |
| **Windows** | `%AppData%\qst-studio\stt\bin\whisper-cli.exe` | `%AppData%\qst-studio\stt\models\ggml-base.en.bin` |
| **macOS** | `~/Library/Application Support/qst-studio/stt/bin/whisper-cli` | `~/Library/Application Support/qst-studio/stt/models/ggml-base.en.bin` |

You can also override either path via the `WHISPER_BIN` and `WHISPER_MODEL` environment variables.

---

## Building from Source

### Prerequisites
- **Go** 1.27+
- **Node.js** 20+ (or 18+) and `npm`
- **Wails CLI v2** (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.1`)
- **C compiler (`CGO_ENABLED=1`)**: `gcc`/`clang` on Linux/macOS, or MinGW-w64 (`gcc`) on Windows (required by `malgo` audio capture)
- **Linux**: `libgtk-3-dev` and `libwebkit2gtk-4.1-dev` (configured via `"build:tags": "webkit2_41"` in [`wails.json`](wails.json))

### Development & Production Builds (`Makefile`)
The [`Makefile`](Makefile) handles common workflows (including ensuring `frontend/dist` exists for `go:embed`):

```bash
# Run desktop app with live reload
make dev

# Build Linux production binary (output: ./build/bin/qst-studio)
make linux

# Cross-compile Windows portable executable from Linux (requires MinGW-w64)
make win

# Cross-compile Windows executable + NSIS installer from Linux (requires MinGW-w64 & makensis)
make win-nsis

# Regenerate build/appicon.png from build/appicon.svg and clear cached Windows .ico
make icon
```

You can pass extra flags to any target via `WAILS_FLAGS` (for example `WAILS_FLAGS=-clean make win-nsis`).

To package an existing `build/bin/qst-studio.exe` into an NSIS installer without rebuilding Go/frontend assets:

```bash
cd build/windows/installer
makensis -DARG_WAILS_AMD64_BINARY=../../bin/qst-studio.exe project.nsi
```

### Running Tests & Checks
```bash
# Frontend typecheck, unit tests (Vitest), and production bundle (required for go:embed)
npm --prefix frontend ci
npm --prefix frontend run check
npm --prefix frontend test
npm --prefix frontend run build

# Go static checks and unit tests
go vet -tags webkit2_41 ./...
go test -tags webkit2_41 -v -count=1 ./...
```

See [`ATLAS.md`](ATLAS.md) for a codebase architecture map and [`CONTRIBUTING.md`](CONTRIBUTING.md) for pull request guidelines.

---

## License

Licensed under the **GNU General Public License v3.0** (`GPL-3.0-or-later`). See [`LICENSE`](LICENSE) for the full text.
