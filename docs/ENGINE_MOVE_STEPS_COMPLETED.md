# Engine move: completed steps

A record of the steps of [the engine move plan](./ENGINE_MOVE.md) that are done, and how each was checked.

| Step | Commit subject | Status |
|---|---|---|
| 1 | `fix(core): check every file before renaming or deleting a guide` | Committed |
| 2 | `fix(core)!: refuse guides with an empty body` | Committed |
| 3 | `fix(examples): give linked guides the same scope` | Committed |
| 4 | `fix(core)!: stop reading qst.yaml as a manifest` | Committed |
| 5 | `fix(core): keep comments when saving a manifest` | Committed |
| 6 | `fix(core): keep formatting when renaming or deleting a guide` | Committed |
| 7 | `refactor(core): fix lint problems` | Committed |
| 8 | `chore!: change the license to AGPLv3` | Committed |
| 9 | `feat(viewer): link to the license and source` | Committed |
| 10 | `feat(engine): add the engine from quest`, in `qst` | Committed |
| 11 | `refactor: use the engine from qst` | Committed |
| 12 | `feat(engine): add learning paths and line coverage`, in `qst` | Committed |
| 13 | `feat(engine): add .kng archives`, in `qst` | Committed |
| 14 | `feat(engine): add tour, link and tag edits`, in `qst` | Committed |
| 15 | `refactor(cmd): read graphs with the engine` and two commits before it, in `qst` | Committed |
| 16 | `feat(cmd)!: check graphs with the engine`, and one commit before it, in `qst` | Committed |
| 17 | `refactor(cmd): edit graphs with the engine`, and one commit before it, in `qst` | Committed |
| 18 | `fix(cmd): update notes and practice history on rename`, and three commits before it, in `qst` | Committed |
| 19 | `feat(local): add quest build`, and one commit before it | Committed |
| 20 | `feat(cmd)!: remove build and serve`, in `qst` | Committed |

## Step 1: check every file before renaming or deleting a guide

`RenameGuide` and `DeleteGuide` now work out every new file before the first write, so a file that can't be read leaves the graph unchanged. The plan describes the change and what is still possible.

These results are copied from the plan. They weren't run again for this record.

- The new test failed before the fix. The full checks passed.
- `quest check` gave the same result before and after on 25 real graphs.
- Old and new code ran 284 renames and deletes on copies of those graphs, up to six guides in each. All 258 that succeeded before gave identical files. One graph has study files that can't be parsed: there, 6 renames used to leave it half changed and now change nothing.
- It wasn't tried in the browser app.

## Step 2: refuse guides with an empty body

### Change

- `packages/qst-core/graph/validate.go`: `guide_empty_body` is an error instead of a warning. A body with only spaces and blank lines counts as empty.
- `packages/qst-core/workspace/empty_guide_test.go`: new test, `TestEmptyGuide`.

No other code needed to change. Creating and saving a guide don't refuse errors. Renaming, deleting and changing settings only refuse errors that the edit adds, and a rename carries the guide's new name into the errors that were already there.

`qst validate` already refuses a guide with no content.

### Test

`TestEmptyGuide` failed before the fix, because the issue was still a warning, and passes after it. It checks that:

- a guide with only whitespace is an error, and the graph isn't valid
- an empty guide can be created and saved
- graph settings can be changed while a guide is empty
- an empty guide can be renamed, and previewing a rename reports no new problems
- the preview's change can be applied
- an empty guide, and a guide beside it, can be deleted

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `make build` | Passed |
| `go vet ./packages/... ./apps/web-cli/... ./apps/local/...` | Passed |
| `gofmt -l packages apps` | No files listed |

### Real graphs

`quest check` was run with the old and new code on 32 graph folders, some of them copies of each other. 30 gave the same result. The other two already failed, and only changed by moving warnings to errors:

| Graph | Errors | Warnings | Guides now refused |
|---|---|---|---|
| A | 197 → 198 | 15 → 14 | 1 |
| B | 108 → 111 | 36 → 33 | 3 |

`examples/intro-graph` was checked separately. It gave the same single error before and after, the scope mismatch that step 3 fixes.

### Tried on a throwaway graph

| What | Result |
|---|---|
| `quest check` on a graph with an empty guide | One error, exit code 1 |
| Create an empty guide through the `quest serve` API | Saved, and the response lists the error |
| Rename that guide through the API | Saved |
| Open Share through the API | Both empty guides listed as errors |
| Download the website through the API | Refused with status 409 |
| `qst-web inspect` on a graph with an empty guide | Accepted |

### Not covered

- **Browser app:** only the server's API was used, so how the editor shows the error hasn't been seen.
- **MCP:** no tool was called. `check_graph` uses the same check as `quest check`.
- **`qst-web publish`:** it wasn't run. `qst-web` doesn't run validation when it compiles a graph, so it can probably still publish an empty guide. The plan only names `quest check` and Share.

## Step 3: give linked guides the same scope

### Change

`examples/intro-graph/guides/variables.md`: the scope is `explanation` instead of `definition`, the same as "pointers", which has it as a prerequisite.

Changing "pointers" to `definition` would also have matched them. Its question has the scope `explanation`, so changing "variables" leaves that alone. The manifest still declares `definition`, which no guide uses now.

### Checks

| What | Result |
|---|---|
| `quest check examples/intro-graph`, before | 1 error, the scope mismatch |
| `quest check examples/intro-graph`, after | 0 errors, 0 warnings |
| `qst validate` 0.1.0 on a copy, before | Failed on the same mismatch |
| `qst validate` 0.1.0 on a copy, after | Valid |
| `TestCompileIntroGraphExample` | Passed |
| `make check`, `make test`, `make build` | Passed |
| `go vet ./packages/... ./apps/web-cli/... ./apps/local/...` | Passed |
| `gofmt -l packages apps` | No files listed |

The copies for `qst validate` had `qst.yaml` renamed to `manifest.yaml`, because `qst` doesn't read `qst.yaml`.

The graph wasn't opened in the browser app or the web viewer.

## Step 4: stop reading qst.yaml as a manifest

### Change

- `packages/qst-core/graph/graph.go`: the manifest is `manifest.yaml`, then `quest.yaml`, the same order as `qst`. Before, `qst.yaml` came first.
- A folder with only `qst.yaml` fails with "qst.yaml is no longer read, so rename it to manifest.yaml". `IsGraph` still counts it as a graph, so the library lists it with that problem instead of hiding it, and `quest check` doesn't say that it has no manifest.
- `examples/intro-graph/qst.yaml` is renamed to `manifest.yaml`.
- The README and the tests that wrote a `qst.yaml` use the new names. The test that saving keeps the file's name now uses `quest.yaml`.
- `packages/qst-core/graph/manifest_names_test.go`: new test, `TestManifestNames`.

A `qst.yaml` beside a `manifest.yaml` or `quest.yaml` is now ignored.

### Test

`TestManifestNames` failed before the fix in three of its five cases, and passes after it.

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `make build` | Passed |
| `go vet ./packages/... ./apps/web-cli/... ./apps/local/...` | Passed |
| `gofmt -l packages apps` | No files listed |

