# Plan: one engine for qst and quest

- **Status:** agreed, 2026-12-30. Step 1 is done. Nothing has moved yet.
- **Goal:** one Go engine that reads, checks and edits every file in a graph. It lives in the [`qst`](https://github.com/Carter907/qst) repository, and both `qst` and `quest` use it.

Today each repository has its own engine: `packages/qst-core` here and `internal/graph` in `qst`. They disagree on some graphs, and every rule has to be written twice.

## Decisions

Agreed on 2026-12-30.

| # | Question | Decision | Steps |
|---|---|---|---|
| 1 | `qst` is AGPLv3 and `quest` is GPLv3. Which licence does the engine get? | AGPLv3. All of `quest` changes to AGPLv3 too, so both repositories have one licence and `engine/` needs no `LICENSE` of its own. | 8, 9 |
| 2 | What is a question whose guide doesn't exist? `qst validate` warns about it, and `quest check` calls it an error. | An error in both, because the question can't be used and Share already refuses it. `qst delete` still keeps questions about the deleted guide, but says that the graph won't pass until they are moved or removed. | 16, 18 |
| 3 | The engine warns about every guide with no links. Should `qst validate` show that? | One line with the number of guides. `qst stats` lists their names. | 15, 16 |
| 4 | When a rename or delete changes a quiz or curriculum, `qst` changes only the guide's name. The engine writes the whole file again, which drops blank lines and can change indentation. Which one wins? | `qst`'s, brought into the engine before the move. If it can't change only the name, the engine writes the whole file again and keeps the comments, as it already does for `items.yaml`. `qst` stops in that case today. | 6 |

For decision 4, writing the whole file again would reformat 137 of 168 real quizzes and curriculums, and remove blank lines from 107 of them.

## Target

| Where | What |
|---|---|
| `qst/engine/` | The packages of `qst-core` under the same names, such as `engine/graph` and `engine/workspace`, plus `engine/archive` for `.kng` files |
| `qst/cmd/` | Reads flags, calls the engine and prints the result |
| `qst/internal/mermaid/` | The diagrams of `qst view`, moved out of `internal/ssg` |
| `quest` | Imports `github.com/Carter907/qst/engine/...`. `packages/qst-core` is gone. |

`qst/internal/graph` can't go as soon as the commands stop using it, because `qst build` and `qst serve` use it too. It leaves together with them in step 20.

## Steps

Each step is one commit. Steps 1 to 11 go in order. From there, `quest` and `qst` can continue separately until step 19.

### A. Settle the engine in quest

These bring `qst-core` in line with what `qst` already does, so that the move itself changes no behavior.

1. **`fix(core): check every file before renaming or deleting a guide`** (done)
   - The bug: `RenameGuide` changes the guides first and then fails if `items.yaml`, a quiz or a curriculum can't be read. `DeleteGuide` does the same for `items.yaml` and practice history. The graph is left half changed. `qst` changes nothing in these cases.
   - Work out every new file before the first write, as `DeleteGuide` already does for quizzes and curriculums. Include practice history and notes.
   - Test: rename and delete beside each kind of unreadable file, and compare every file before and after.
   - Claude's changes aren't affected, because `ApplyChange` works on a copy first.
   - Each package now has `Plan…` functions that return new file contents without writing them. Deleting keeps notes, so an unreadable notes file doesn't stop it.
   - Still possible: a file that can be read but not written, such as a read-only `items.yaml`, leaves the graph half changed.
2. **`fix(core)!: refuse guides with an empty body`**
   - Make `guide_empty_body` an error. An empty guide can still be created and saved, but `quest check` fails and Share refuses the graph.
3. **`fix(examples): give linked guides the same scope`**
   - `examples/intro-graph` fails `quest check` today, because "pointers" (explanation) has "variables" (definition) as a prerequisite.
   - Afterwards it passes, so later steps can use it as a test.
4. **`fix(core)!: stop reading qst.yaml as a manifest`**
   - Accept `manifest.yaml`, then `quest.yaml`, as the format guide says.
   - If a folder only has `qst.yaml`, the error says to rename it to `manifest.yaml`.
   - Rename the one in `examples/intro-graph`, and update the README and the tests that write a `qst.yaml`: `graph`, `bundle`, `devserver`, `publish` and `graphHelpers.test.ts`.
5. **`fix(core): keep comments when saving a manifest`**
   - Bring over `replaceTours` from `qst` and extend it to every field. Only fields whose value changed are rewritten, and missing defaults aren't added.
   - Keep its safety check: if the result doesn't read back as the intended manifest, write it without comments.
   - Like `qst`, drop fields that the format doesn't define. Comments inside a tour that changed are also lost.
   - It covers settings, and renames and deletes that change a tour.
6. **`fix(core): keep formatting when renaming or deleting a guide`**
   - Bring over the study file editing from `study.go` and `study_delete.go` in `qst`, with its tests. It replaces the full rewrites in `curriculum/cascade.go`, `quizzes/cascade.go` and `internal/guiderefs`, including those for a quiz that a curriculum names.
   - Keep its safety check: the result must hold the same data apart from the intended change. If it doesn't, or the name is written in a way that can't be replaced, such as across two lines, write the whole file again as today.
   - `items.yaml` keeps its own editing, which already works this way.
   - Test: comments, blank lines, indentation and quotes stay the same, and a layout that needs the full rewrite still gets the right data.
   - Out of scope: comments in the frontmatter of a guide. Both engines drop them when they change that guide. No guide in the real graphs has one.
7. **`refactor(core): fix lint problems`**
   - `qst` runs golangci-lint in CI and `quest` doesn't. It reports 13 problems in the engine, all about style or unused code.
   - Since step 1, only tests call some functions that rename or delete references in one kind of file, such as `quizzes.RenameGuideRefs`. The linter doesn't report exported functions, so remove them here or keep them on purpose.
   - Also change the error for a newer format, which tells people to update Quest, so that it fits both programs.

### B. Move it

8. **quest: `chore!: change the license to AGPLv3`**
   - Replace `LICENSE`, and update the README and the footers of `apps/site/index.html` and `apps/site/catalog.html`. The landing site needs a deploy.
   - Releases that are already out stay under GPLv3.
   - It comes before the move, so that the engine has the same licence in both repositories.
9. **quest: `feat(viewer): link to the license and source`**
   - Add a small link in the shared viewer components of `qst-ui`, so that it shows in the local app, on published graphs and on websites made with Share. Today only the landing site links to the repository.
   - Check all three.
10. **qst: `feat(engine): add the engine from quest`**
    - Copy `qst-core` and change only the import paths. Its history stays in this repository.
    - Add `engine` as a commit scope in AGENTS.md, and the links in the format guide to the shared test data.
    - Evidence: a diff against `qst-core` that shows nothing but import paths.
    - Push it, because `quest` can only import a pushed commit.
11. **quest: `refactor: use the engine from qst`**
    - Delete `packages/qst-core`, change the imports in 23 files, and require the commit from step 10.
    - **Fix `TestCannotPublishOrCommit`.** It only looks at packages of the main module, so it would stop checking the engine for network access and other programs. Make it cover every `github.com/Carter907/` module.
    - Copy `segments.json` into `packages/qst-ui`, where the TypeScript resolver needs it. Add a check to `make check` and CI that compares it with the copy in the required version of `qst`.
    - Update the paths and rules in AGENTS.md, `docs/` and code comments, and add `go.work` to `.gitignore`.

Don't change `qst-core` between steps 10 and 11. That is the only time both copies exist.

### C. Switch the qst commands

First add what only `qst` has, with its tests:

12. **`feat(engine): add learning paths and line coverage`**, from `solver.go`, `analytics.go`, `index.go` and `AnalyzeGuideCoverage`.
13. **`feat(engine): add .kng archives`**, from `archive.go`, with its protection against files that unpack outside the folder. `free` switches to it here. It doesn't check the graph today and still won't, so every existing archive opens.
14. **`feat(engine): add tour, link and tag edits`**, from `mutations.go` and `frontmatter.go`. Tours use the manifest editing from step 5. All of them take the engine's lock, which `qst` doesn't have today.

Then the commands:

15. **`refactor(cmd): read graphs with the engine`**: `list`, `inspect`, `coverage`, `stats`, `path` and `view`.
    - The engine keeps guides it can't read, while `qst` skips them. Skip them here too, with the same warning.
    - The JSON from `qst path` must stay the same.
    - `stats` lists the names of guides with no links. The engine counts a tour as a link and `qst` doesn't, so the number can go down.
16. **`feat(cmd)!: check graphs with the engine`**: `validate` and `form`.
    - A question whose guide doesn't exist is an error.
    - Guides with no links are one warning line with their number. Other warnings are shown one by one.
17. **`refactor(cmd): edit graphs with the engine`**: `new`, `add`, `link`, `unlink`, `tag`, `tour` and `format`.
18. **`fix(cmd): update notes and practice history on rename`**: `rename` and `delete`.
    - The number of updated references comes from the engine's preview.
    - When `delete` keeps questions about the guide, it says that the graph won't pass `qst validate` until they are moved or removed. `--dry-run` says so too. If all of them are inside quizzes, it says that `qst validate` warns about them, because those are only warnings since step 16.
    - `--with-questions` also removes the guide's practice records, as `quest` does.
    - Agreed on 2026-12-31:
      - When a delete adds graph errors, such as a parent left without sub-guides, `qst` still deletes and lists them. `quest` still refuses.
      - `rename` reports notes and practice records on a line of their own, only when there are some.
      - `delete` works beside notes or practice history that can't be read, unless it has to change them.
      - The engine keeps the text of guides that refer to the renamed or deleted one, as `qst` always did. This changes `quest` too.

### D. Remove the old code

19. **quest: `feat(local): add quest build`**. It checks the graph, then builds the same website as Share.
20. **qst: `feat(cmd)!: remove build and serve`**, with `internal/ssg`, `internal/graph`, the Goldmark dependencies and their documentation. Ten guides in `examples/qst_Architecture` describe the site generator and need rewriting or removing.

Then release `qst` v0.2.0, and a minor version of `quest` because of steps 2 and 4. Don't release `qst` between steps 16 and 20, or `validate` and `build` would follow different rules.

## What changes for users

For the release notes of `qst`, under "Before you update":

- **Now refused:** questions, quizzes and curriculums that `quest check` refuses, such as questions about a guide that doesn't exist. Also duplicate or unnamed tours, duplicate prerequisites, duplicate or blank scopes, a missing title, and guide names that don't work on Windows. With `strict_coverage`, also a guide above the lowest scope with no sub-guides. `qst rename` refuses names that don't work on Windows. `qst rename` and `qst delete` stop if the manifest can't be read or `items.yaml` has a value of the wrong type.
- **Removed:** `qst build` and `qst serve`. Use `quest build` and `quest serve`. Built pages need JavaScript, which those from `qst build` don't, and a `.kng` file has to be unpacked with `qst free` first. `quest build` refuses a folder that `qst build` made, so empty it or choose another with `--out`.
- **Fixed:** `qst rename` also updates notes and practice history. `qst rename` and `qst delete` no longer stop at a quiz or curriculum with an unusual layout.
- **Changed:** `qst delete --with-questions` also removes the guide's practice records.
- **New:** `qst validate` warns about guides with no links, and `qst stats` lists them. A guide in a tour now counts as linked. `qst delete` lists the problems that it adds to the graph.
- **Different wording:** errors from `qst validate` read like those from `quest check`, and errors from `qst rename` and `qst delete` change too.

For `quest`:

- **Before you update:** empty guides are refused, and `qst.yaml` has to be renamed to `manifest.yaml`.
- **Licence:** AGPLv3 instead of GPLv3.
- **New:** `quest build` makes the website that Share makes, from a terminal. A question inside a quiz gets a warning when its guide doesn't exist.
- **Fixed:** saving a manifest keeps its comments, and renaming or deleting a guide keeps the formatting of quizzes and curriculums. It also keeps the text, line endings and byte order mark of other guides, and writes their frontmatter in the style of `qst`.

## Checks

Every step passes the full checks of its repository. Also:

| Steps | Extra check |
|---|---|
| 1 to 7 | Run `quest check` on real graphs before and after. Only steps 2 and 4 may change a result, and step 3 for `intro-graph`. |
| 6 | Run old and new renames and deletes on copies of real graphs. The data must be the same, and only lines that name the guide may change, except in files that needed the full rewrite. |
| 10 | Build for Windows and macOS |
| 11 | `make build-local`, then open, edit and share a graph in the browser app, and make a change through MCP |
| 13 | Unpack `.kng` files made by the old `qst form`, and compare every file |
| 15, 17, 18 | Run the old and new command on copies of the same graphs, and compare the output and every file |
| 16 | Repeat the comparison from the trial. Every difference must be in the list above. |

If a comparison shows a difference that isn't listed here, stop and decide which side is right before continuing.

## Working in two repositories

- **Changing the engine** takes a pushed commit in `qst`, then `go get github.com/Carter907/qst@<commit>` here. No release is needed.
- **Trying both together** works with a `go.work` file that lists both folders. Never commit it, or a `replace` line in `go.mod`.
- **Going back:** until step 11, `quest` doesn't depend on the move. Reverting step 11 brings `qst-core` back.

The cost is that an engine change for `quest` now needs two commits. In return, no rule needs a second version in Go.

## What was tested

On throwaway copies, before any of this was written:

- `quest` builds with the moved engine, and all its Go tests pass except `TestCannotPublishOrCommit`, for the reason in step 11.
- `qst validate` with the engine gave the same number of errors as `quest check` on 29 graphs.
- With step 2 applied, all engine tests pass. With step 4, two fail, and both use a `qst.yaml`.

For step 1:

- The new test failed before the fix. The full checks pass.
- `quest check` gave the same result before and after on 25 real graphs.
- Old and new code ran 284 renames and deletes on copies of those graphs, up to six guides in each. All 258 that succeeded before gave identical files. One graph has study files that can't be parsed: there, 6 renames used to leave it half changed and now change nothing.
- Running every guide took more than nine minutes, so sample guides for the comparisons in steps 6 and 15 to 18.
- It wasn't tried in the browser app.

For the decisions:

- The numbers under decision 4 come from reading each real quiz and curriculum and encoding it again in memory, the way the engine does.
- One rename was run with both engines on a small graph. Both dropped a comment in the frontmatter of a guide that referred to the renamed one.

Steps 3, 5 to 9 and 12 to 20 haven't been tried.
