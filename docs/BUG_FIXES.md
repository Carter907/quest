# Plan: bugs found during the engine move

- **Status:** proposed, 2026-12-30. Nothing here is fixed yet.
- **Goal:** fix the bugs that turned up while checking step 6 of [the engine move plan](./ENGINE_MOVE.md) but weren't part of it.

| # | Bug | Where | When |
|---|---|---|---|
| 1 | Saving a teaching style, learner or plan can change text in its other fields | `quest` | Before step 10 |
| 2 | `qst rename` and `qst delete` crash on a file with a U+2028 line separator | `qst` | Step 18 |
| 3 | `qst delete` crashes when an alias comes before the removed guide in a flow list | `qst` | Step 18 |
| 4 | The format guide says that Quest Studio removes a manifest's comments | `qst` | With the next release of `quest` |

One related bug isn't listed, because its fix is already in progress: renaming a quiz or curriculum writes its own file again, which can change its text in the same way as bug 1.

## 1. Saving a teaching style, learner or plan can change text

**What happens:** the frontmatter is written again on every save. Folded text (`>` or `>-`) with a further-indented line gains a blank line, even in a field that nobody edited. There is no error. For example, after changing only `description`:

```yaml
# Before
background: >
  one
    two
  three

# After
background: >-
  one

    two
  three
```

This affects saves in the browser app and through MCP. Approving a plan, or renaming a guide that a plan lists, uses the same code. The body of the file isn't affected.

**Cause:** `setFields` in `packages/qst-core/notes/save.go` uses `studyfile.Encode`, and the YAML library (yaml.v3 3.0.1) writes such text wrongly. Nothing checks the result.

**Fix:** `fix(core): keep folded text when writing YAML`

- In `studyfile.Encode`, write folded text that has an indented line as literal text (`|`), which the library writes correctly. This covers every caller, including the full rewrites in `guiderefs` and `items.yaml`.
- In `setFields`, check that the fields that weren't edited still hold the same data. If they don't, return an error and save nothing.
- Start after the rename fix is committed, because both change `internal/studyfile`.

**Test:** save, approve and rename with the example above, and compare the data. The example must fail before the fix.

The first part was tried on a scratch copy. The example kept its text, and the engine's tests passed. Without it, writing all 200 quizzes in the 28 real graphs again changed the data in 4 of them. With it, none changed. The 9 curriculums and 20 `items.yaml` files were unchanged both times.

## 2. `qst rename` and `qst delete` crash on U+2028

**What happens:** both commands stop with a Go panic if a quiz or curriculum has this character above a name they have to change. Nothing has been written at that point, so the graph stays as it was.

**To reproduce:** put the character in a quiz's title, add a guide at the end of its `related_guides`, then rename or delete that guide.

**Cause:** the YAML library counts U+2028 as the end of a line, and `qst` doesn't. The line numbers no longer match in `replaceValues` in `internal/graph/study.go`, and in `removeFromBlockList` in `internal/graph/study_delete.go`.

**Fix:** none of its own. Step 18 replaces this code with the engine's, which writes the whole file again in this case. In step 18, add this layout to the tests of both commands.

## 3. `qst delete` crashes on an alias in a flow list

**What happens:** deleting `Old Name` stops with a Go panic for a quiz like this. Again, nothing has been written.

```yaml
id: q
title: &a Other
related_guides: [*a, Old Name]
items:
  - id: i
    guide_id: Other
    type: essay
    prompt: P
    tags: [[x]]
```

**Cause:** `flowEnd` in `internal/graph/study_delete.go` doesn't know where an alias ends. It reads on to a later bracket, so the end of the text to remove comes before its start.

**Fix:** none of its own, as for bug 2. In step 18, add this layout to the tests of `delete`.

## 4. The format guide is out of date

**What happens:** [the format guide](https://github.com/Carter907/qst/blob/main/docs/format.md#tours) says "Quest Studio removes comments whenever it saves a manifest." Since step 5, it keeps most of them.

**Fix:** `docs: update what Quest Studio does to comments`, in `qst`. Say that it changes only the fields whose value changed, and that comments inside a changed tour or source are lost. Publish it with the next release of `quest`, because the sentence is still true for the current one.

## To decide

**Should bugs 2 and 3 be fixed in `qst` before step 18?** This plan says no. They lose no data, no quiz or curriculum in the 28 real graphs has either layout, and the code is about to be replaced. If `qst` gets a release before step 18, a small fix that returns an error instead would be worth it.
