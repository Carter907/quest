# qst-studio Codebase Atlas

A quick-reference map for navigating, reading, and modifying `qst-studio`.

---

## 1. Mental Model & Data Flow

`qst-studio` is a **Wails v2** desktop app:
- **Backend**: Go (`main.go`, `app.go`, `internal/*`) — reads/writes plain workspace files directly on disk. There is no database.
- **Bridge**: Wails auto-generates TypeScript RPC bindings in `frontend/wailsjs/go/main/App.*` from exported methods on `App` in `app.go`.
- **Frontend**: React + TypeScript + MobX (`state.ts`) + Tailwind CSS v4 (`style.css`).

```
  React Components (observer)
         │  read/call
         ▼
  studio (frontend/src/state.ts) ◄──── pure helpers in frontend/src/stores/*.ts
         │  Wails RPC                          ▲
         ▼                                     │ "workspace:changed" event
  App methods (app.go)                         │
         │  delegates                          │
         ▼                                     │
  internal/* (Go domain packages) ──► Workspace Files on Disk ──► internal/watcher
```

Workspace files on disk:
- `manifest.yaml` (or `qst.yaml`) — graph title, scopes, adherences, rules, tours
- `**/*.md` — guides (YAML frontmatter + Markdown body)
- `items.yaml` — guide-linked practice questions
- `quizzes/*.yaml` — standalone quizzes
- `curriculums/*.yaml` — study tracks / units
- `.practice_history.json` — practice attempts, quiz scores, curriculum checkmarks

---

## 2. Backend Map (Go)

| Path | Role |
|---|---|
| `main.go` | Wails app bootstrap, window options, embedded `frontend/dist`. |
| `app.go` | Thin RPC surface exposed to JS/TS + DTO type aliases. Start here to trace any frontend-to-backend call. |
| `internal/graph/graph.go` | Loads manifest + scans `.md` guides tolerantly (`parseGuideFileTolerant`), builds topological learning paths. |
| `internal/graph/validate.go` | All `qst` graph validation rules (scopes, adherences, segments, coverage, cycles, orphans, tours) + `filterBlockingErrors`. |
| `internal/graph/mutate.go` | Guide mutations: `CreateGuide` & `SaveGuide` (permissive), `MoveGuide`, `PlanRename`/`ExecuteRename`, `PlanDelete`/`ExecuteDelete`. |
| `internal/graph/manifest.go` | `CreateWorkspace`, `UpdateManifest` (strict), and `writeFileAtomic`. |
| `internal/graph/stats.go` | Computes scope distribution, edge counts, and max graph depths. |
| `internal/workspace/cascade.go` | Cross-workspace impact previews and atomic rename/delete cascades across guides, `items.yaml`, `curriculums/`, and `.practice_history.json`. |
| `internal/workspace/recents.go` | Persists recently opened workspace directories. |
| `internal/quiz/quiz.go` | Parses/writes `items.yaml`, filters practice decks, cascades guide renames/deletes. |
| `internal/quizzes/quizzes.go` | Loads standalone quizzes from `quizzes/*.yaml`. |
| `internal/curriculum/curriculum.go` | Loads `curriculums/*.yaml` and computes per-unit / per-track progress. |
| `internal/curriculum/mutate.go` | Atomic curriculum CRUD & lifecycle mutations (`Create`, `Save`, `Rename`, `Move`, `Duplicate`, `Delete`) with canonical YAML serialization. |
| `internal/curriculum/cascade.go` | Finds and updates guide references inside curriculum files on rename. |
| `internal/curriculum/materials.go` | Opens local `.materials/` study files safely with the OS handler. |
| `internal/practice/practice.go` | Reads/writes `.practice_history.json` (attempts, quiz runs, curriculum checkboxes). |
| `internal/watcher/watcher.go` | `fsnotify` workspace watcher with 250ms debounce and self-write suppression. |
| `internal/audio/recorder.go` | Local microphone recording for oral practice. |
| `internal/stt/whisper.go` | Local Whisper speech-to-text transcription. |

---

## 3. Frontend Map (React + TypeScript + MobX)