### Real graphs

`quest check` gave the same output and exit code with the old and new code on 37 graph folders. All of them use `manifest.yaml`.

### Tried on a throwaway copy of `intro-graph`

| What | Result |
|---|---|
| `quest check` with only `qst.yaml` | The rename error, exit code 1 |
| `qst-web inspect` with only `qst.yaml` | The rename error, exit code 1 |
| `quest serve` API: list the library | The graph is listed with the rename error as its problem |
| `quest serve` API: open the graph | The rename error, status 404 |
| MCP `list_graphs` and `check_graph` | Both show the rename error |
| `quest check` with `qst.yaml` beside `manifest.yaml` | 0 errors, 0 warnings |
| `quest check examples/intro-graph` | 0 errors, 0 warnings |
| `qst validate` 0.1.0 on a copy of `examples/intro-graph`, without renaming | Valid |

### Not covered

- **Browser app:** only the server's API was used, so how the library shows the problem hasn't been seen.

## Step 5: keep comments when saving a manifest

### Change

- `packages/qst-core/graph/manifest_edit.go`: `editManifest` rewrites only the fields whose value changed. The others stay as written, with their comments, quotes and list style. It covers saving settings, and renames and deletes that change a tour.
- **Lists:** unchanged tours, sources, authors, subjects and scopes keep their comments, even when others in the same list change. Changed ones are written again without comments.
- **Missing fields:** they are only added if they get a value, in the order of the format.
- **Undefined fields:** they are dropped, as before, including those inside a tour or source.
- **Indentation:** it stays the file's own. New manifests, and files without indented lists, use 2 spaces.
- **Safety check:** if the result doesn't read back as the intended manifest, such as with anchors or merge keys, the whole file is written again without comments.
- **Titles and descriptions:** if only spaces or line breaks around the text would change, it stays as written. Before, any save trimmed them.
- Renames and deletes work out the new manifest before their first write, as in step 1.
- `packages/qst-core/graph/manifest_edit_test.go`: new tests, `TestSavingSettingsKeepsTheRestOfTheManifest` and `TestRenameAndDeleteKeepTheRestOfTheManifest`. They include the cases from `tour_save_test.go` in `qst`.

If nothing changes, the file stays the same byte for byte. Otherwise the YAML library still drops blank lines, and joins the lines of a folded description. `qst` loses them too.

### Test

On the old code, 22 of the 25 cases fail. The other three check that anchors, merge keys and aliases fall back to the full rewrite, which the old code always did. All 25 pass after the fix.

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `make build` | Passed |
| `go vet ./packages/... ./apps/web-cli/... ./apps/local/...` | Passed |
| `gofmt -l packages apps` | No files listed |

### Real graphs

Old and new code made the same six edits on copies of 29 graphs. Wherever an edit was saved, the manifest had the same data and the graph the same validation result. The rest weren't saved by either version, and left the manifest unchanged.

| Edit | Saved by both | Saved by neither |
|---|---|---|
| Save settings without a change | 26 | 3 |
| Change the title | 26 | 3 |
| Set an author | 26 | 3 |
| Add a tour | 26 | 3 |
| Rename a guide that is in a tour | 19 | 10 |
| Delete a guide that is in a tour | 16 | 13 |

The first run found that undefined fields inside unchanged tours were kept, in two graphs. The old code dropped them, so the new code now does too.

None of these manifests has a comment, so the tests and the trial below are what cover comments.

### Tried on a commented copy of `intro-graph`

| What | Result |
|---|---|
| `quest serve` API: change the title | Only that line changed, and its comment stayed |
| `quest serve` API: set an author, from the revision of the last save | `authors` and `format: 2` added |
| `quest serve` API: rename a guide | Only the tour with that guide changed, and lost its comment |
| MCP `update_graph`: set a source | `sources` added, and `format` raised to 3 |
| MCP `preview_change` and `confirm_change`: delete a guide | Only its line in the tour was removed |
| `quest check` afterwards | 0 errors, 0 warnings |

An added `format` goes above a comment that is directly on top of `title`.

### Not covered

- **Browser app:** only the server's API was used, so the settings editor hasn't been tried.
- **`qst` format guide:** it says that Quest Studio removes comments whenever it saves a manifest. That is wrong from the next release of `quest`, and is still to be updated.

## Step 6: keep formatting when renaming or deleting a guide

### Change

- `packages/qst-core/internal/guiderefs`: `Rename` (new) and `Remove` change only the text that names a guide or quiz. They come from `study.go` and `study_delete.go` in `qst`.
- `packages/qst-core/quizzes/cascade.go` and `packages/qst-core/curriculum/cascade.go`: they find the places that name a guide or quiz, and leave the editing to `guiderefs`. Their full rewrites are gone.
- **What stays:** comments, blank lines, indentation, quotes and Windows line endings. A comment directly above a removed entry stays too. Before, it went with the entry.
- **Quotes:** a new name gets them where `qst` adds them, such as `'New, it''s'`.
- **Safety check:** the result must hold the intended data. If it doesn't, or the layout can't be edited in place, the whole file is written again and checked the same way. If that fails too, nothing is saved.
- **Unlike `qst`:** layouts where `qst` stops get the full rewrite, and removing a guide also removes aliases to its name.
- **Tests:** new ones for `guiderefs`, quizzes and curriculums, with the cases from `qst`. `TestRenameSampleGraph` now compares the quiz and curriculum byte for byte.

### Test

On the old code, `TestCascade`, `TestRenameGuideRefs` and `TestPlanGuideRemoval` fail. They pass after the change. `TestRenameSampleGraph` passes on both, because the full rewrite happens to keep the sample's layout.

A throwaway fuzz test ran `Rename` and `Remove` on about 2.8 million generated files, without a crash or a name left behind.

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `make build` | Passed |
| `gofmt -l packages apps/local apps/web-cli` | No files listed |
| `golangci-lint run ./packages/qst-core/...` | Nothing in the changed files. The 13 problems for step 7 are still there |

### Real graphs

Old code, new code and `qst` made the same changes on copies of 28 graphs, with up to six guides and three quizzes in each.

| Change | Number | Result |
|---|---|---|
| Rename or delete a guide | 248 | Quizzes and curriculums match `qst` byte for byte |
| Rename or delete a guide | 20 | Saved by old and new code. `qst` stopped, because a guide has no frontmatter |
| Rename or delete a guide | 24 | Refused by old and new code with the same message |
| Rename or delete a quiz | 94 | Saved by old and new code. Not compared with `qst` |

- Only entries for the renamed or deleted guide or quiz changed.
- The data matched the old code's, except in one quiz where the old code was wrong: its full rewrite added a blank line inside a solution.
- `quest check` gave the same result before and after on the 28 untouched graphs.

### Tried on a throwaway graph

