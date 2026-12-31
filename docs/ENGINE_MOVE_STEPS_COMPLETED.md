# Engine move: completed steps

A record of the steps of [the engine move plan](./ENGINE_MOVE.md) that are done, and how each was checked.

| Step | Commit subject | Status |
|---|---|---|
| 1 | `fix(core): check every file before renaming or deleting a guide` | Committed |
| 2 | `fix(core)!: refuse guides with an empty body` | Committed |
| 3 | `fix(examples): give linked guides the same scope` | Committed |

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