### Core Shell & Utilities
| Path | Role |
|---|---|
| `frontend/src/main.tsx` | React entry point. |
| `frontend/src/App.tsx` | Top-level layout, 3 workspace modes (`graph`, `quizzes`, `curriculums`), global shortcuts (`Ctrl+K`, `Ctrl+B`, `Ctrl+S`), `"workspace:changed"` listener, global modals/drawers. |
| `frontend/src/state.ts` | Thin root MobX coordinator (`export const studio = new StudioState()`) owning workspace/graph lifecycle, disk sync, and guide selection while composing 6 domain sub-stores (`studio.layout`, `studio.editor`, `studio.builder`, `studio.practice`, `studio.quiz`, `studio.curriculum`). |
| `frontend/src/style.css` | Thin stylesheet manifest importing Tailwind v4 and the partials in `frontend/src/styles/`. |
| `frontend/src/styles/` | Modular stylesheets: `tokens.css` (single source of truth for `@theme` colors, fonts, shadows, light/dark themes, `--hljs-*`, `--metro-*`, `--editor-*`, MathLive keyboard), `base.css` (resets, focus rings, scrollbars), `primitives.css` (`.btn*`, `.editorial-tab*`, `.input-field`, `.scope-pill`, etc.), `prose.css` (Markdown & KaTeX), `highlight.css` (syntax highlighting rules), `integrations.css` (MathLive & Mermaid). |
| `frontend/src/themeTokens.ts` | Runtime `readCssToken()` helper for JS renderers (e.g. Mermaid) that cannot evaluate CSS `var(...)` directly. |
| `frontend/src/markdown.ts` | Markdown + KaTeX parsing and line-indexed block rendering for guides. |
| `frontend/src/mermaidRenderer.ts` | Renders fenced `mermaid` code blocks in guides. |
| `frontend/wailsjs/` | **Auto-generated** Wails JS/TS bindings and DTO models (`models.ts`). Do not hand-edit. |

### Domain Stores & Pure Logic (`frontend/src/stores/`)
MobX sub-stores (composed onto `studio` via narrow typed host interfaces with zero circular imports):
- `layoutStore.ts` (`studio.layout`) — viewport/compact drawers, resizable panel widths, theme, zoom, sidebar folder state, Metro Map view state, and toasts.
- `editorStore.ts` (`studio.editor`) — inline guide drafts, dirty detection, unsaved-change guards, atomic saves, and external-edit conflict resolution.
- `builderStore.ts` (`studio.builder`) — Question Builder form state and `items.yaml` save/delete mutations.
- `practiceStore.ts` (`studio.practice`) — graph practice decks, scope/tour/status filters, anchor syncing, and attempt persistence.
- `quizStore.ts` (`studio.quiz`) — standalone quiz loading, session orchestration, and attempt persistence.
- `curriculumStore.ts` (`studio.curriculum`) — curriculum tracks/units, checklist toggles, and material/URL launchers.
- `storage.ts` — shared `localStorage` preference keys and parsers.

Pure, framework-free logic & unit tests (Vitest runs in milliseconds without mounting React):
- `graphHelpers.ts` — manifest drafts, per-guide/folder issue maps, Health drawer grouping (`By Guide` / `By Rule`), rename impact formatting.
- `guideEditorHelpers.ts` — draft snapshots, dirty detection, frontmatter status, raw serialization, save-issue toast formatting.
- `guideTree.ts`, `quizTree.ts`, `curriculumTree.ts` — nested folder tree builders + natural sorting.
- `curriculumHelpers.ts` — curriculum unit stage tabs (`Learn` · `Practice` · `Verify`) and planned-item partitioning.
- `curriculumEditorHelpers.ts` — curriculum draft conversion, validation, starter seeding (Blank / Tour / Folder / Scope), and planned-guide target parsing.
- `metroMapLayout.ts` — computes node/edge geometry for the Metro Map view.
- `sessionRunner.ts` — shared card-stepping state machine for Practice and Standalone Quizzes.
- `practiceGrading.ts`, `numericGrading.ts`, `mathGrading.ts`, `spellingGrading.ts` — client-side answer grading (including Compute Engine symbolic math).
- `builderHelpers.ts` — question builder payload assembly & validation.
- `panelWidths.ts` — resizable sidebar/inspector width clamping & persistence.
- `types.ts` — shared frontend union types and editor defaults.