| What | Result |
|---|---|
| `quest serve` API: rename a guide | Only its name changed, in a quiz and a curriculum |
| `quest serve` API: delete a guide | Only its entries were removed, and an emptied list became `[]` |
| MCP `preview_change` and `confirm_change`: rename a quiz | Only its name changed in the curriculum. The quiz's own file was written again |
| MCP `preview_change` and `confirm_change`: delete a quiz | Only its entry in the curriculum was removed |
| `quest check` afterwards | 0 errors, 2 warnings about guides without links |

### Not covered

- **Renaming a quiz or curriculum itself:** this still writes its own file again, which drops blank lines and can add one inside folded text. It needs its own fix.
- **`qst delete` can crash:** this happens if a flow list has an alias before the removed entry, or if a file has the line separator U+2028. None of the real quizzes and curriculums has either. Step 18 replaces that code.
- **Browser app and Windows:** only the server's API and MCP were used, on Linux.

## Step 7: fix lint problems

### Change

- **Lint:** the 13 problems in the engine are fixed. Six struct literals in `curriculum/mutate.go` are now type conversions, five `if` chains are tagged switches, a file name comparison uses `strings.EqualFold`, and the unused `parseGuideFile` is gone.
- **Functions only tests called:** removed. They were `RenameGuideRefs` in `quiz`, `quizzes`, `curriculum`, `practice` and `journal`, `quiz.DeleteItemsForGuide` and `practice.DeleteRecordsForGuide`. The `Plan…` functions remain, and `editItems` and the counts that only the removed functions used are gone too.
- **Tests:** they now write what the `Plan…` functions return. They check the files instead of the returned counts.
- **Newer format:** the error names no program. It reads "this graph uses format 5, but this version supports only up to format 4. Update to a newer version to open it".

`strings.EqualFold` treats a few more letters as equal than comparing lowercase names did, such as `σ` and `ς`. It only decides whether to look for a file at the new name, and a guide there is already refused as a duplicate.

### Checks

| Command | Result |
|---|---|
| `golangci-lint run ./packages/qst-core/...` | 0 problems, also with `GOOS=windows`, `GOOS=darwin` and the config from `qst` |
| `make check` | Passed |
| `make test` | Passed |
| `make build` | Passed |
| `gofmt -l packages apps/local apps/web-cli` | No files listed |

No behavior changes apart from the error message, so there is no new test. The format tests expect the new text.

### Real graphs

Old and new code were compared on 37 graph folders, some of them copies of each other.

| What | Result |
|---|---|
| `quest check` | Same output and exit code for all 37 |
| Load questions, quizzes and curriculums, including the curriculum editor's input | Same for all 37 |
| 208 renames and deletes on copies, up to three guides in each graph, 191 of which changed files | Same results and files. Times in notes and practice history were ignored |

`quest check` on a graph with `format: 5` showed the new message and exit code 1.

### Not covered

- **Browser app and MCP:** neither was used.
- **Lint outside the engine:** `golangci-lint` still reports 9 unchecked errors in `apps/local` and `apps/web-cli`. The plan only covers the engine, and `quest` doesn't run the linter in CI.

## Step 8: change the license to AGPLv3

### Change

- `LICENSE`: the GNU Affero General Public License v3.0, copied from `qst`.
- `README.md`: names the new license.
- `apps/site/index.html` and `apps/site/catalog.html`: the footers say AGPLv3.

Releases that are already out stay under GPLv3. All commits are by one author, apart from the co-author lines that name Claude. No `package.json` names a license, and no source file has a license header, so nothing else needed to change.

A license change has no new behavior, so there is no new test.

### Checks

| What | Result |
|---|---|
| `cmp LICENSE` with the one in `qst` | Identical |
| `diff` with `agpl-3.0.txt` from gnu.org | Only two lines of the appendix wrap differently |
| `make check` | Passed |
| `make test` | Passed |
| `make build` | Passed, including the site |
| The built site, served with `vite preview` | `/` and `/catalog` say AGPLv3 |

### Not covered

- **Deploy:** the landing site hasn't been deployed, so qstweb.org still says GPLv3.
- **Appearance:** the footers were checked as text, not looked at in a browser.
- **Release archives:** `scripts/build-quest-release.sh` copies `LICENSE` into them. It wasn't run.

## Step 9: link to the license and source

### Change

- `packages/qst-ui/src/components/viewer/HelpMenu.tsx`: the Help menu has a third link, "Quest license and source code". It opens the repository in a new tab.
- `packages/qst-ui/src/stores/viewer/helpLinks.ts`: the link's label and address.
- `packages/qst-ui/src/components/viewer/helpMenu.test.tsx`: new test.

The Help menu is in the top bar of every viewer page, so the link is always within reach. The label names Quest because the welcome page can show the graph's own license. Like the other help links, it sends no referrer, because a published graph's address is secret.

### Test

The new test failed before the change and passes after it. It checks the link's address and label, and that it sends no referrer.

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `pnpm -r --workspace-concurrency=1 --if-present run build` | Passed |
| `make build-cli build-local` | Passed |
| `gofmt -l packages apps/local apps/web-cli` | No files listed |

### Tried in Chrome

A copy of `examples/intro-graph` was opened in all three places. Each showed the link on one line in the Help menu.

| Where | How | Page |
|---|---|---|
| Local app | `quest serve` | A guide, in Read mode |
| Published graph | `qst-web dev`, which serves the same viewer | Welcome page |
| Website made with Share | ZIP downloaded through the `quest serve` API, unpacked two folders deep and served by a plain file server | Welcome page |

Clicking the link in the local app opened the repository on GitHub.

### Not covered

- **License on GitHub:** the repository there still has GPLv3 until step 8 is pushed.
- **Graphs that are already published:** nothing was deployed or published, so they don't have the link yet. Websites already made with Share need to be made again.
- **Pages outside the viewer:** the local app's library page and its Edit mode have no Help menu, so they don't have the link. The plan only covers the viewer.
- **Narrow screens and the light theme:** neither was tried. The menu's size and colors didn't change.

## Step 10: add the engine from quest

This step changes the `qst` repository.

### Change

- `engine/`: a copy of `packages/qst-core` from `quest` at `f840fc1`, with new import paths. It has 99 files, including tests and test data.
- `go.mod`: `golang.org/x/sys` is now a direct dependency, because the engine's file lock uses it on Windows. Its version stays the same.
- `AGENTS.md`: `engine` is a commit scope.
- `docs/format.md`: the two links to shared test data point to `engine/`.

No `qst` command uses the engine yet, so nothing changes for users. The engine brings its own tests, so there are no new ones.

### The copy

`diff -r` between `packages/qst-core` and `engine` shows 121 changed lines, all of them import paths. With the paths changed back, the two folders are identical. `.gitignore` in `qst` leaves out none of the files.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...`, also with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine` | No files listed |
| Build and vet for Windows and macOS (amd64 and arm64), and Linux arm64 | Passed |
| Build from a clean clone | Passed |

### Tried with quest

The change was committed in a throwaway clone of `qst`. A throwaway copy of `quest` without `qst-core` then required that commit through `go get`, as step 11 will.

| What | Result |
|---|---|
| `go get` and `go build` for `quest` | Passed |
| Go tests of `quest` | Passed, except `TestCannotPublishOrCommit`, which step 11 fixes |
| `quest check` with the old and the imported engine on 29 graph folders | Same output and exit code for all 29 |

### Not covered

- **Push:** nothing is pushed. Step 11 needs the commit on GitHub, and the trial used a local clone in its place.
- **Tests on Windows and macOS:** the code was only built and vetted for them. The tests ran on Linux.
- **Browser app and MCP:** neither was used. Step 11 checks them.
- **Comments in the engine:** some still describe it as a copy of code in `qst`, or name files that are only in `quest`, such as `packages/qst-ui/src/stores/segments.ts`. This step only changes import paths, so they are left for step 11.

## Step 11: use the engine from qst

### Change

- `packages/qst-core`: deleted. 23 Go files import `github.com/Carter907/qst/engine/...` instead.
- `go.mod`: requires `qst` at `dca929e`, the commit from step 10. `golang.org/x/sys` and `gopkg.in/yaml.v3` are now indirect dependencies, at the same versions.
- `apps/local/cmd/quest/main_test.go`: `TestCannotPublishOrCommit` checks every package from a `github.com/Carter907/` module. It fails if it finds none from this repository or none from the engine.
- `packages/qst-ui/src/stores/testdata/segments.json`: moved here from `qst-core`. The TypeScript tests use it.
- `scripts/sync-segments.sh`: new. It copies `segments.json` from the required version of `qst`, or compares the two with `--check`. `make check` and CI run the comparison, and `make sync-segments` makes the copy.
- `.gitignore`: `go.work` and `go.work.sum`.
- `.githooks/commit-msg`: `core` is no longer a suggested scope.
- `AGENTS.md`, `README.md`, `docs/` and code comments: new paths and rules. `AGENTS.md` has a new section on changing the engine.

In `qst`, comments in 11 engine files no longer call the engine a copy of the `qst` code, or name `quest` files as if they were in `qst`. That is a separate commit there, and `quest` doesn't need it.

### The engine

Before the change, `engine/` at `dca929e` was compared with `packages/qst-core`. With the import paths changed back, the two folders were identical.

### Test

With only the imports changed, the old `TestCannotPublishOrCommit` failed, as the plan expected. The new one passes. In a throwaway copy with a local engine, it failed when the engine imported `os/exec`, and again when it imported `net/http`.

The `segments.json` comparison passes, fails after the copy is changed, and passes again after `make sync-segments`.

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `make build-local` and `make build` | Passed |
| `gofmt -l packages apps/local apps/web-cli` | No files listed |
| `go build ./...` for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |
| The engine's tests, run with the dependency versions of `quest` | Passed |
| In `qst`, with the new comments: `golangci-lint`, build, CLI documentation parity and tests | Passed |

### Real graphs

`quest check` from before and after the change ran on 29 graph folders. The output and exit code were the same for all 29.

### Tried in the browser app and through MCP

The program from `make build-local` ran on a copy of `examples/intro-graph`.

| What | Result |
|---|---|
| Rename a guide through MCP, with `preview_change` and `confirm_change` | The guide, the prerequisite, the tour and the quiz that name it were updated. `check_graph` found no problems. |
| Open the graph in Chrome | It showed the renamed guide |
| Edit another guide and save | The text was on disk, and the graph was still valid |
| Share | The dialog found no problems. The ZIP was downloaded through the API, unpacked two folders deep and served by a plain file server. The site showed both changes. |

### Not covered

- **CI:** the changed workflow hasn't run on GitHub, because nothing is pushed.
- **Windows and macOS:** the code was only built for them.
- **The download button in Share:** it wasn't clicked. The API request it sends was used instead.
- **Engine tests:** `make test` and CI here no longer run them. They run in `qst`.

## Step 12: add learning paths and line coverage

This step changes the `qst` repository.

### Change

All new code is in `engine/graph/`, ported from `internal/graph/` to the engine's types.

- `solver.go`: the study order for a whole graph, and the paths before and after a guide. `GraphDTO.ScopeLevel` is new and replaces `GetScopeValue`.
- `index.go`: the guides that depend on a guide, its parents, and the tours it is in.
- `analytics.go`: the longest prerequisite chain and the depth of sub-guides.
- `coverage.go`: `AnalyzeGuideCoverage`, which lists the sub-guides that cover each line.
- `.gitignore`: an exception for `engine/graph/coverage.go`. The `coverage.*` rule hid it, as it once did `cmd/coverage.go`.

No `qst` command uses the new code yet, so nothing changes for users. The old code stays until its commands move.

### Differences from the old code

- Guides whose scope isn't in the manifest are grouped by scope name. Their groups used to come in a random order.
- When several prerequisite chains are the longest, the same one is always returned. It used to be random.
- Coverage stops at the end of the body. In the old code, a segment such as `4-9000000000000000000` loops over every number.
- A guide whose body is one blank line has 0 lines instead of 1, because the engine leaves out the last newline. The engine already reports such a guide as an error.
- `PathOptions.IncludeSubguides` is gone, because the solver never read it.
- `InDegree`, `OutDegree`, `IsOrphan` and the index's list of guides are gone. Only `qst stats` uses `IsOrphan`, and the engine's `ComputeStats` already lists orphans. Its rule differs: a guide in a tour isn't an orphan.

### Test

The tests for this code came with it. New ones cover the JSON of a path, the path options, the same answer on every run, and coverage line by line.