### UI Components (`frontend/src/components/`)
- **`layout/`** — App chrome:
  - `TopBar.tsx` (workspace switcher, mode tabs, health/settings triggers)
  - `StatusBar.tsx` (status message, health summary, shortcuts)
  - `CommandPalette.tsx` (`Ctrl+K` fuzzy jump/actions)
  - `ToastViewport.tsx` (bottom-right non-blocking notifications)
  - `PanelResizeHandle.tsx` (drag-to-resize panes)
- **`guide/`** — Graph mode workspace:
  - `GuideSidebar.tsx` (flat/folder tree, drag-and-drop move, collapse/expand all, dotted error underlines)
  - `GuideViewer.tsx` (read/edit/split/raw modes, frontmatter recovery banners, external-edit conflict banner)
  - `GuideEditor.tsx` (CodeMirror 6 editor)
  - `NodeInspector.tsx` (right pane: structured frontmatter editor, prerequisites, sub-guides, tags, learning path)
  - `MetroMapView.tsx` & `MetroEdgePopover.tsx` (interactive graph visualization + right-click link/unlink)
  - `NewGuideModal.tsx`, `GuideLifecycleModals.tsx` (rename/move/delete), `UnsavedChangesModal.tsx`
- **`graph/`** — Workspace-level graph dialogs/drawers:
  - `GraphHealthDrawer.tsx` (Issues tab with `All · Errors · Warnings` filter & `Guide / Rule` grouping; Stats tab)
  - `WorkspaceSettingsModal.tsx` (manifest & tours editor)
  - `NewGraphModal.tsx` (create new workspace)
- **`practice/`** — Spaced practice runner & per-question-type cards (`PracticeRunner.tsx`, `PracticeChoiceCard.tsx`, `PracticeMathCard.tsx`, `MathFieldInput.tsx`, etc.).
- **`builder/`** — Question authoring UI for `items.yaml` (`QuestionBuilder.tsx`, `SavedItemsList.tsx`, type-specific editors).
- **`quizzes/`** — Standalone quiz mode (`QuizWorkspace.tsx`, `QuizSidebar.tsx`, `QuizRunner.tsx`).
- **`curriculums/`** — Curriculum mode (`CurriculumWorkspace.tsx`, `CurriculumSidebar.tsx`, `CurriculumView.tsx`, `CurriculumInspector.tsx`, `CurriculumUnitEditor.tsx`, `CurriculumInspectorEditor.tsx`, `NewCurriculumModal.tsx`, `CurriculumLifecycleModals.tsx`).
- **`shared/`** — Reusable UI (`MarkdownView.tsx`).

---

## 4. How to Make Common Changes

- **Change styling or layout of a screen**: Find the component in `frontend/src/components/` and edit its Tailwind classes using tokens from `frontend/src/styles/tokens.css` (never hardcode hex colors or raw Tailwind palette classes in TS/TSX; use `var(--color-*)` in CSS/SVG or `readCssToken()` in JS-only renderers like Mermaid). Put shared UI primitives in `frontend/src/styles/primitives.css`.
- **Add/modify pure frontend logic**: Put it in `frontend/src/stores/*.ts` and add a test in the matching `*.test.ts`.
- **Add new UI state or an action**: Add observable fields/methods to the owning domain sub-store in `frontend/src/stores/*Store.ts` (`layoutStore`, `editorStore`, `builderStore`, `practiceStore`, `quizStore`, `curriculumStore`)—or to `StudioState` in `frontend/src/state.ts` only for cross-workspace/graph orchestration. (Note: any non-observable internal helper field like timers, host references, or in-flight flags must be marked `false` in `makeAutoObservable`.)
- **Add or change a Go backend method**:
  1. Implement & unit-test it in `internal/<domain>/`.
  2. Expose it on `App` in `app.go` (and add a DTO type alias if introducing a new struct).
  3. Regenerate bindings (`wails generate module` or run `wails dev -tags webkit2_41`).
  4. Import and call the generated function from `frontend/src/state.ts`.

---

## 5. Dev, Test & Build Commands

```bash
# Run desktop app in hot-reload dev mode (Linux requires -tags webkit2_41)
wails dev -tags webkit2_41

# Frontend typecheck & unit tests
npm --prefix frontend run check && npm --prefix frontend test

# Backend static checks & unit tests
go vet -tags webkit2_41 ./...
go test -tags webkit2_41 ./...

# Production build
npm --prefix frontend run build
go build -tags webkit2_41 .
```