With the random order put back, the two tests for the same answer failed. With the end of the body no longer checked, the coverage test ran until its time limit.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...` | 0 problems |
| `golangci-lint run ./engine/...` with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All but the Windows and macOS lint and the builds for other systems ran in a clean clone with the change committed.

The Go tests of `quest` also passed with the changed engine, in a throwaway copy.

### Real graphs

A throwaway program ran the old and the new code on 29 graph folders with 1,942 guides.

| What | Compared | Differences |
|---|---|---|
| Learning paths, as JSON | 15,652 | 0 |
| Dependents, parents and tours of a guide | 1,942 | 0 |
| Coverage of a guide | 1,942 | 0 |
| Depth of sub-guides | 29 | 0 |
| Longest chain | 29 | 0. In 14 graphs the old answer changed between runs, and the new one was always one of them. |

In 3 graphs the engine keeps guides that the old code skips, 52 in all. They were left out of the comparison.

Two made-up graphs, one with odd files and one with a cycle, gave the same results except for the blank body described above.

### Not covered

- **The commands:** `list`, `inspect`, `coverage`, `stats`, `path` and `view` still use the old code. Step 15 moves them.
- **`FormatResolvedRanges` and `HasResilientSelectors`:** `qst inspect` uses them for display. The plan doesn't list them here, so step 15 has to bring them or replace them.
- **Guides the old code skips:** the new functions include them if they are passed in. Step 15 has the commands leave them out.
- **Tests on Windows and macOS:** the code was only built and linted for them.

## Step 13: add .kng archives

This step changes the `qst` repository.

### Change

- `engine/archive/`: new, ported from `internal/graph/archive.go`. `Pack` writes a `.kng` file and returns the files it left out. `Unpack` writes the files of one to a folder.
- `engine/graph/graph.go`: `IsGuidePath`, `IsIgnoredDir` and `WalkDir` are exported, so that packing and loading share one rule for which files are guides.
- `cmd/free.go`: uses `Unpack`. It still doesn't check the graph.
- `AGENTS.md`: the section on archives names the new package.

`qst form` still uses the old code, and step 16 moves it. `qst build` and `qst serve` use the old code until step 20 removes them.

### Differences from the old code

- **Fixed:** `qst free graph.kng .` works. It used to stop with "illegal file path" at the first file, because the check for files outside the folder didn't understand `.`.
- Errors from closing a file are returned, for example when the disk is full. The old code ignored them, and could report success for an incomplete archive or file.

### Test

The tests for this code came with it. New ones cover unpacking into the current folder, more kinds of paths that lead outside the folder, and symbolic links in an archive, which become normal files.

With the check for files outside the folder removed, its test failed. With the old check put back, the test for the current folder failed.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...` | 0 problems |
| `golangci-lint run ./engine/... ./cmd/...` with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine cmd` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All but `gofmt` ran in a clean clone with the change committed. The Go tests of `quest` also passed with the changed engine, in a throwaway copy.

### Real graphs

A throwaway program compared the old and the new code. It used 37 graph folders, some of them copies of each other or test data, and a made-up graph with odd files.

| What | Compared | Differences |
|---|---|---|
| Pack a graph: names, order, content, permissions and times in the archive, and the files left out | 38 graphs, 2,383 files | 0 |
| Unpack an archive: names, content and permissions | 190 archives, 10,820 files and folders | 0 |

Of the 190 archives, 152 were made by `qst form` from all seven release tags, `v0.1.0-rc.1` to `v0.1.0`. The other 38 came from the current code. A release couldn't pack every graph, because `form` checks it first and older versions refuse some of them.

### Tried with qst free

The old and the new program ran the same commands. Output and exit codes were the same, apart from the fix for `.`.

| Command | Result |
|---|---|
| Unpack `examples/intro-graph` | Identical to the original folder |
| Unpack to a folder given as an argument, and with `-o` | Worked |
| Unpack an archive with a file named `../../evil.txt` | Refused, exit code 1 |
| Unpack an archive that isn't a valid graph | Worked, as before |
| Unpack a file that doesn't exist | Error, exit code 1 |

### Not covered

- **Windows and macOS:** the code was only built and linted for them.
- **Closing errors:** no test covers them, because that needs a full disk.
- **An unpack that stops halfway** leaves the files it already wrote, as before.

## Step 14: add tour, link and tag edits

This step changes the `qst` repository.

### Change

All new code is in `engine/graph/`, ported from `internal/graph/` to the engine's types.

- `frontmatter.go`: finds frontmatter, adds it to a file that has none, and replaces it in a guide. It also lists the Markdown files of a folder.
- `guide_edit.go`: `LinkGuides`, `UnlinkGuides`, `AddTags` and `RemoveTags`. `ValidatePrerequisiteLink` and `ValidateSubGuideLink` are exported too, because `qst add` checks links for a guide that doesn't exist yet.
- `tours.go`: `CreateTour`, `DeleteTour`, `AddGuidesToTour` and `RemoveGuideFromTour`. They use the manifest editing from step 5.

Every edit holds the engine's lock from reading to writing. Links are checked under the lock, and so are the guides added to a tour. One bad item means nothing is saved.

A guide edit replaces only the frontmatter, in the same style as before, and keeps every byte of the body.

No `qst` command uses the new code yet, so nothing changes for users. The old code stays until its commands move.

### Differences from the old code

- Several tags or tour guides are saved together or not at all. A failure halfway used to leave the earlier ones saved.
- Tour edits keep more of the manifest: comments in tours that didn't change, and the file's indentation.
- Guide edits keep a byte order mark and mixed line endings. New frontmatter lines use the line ending of the file's first line.
- Writes are atomic. Adding frontmatter also writes through a symbolic link instead of replacing it, and refuses a read-only file.
- `CreateTour` refuses a blank name, and a name that differs from an existing tour only in surrounding spaces.
- Two error messages have new wording. What is refused is the same.
  - A segment that isn't a selector: `invalid selector 'x y': expected a line (4), range (4-8), heading (## Title) or marker (@id)`. It used to mention `strconv.Atoi`.
  - A guide without frontmatter: `missing YAML frontmatter in <file>`. It used to be `failed to parse <file>: invalid or missing YAML frontmatter`.

As before, comments and fields that the format doesn't define are dropped from edited frontmatter, and a cycle anywhere in the graph blocks every new link.

### Test

The tests for this code came with it. New ones cover the bytes that must stay the same, one bad item among good ones, guides that can't be edited, `quest.yaml` graphs, and many edits at the same time.

The code was broken on purpose in 39 ways, among them each lock, refusal and link check. A test failed every time.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...`, also with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `go test -race -count=3 ./engine/graph` | Passed |
| `gofmt -l engine cmd` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All but the race detector ran in a clean clone with the change committed. The Go tests of `quest` also passed with the changed engine, in a throwaway copy.

### Real graphs

A throwaway program ran the old and the new code on copies of 49 graph folders with 2,214 Markdown files. Some folders are copies of each other or test data.

| What | Compared | Differences |
|---|---|---|
| Tag, link and unlink edits: the bytes of the guide, and errors | 10,726 | 0 |
| Adding frontmatter: the bytes of the file, and errors | 2,214 | 0 |
| Tour edits: the data in the manifest, and errors | 615 | 0 |
| Link checks on pairs of guides: result and message | 618,153 | 4,520, all the new wording for a segment |
| Finding frontmatter in a file | 2,214 | 0 |
| Refusing a guide without frontmatter | 52 | 52, all the new wording |

In the two largest graphs, the pairs were a random sample.

### Not covered

- **The commands:** `add`, `link`, `unlink`, `tag`, `tour` and `format` still use the old code. Step 17 moves them.
- **Left for step 17:** the starter guide of `qst new`, creating a manifest in a folder that already exists, and creating a guide in `qst`'s style. The engine has none of them yet.
- **Windows and macOS:** the code was only built and linted for them.

## Step 15: read graphs with the engine

This step changes the `qst` repository. It took three commits, because the engine and the diagrams needed changes first.

### Change

- `engine/graph/`: `qst` skips guides it can't read, with a warning, while the engine keeps them. A new loader returns only the readable guides, and the reason for each one it skipped. `LoadManifest` is exported, for commands that need only the manifest.
- `internal/mermaid/`: new, the diagrams of `qst view` on the engine's types. `internal/ssg` keeps its own copy until step 20.
- `cmd/`: `list`, `inspect`, `coverage`, `stats`, `path` and `view` use the engine.
- `docs/usage.md`: describes the orphaned guides in `qst stats`.

The commands that edit graphs still use the old code. Step 17 moves them.

### Differences from the old code

- `stats` lists the names of the orphaned guides under their number. A guide in a tour no longer counts as one.
- `stats` always shows the same longest chain. When several were equally long, the old code picked one at random.
- `path --save-tour` uses `CreateTour` from step 14, so it locks the graph, refuses a blank name and usually keeps the manifest's indentation. It also doesn't add an empty `name` to tours without one.
- Some error messages have the engine's wording: a missing manifest, a newer format, and frontmatter that is invalid or not closed.
- In a folder with only `qst.yaml`, commands that need a manifest say to rename it.
- Scopes that aren't in the manifest are printed in alphabetical order.
- A body of one blank line counts as 0 lines, not 1.

### Test

New tests cover skipped guides, orphaned guides, the lines of a segment, the JSON of `qst path`, and blank tour names. Run against the old commands, only the tests for orphaned guides and blank tour names failed, and both cover intended changes.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...`, also with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine cmd internal/mermaid` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All ran in a clean clone with the change committed. The Go tests of `quest` also passed with the changed engine, in a throwaway copy.

### Real graphs

The old and the new program ran the same commands on copies of 37 graph folders, with up to 12 guides sampled from each, and on a made-up graph with odd files. Output, errors and exit codes were compared.

| Command | Runs | Differences on the 37 graphs |
|---|---|---|
| `path --format json` | 1,540 | 0 |
| `path` | 518 | 0 |
| `view` | 442 | 0 |
| `inspect` | 404 | 0 |
| `coverage` | 366 | 0 |
| `list` | 76 | 0 |
| `list` with `--scope` and `--tags` | 688 | 0 |
| `stats` | 38 | Only the names of orphaned guides and the longest chain |

The made-up graph also showed the new wording for invalid frontmatter, the count for a blank line, and one orphaned guide less because it is in a tour.

The diagrams were also compared for every guide: 38 whole graphs and 2,053 guides, with no differences.

After `path --save-tour` on the 37 graphs, the output was the same. The data in the manifest was too, except for the empty tour names in one graph.

### Not covered

- **Guides that weren't sampled:** only `view` was compared for every guide.
- **`path --save-tour` on the made-up graph:** it has an unreadable file, so the script couldn't copy it.
- **Windows and macOS:** the code was only built and linted for them.
- **Left for step 17:** a test of `qst link` expects the old wording for invalid frontmatter.

## Step 16: check graphs with the engine

This step changes the `qst` repository. `qst validate` and `qst form` now refuse the same graphs as `quest check`.

It takes two commits, because the engine needed a new warning first.

### A warning the engine didn't have

The first comparison found one difference that isn't in the plan's list. When a question inside a quiz has a `guide_id` that doesn't match any guide, the old `qst validate` warned and the engine said nothing. [qst's format guide](https://github.com/Carter907/qst/blob/main/docs/format.md#study-files) says the field names a guide, so the engine now warns too.

It isn't an error, because deleting a guide keeps the questions about it in quizzes. Once `quest` uses this version of the engine, `quest check` and Quest Studio also show the warning, and the preview of a change lists it as a new problem. The plan's list for `quest` now says so.

### Change

- `engine/quizzes/check.go`: the new warning.
- `cmd/validate.go`: uses the engine's check. Guides without links are one warning line with their number, and other warnings are shown one by one.
- `cmd/form.go`: uses the same check and the engine's archives. It prints errors but no warnings, as before.
- `docs/usage.md` and `docs/cli/`: describe the new checks, and that questions kept by `qst delete` are reported until they are moved.

### Differences from the old code

- The rules under "Now refused" in the plan apply. `form` also checks study files, which it didn't before.
- Errors have the wording of `quest check`, one on each line. More of them are shown at once, because the old code stopped at the first broken rule.
- Warnings about planned guides name the curriculum and unit, but no longer the line. A file or project folder that doesn't exist and a missing quiz are now reported too.

### Test

`TestCheckedGraphs` runs `validate` and `form` on 12 small graphs, and checks that `form` writes no archive for a refused one. Against the old commands, 10 of the 12 cases fail. The other two are valid graphs without warnings. `TestCheckFiles` in the engine covers a quiz question about a missing guide, which fails without the new warning, and one without a guide. Three older tests now expect the engine's wording or use a valid `items.yaml`.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...`, also with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine cmd` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All ran in a clean clone, once with only the engine commit and once with both. The Go tests of `quest` also passed with the changed engine, in a throwaway copy.

### Real graphs

The old and the new program ran on 37 graph folders, some of them copies of the same graph.

| Result of `validate` and `form` | Folders |
|---|---|
| Accepted before and now | 26 |
| Refused before and now | 6 |
| Accepted before, refused now | 5 |
| Refused before, accepted now | 0 |

- On all 37, `qst validate` gave the same errors, warnings and exit code as `quest check` built with the same engine, and the same number of guides without links.
- For the 26 accepted graphs, `form` wrote identical archives and printed the same output.
- The 5 newly refused graphs all have study files that `quest check` refuses: quizzes about missing guides in two, one of which also names missing curriculum files, invalid questions in two, and a question whose segment is longer than its guide in one.
- All 46 names that the old program warned about are still reported.

### Made-up graphs

Both programs also ran on 52 small graphs, each with one odd or broken thing. 11 are newly refused, all covered by the plan's list, and none is newly accepted. No message is lost.

### Not covered

- **The new warning in Quest Studio:** it wasn't tried in the browser. None of the 37 folders has a quiz question about a missing guide, so only the made-up graph and the tests show it.
- **`quest` itself:** it still uses the engine without the warning until its version of `qst` is updated.
- **`qst build` and `qst serve`:** they use the old rules until step 20, so `qst build` can accept a graph that `qst validate` refuses.
- **`internal/graph/study_check.go`:** only its own test uses it now. Step 20 removes the folder.
- **Windows and macOS:** the code was only built and linted for them.

## Step 17: edit graphs with the engine

This step changes the `qst` repository. `new`, `add`, `link`, `unlink`, `tag`, `tour` and `format` now use the engine. Only `rename`, `delete`, `build` and `serve` still use `internal/graph`.

It takes two commits, because the engine couldn't yet create a guide or a manifest the way `qst add` and `qst new` do.

### Change

- `engine/graph/guide_file.go`: creates a guide file, and refuses a name that is taken.
- `engine/graph/manifest.go`: adds a manifest to an existing folder, and never replaces one.
- `engine/graph/guide_edit.go`: removing no tags leaves the file unchanged.
- `cmd/`: the seven commands and their interactive forms use the engine. `resolveGuide` had no callers left, so it is gone.

### Differences from the old code

Two differences aren't in the plan's list. In both, the engine's side is right:

- **`link --preview`** no longer shows an empty last line. That line isn't in the guide, and a segment that used it was refused.
- **A new manifest** is indented with 2 spaces instead of 4, like those from `quest`.

The rest follows from the engine edits of step 14:

- Several tags or tour guides in one command are saved together or not at all. Before, the ones before a mistake were kept.
- Each edit locks the graph and replaces the file in one go. `add --in-place` and `format` also refuse read-only files now, and write to the target of a symlink instead of replacing the link.
- Editing a tour keeps the manifest's comments and usually its indentation. Fields that `qst` doesn't know are still dropped.
- Editing a guide keeps its byte order mark and mixed line endings.
- `tour create` refuses a blank name, and one that differs from another only in surrounding spaces.
- `new --starter` refuses if another folder of the graph has a guide named "starter".
- `tag add`, `tag remove` and `unlink` need a manifest that can be read.
- Some errors have the engine's wording. A folder with only a `qst.yaml` gets the hint to rename it.

### Test

- **Engine:** new tests cover the created files, taken names, the same guide created 8 times at once, the lock, and a manifest that already exists.
- **Commands:** new tests cover saving several items together, the last line of `--preview`, and the exact files that `qst new` writes. All three fail with the old commands. An older test of `qst link` now expects the engine's wording for invalid frontmatter.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...`, also with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine cmd` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All ran in clean clones, one with only the engine commit and one with both. The Go tests of `quest` also passed with the changed engine, in a throwaway copy.

### Real graphs

The old and the new program ran the same commands on copies of 37 graph folders, some of them copies of the same graph, with up to 12 guides sampled from each. Output, exit codes and every file were compared after each command.

| Command | Runs | Different | What differs |
|---|---|---|---|
| `new` | 74 | 0 | |
| `add` | 2,883 | 0 | |
| `add --in-place` | 708 | 0 | |
| `format` | 782 | 0 | |
| `unlink` | 927 | 0 | |
| `tag list` and `tour list` | 74 | 0 | |
| `link` | 2,913 | 36 | Wording for a segment that isn't valid |
| `link --preview` | 354 | 354 | Only the empty last line |
| `tag add` and `tag remove` | 1,860 | 354 | Wording for a tag that isn't there |
| `tour` edits | 771 | 282 | Formatting of the manifest |

In 281 of the 282 manifests the data is the same. In the last one, tours without a name no longer get an empty `name`, as in step 15.

### Made-up graphs

133 commands ran on a graph with odd files: Windows and mixed line endings, a byte order mark, symlinks, read-only files, broken and duplicate guides, and missing, broken and too new manifests. Every difference is one of those above.

All 37 real folders have a manifest, so `qst new` was also compared in an empty folder, with and without `--starter --strict-coverage`. Only the indentation of the manifest differs.

### Commands at the same time

300 `tag add` commands ran on one guide, 10 at a time:

| Program | Tags saved | Stopped with an error | Lost without an error |
|---|---|---|---|
| Old | 241 | 5 | 54 |
| New | 298 | 2 | 0 |

With the new program, the 2 errors come from a bug in the engine: `WalkDir` in `engine/graph/graph.go` fails when the temporary file of another command disappears while it lists the folder. Nothing is lost, and running the command again works. It isn't fixed here, and can affect `quest` too.

### Not covered

- **Interactive forms:** a script tried `link`, `unlink`, `add` and `format` with both programs. The results were the same, except in the form for linking a sub-guide. There, key presses were lost in half of the runs with both programs, so that form was only compared in the runs that worked. It wasn't tried by hand.
- **Guides that weren't sampled:** up to 12 of each graph were edited.
- **Windows and macOS:** the code was only built and linted for them.

## Step 18: rename and delete with the engine

This step changes the `qst` repository. `rename` and `delete` now use the engine, so only `build` and `serve` still use `internal/graph`.

It takes four commits. Three change the engine first: one so that `qst delete` can go ahead despite new graph errors, and two for problems that turned up while testing.

### Change

- `engine/workspace/cascade.go`: an option to delete a guide even if that adds graph errors, and a preview that doesn't read notes or practice history. A web request can't turn the option on, so `quest` still refuses such a delete.
- `engine/graph/mutate.go` and `guide_edit.go`: renaming or deleting a guide keeps the text of the guides that refer to it.
- `engine/practice/practice.go`: the error for a damaged `.practice_history.json` names the file.
- `cmd/rename.go` and `cmd/delete.go`: use the engine. `cmd/guide.go` loses two functions that nothing else used.
- `docs/usage.md` and `docs/cli/`: describe the changes below.

### Two differences that weren't in the plan

**The text of other guides.** The engine wrote every guide that refers to the renamed or deleted one again in its own style. It changed line endings to LF, added a missing last newline, and reordered and re-indented the frontmatter. `qst` kept all of that, and its side is right, as in step 14 and decision 4. The engine now does the same.

This also changes `quest`. Its renames and deletes keep the body, line endings and byte order mark of those guides, and write their frontmatter in the style of `qst`. Saving a guide in the editor still writes the other style.

**Wrong types in `items.yaml`.** Both commands now refuse to edit a graph where a value in `items.yaml` has the wrong type, such as text that YAML reads as a mapping. The engine's side is right: nothing changes, the error names the line, and `qst validate` already refuses the file.

### Differences from the old code

`rename`:

- Notes, practice records and finished curriculum units follow the guide. A second line gives the numbers, such as "Also updated 4 notes and 1 practice record."
- It refuses names that don't work on Windows, and stops if notes or practice history can't be read.

`delete`:

- It lists the graph problems that it adds, and says what `qst validate` will report about the questions it keeps. `--dry-run` shows both.
- `--with-questions` also removes the guide's practice records, so it stops if practice history can't be read. Attempts at questions that stay in a quiz are kept.
- `--dry-run` lists tours in the order of the manifest.

Both:

- They need a manifest that can be read.
- They work on study files with a U+2028 line separator, and `delete` on an alias before the removed guide in a list. These are bugs 2 and 3 in [the bug list](./BUG_FIXES.md).
- They keep a guide's byte order mark. Manifests change as in steps 15 and 17.
- The number of references can differ when a list names the guide twice, or when a guide names it as both prerequisite and sub-guide.
- The numbers come from a preview just before the edit. If another program writes in between, they can be out of date, but the edit itself is safe.
- Some errors have the engine's wording.

### Test

- **Engine:** new tests cover each graph rule with and without the option, that JSON can't set it, and the preview beside damaged files. `TestRenameAndDeleteKeepTheTextOfOtherGuides` has 6 kinds of guide for each command, and all fail without the fix.
- **Commands:** new tests cover notes, practice records and curriculum progress, refused renames, each new message, damaged personal files, and the layouts of bugs 2 and 3. They fail with the old commands, which crash on both layouts. Older tests changed only in wording.

### Full checks

| Command, in `qst` | Result |
|---|---|
| `golangci-lint run ./...`, also with `GOOS=windows` and `GOOS=darwin` | 0 problems |
| `go build ./...` and `go vet ./...` | Passed |
| CLI documentation parity | No changes |
| `go test -count=1 ./...` | Passed |
| `gofmt -l engine cmd` | No files listed |
| Build for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |

All ran in a clean clone with the four commits. The tests also passed after each of the engine commits. The Go tests of `quest` passed with the changed engine, in a throwaway copy.

### Real graphs

The old and the new program ran the same commands on copies of 36 graph folders, some of them copies of the same graph, with up to 12 guides from each: the 6 with the most references and 6 at random. Output, exit codes and every Markdown, YAML and JSON file were compared after each command.

| Command | Runs | Different | Manifest | Notes or practice history | Only output | Now refused |
|---|---|---|---|---|---|---|
| `rename` | 373 | 245 | 211 | 14 | 20 | 12 |
| `delete --dry-run` | 373 | 186 | 0 | 0 | 174 | 12 |
| `delete` | 373 | 259 | 211 | 0 | 36 | 12 |
| `delete --with-questions` | 373 | 242 | 211 | 9 | 17 | 12 |

A run can change both the manifest and personal files.

- **Guides and study files:** identical in every run that wasn't refused. Before the engine fix, 1,866 guide files differed.
- **Manifests:** the data is the same, except that an empty tour `name` is dropped, as in step 15.
- **Number of references:** never different.
- **Now refused:** all in one graph, which has a value of the wrong type in `items.yaml`. Nothing was changed there.
- **New messages:** 157 of the 373 deletes keep questions, and 31 add graph problems.

### Made-up graphs

31 commands ran on small graphs with Windows and mixed line endings, a byte order mark, damaged study files, notes and practice history, a `quest.yaml`, no manifest, a duplicate name, a rename that changes only case, and names that are taken or don't work on Windows. Every difference is one of those above.

### In Quest

In a throwaway copy, `qst rename` ran on copies of two real graphs. The server of the local app then returned all 4 notes of one guide and the practice record of the other under the new names. It wasn't tried in the browser.

### Not covered

- **`quest` itself:** it uses the old engine until its version of `qst` is updated.
- **Guides that weren't sampled:** up to 12 of each graph were edited.
- **Windows and macOS:** the code was only built and linted for them.

## Step 19: add quest build

`quest build [graph]` checks a graph, then writes the website that Share makes to a folder. A commit before it updates `qst` in `go.mod` to `53b5d16`, the last commit of step 18, so `quest` now has the engine changes from steps 12 to 18.

### Change

- `apps/local/cmd/quest/build.go`: the command. `--out` names the folder, which is `public` by default. `--include` adds a course file, and `--allow-search` lets search engines list the website.
- `apps/local/cmd/quest/main.go`: `check` and `build` print problems the same way, and `serve` and `build` accept flags on either side of the folder.
- `packages/bundle/folder.go`: `UpdateFolder` writes the files that `WriteZip` puts in the ZIP. `.quest-build.json` lists them, so that the next build can remove those the website no longer has.
- `scripts/test-quest-release.sh`: also builds a website.
- `README.md`, `AGENTS.md` and `docs/`: describe the command.

### Behavior

- A graph with errors is refused, and an earlier website stays as it was.
- Course files are left out and listed, unless `--include` names them.
- Files that the user added to the folder are kept.
- It refuses a folder that holds the graph, and a folder with files but no `.quest-build.json`. That includes one made by `qst build`.

### Test

New tests cover the options, each refusal, the default folders, and flags on both sides of the graph's folder. For the folder, they cover the same files as the ZIP, removing old files, a change of only upper or lower case, an update that fails halfway, and a record that names a file outside the folder.

### Full checks

| Command | Result |
|---|---|
| `make check` | Passed |
| `make test` | Passed |
| `make build` and `make build-local` | Passed |
| `gofmt -l packages apps/local apps/web-cli` | No files listed |
| `go build ./...` for Windows amd64, macOS (amd64 and arm64) and Linux arm64 | Passed |
| `scripts/test-quest-release.sh` with the program from `make build-quest` | Passed |

### Real graphs

`quest build` and the Share request of `quest serve` ran on 28 graph folders.

- **18 graphs without errors:** each was built three times into the same folder: as is, with `--allow-search` and up to two course files, and as is again. In all 54 builds, the folder had the same files as the ZIP from Share. Their contents were the same apart from the build time. Two of these graphs have course files.
- **10 graphs with errors:** both refused them with the same errors, and `quest build` made no folder.

No file in the graphs changed.

### Tried on a copy of `intro-graph`

| What | Result |
|---|---|
| Build, add a `CNAME` file, edit a guide and build again | Only that guide and the website's manifest changed, and `CNAME` was kept |
| Add an empty guide and build | Refused, and the website stayed as it was |
| Build into a folder with another file, or the one above the graph | Refused, and nothing was written |
| Build two folders deep, serve it with a plain file server and open it in Chrome | The start page and the edited guide showed, with no script errors |

### Not covered

- **CI:** it hasn't run on GitHub, because nothing is pushed.
- **Windows and macOS:** the code was only built for them.
- **A real web host:** the website was only served on this computer.

## Step 20: remove build and serve

`qst` no longer has `qst build` and `qst serve`. `quest build` and `quest serve` replace them. The commit is `d73d553` in `qst`. With `internal/graph` gone, `engine/` is the only engine.

### Change

- **Removed:** `cmd/build.go`, `cmd/serve.go`, `internal/ssg`, `internal/graph`, and the Goldmark and fsnotify dependencies.
- **Tests:** the `cmd` tests that used `internal/graph` now use `engine/graph`. `TestExamplesAreValid`, which checks every graph in `examples/`, is now in `engine/graph`.
- **`examples/qst_Architecture`:** the ten guides about the site generator and their tour are gone. The 13 other guides named old files and functions, so they were corrected.
- **Documentation:** the README, `docs/` and `CONTRIBUTING.md` point to `quest build` and `quest serve`. `AGENTS.md` drops the `graph` and `ssg` commit scopes and adds `fix(engine)`.
- **Comments:** the engine no longer says to change `internal/graph` too.

### Test

| Check | Result |
|---|---|
| `golangci-lint` for Linux, Windows and macOS | No problems |
| Builds for Linux, Windows and macOS | Passed |
| `go test -count=1 ./...` in `qst` | Passed |
| `go mod tidy` and generating the CLI pages again | No changes |
| `TestExamplesAreValid` before the remaining guides were corrected | Failed with 22 missing links, as it should |
| Go tests of `quest` with this version of the engine | Passed |

### Tried on the example graphs

| What | Result |
|---|---|
| `qst build` and `qst serve` | "unknown command", with exit code 1 |
| `validate`, `list`, `stats`, `view`, `inspect` and `coverage`, compared with the program from before this step | The same output in all 151 runs |
| `qst form`, then `qst free` on `examples/qst_Architecture` | The same files |
| `quest build` and `quest serve` on `examples/qst_Architecture`, with this version of the engine | The website was built, and the server started |

The `qst` program went from 26 MB to 13 MB.

### Not covered

- **Windows and macOS:** the code was only built and linted for them.
- **The built website:** it wasn't opened in a browser.
- **`quest` itself:** its `go.mod` still requires `53b5d16`, the last commit of step 18.
- **`ISSUES.md` in `qst`:** it still names the removed commands, as a record of finished work.
