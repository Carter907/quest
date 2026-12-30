# Building a graph

A graph is a folder of Markdown files. Each file is a **guide** that teaches one concept, and links join the guides into a map with no cycles.

These are the rules for every graph. A graph's own style guide decides how that graph teaches, and wins over a shared teaching style.

## The model

**Scopes** are layers, listed from smallest to largest in `manifest.yaml`. The defaults are:

| Scope | Contains | Example |
|---|---|---|
| `definition` | One term | Exponent |
| `description` | A few terms, with examples and comparisons | Graphs of Exponential Functions |
| `explanation` | A mechanism built from descriptions | Real-Valued Functions |
| `lesson` | A teaching unit built from explanations | Understanding Graphing in Algebra |

Rename them if the subject has better words.

**Links** come in two kinds:

- **`prerequisites`:** "read that first". Both guides must have the same scope.
- **`sub_guides`:** "this guide is built from that one". The child must be exactly one scope lower, or any lower scope if the manifest has `relaxed_subguides: true`.

Each sub-guide link has a `segment`: the part of the **parent's** text that covers the child. It's a claim about the writing, so that part must really cover the child.

## Plan first

Settle the subject, audience, sources and rough size. Ask only about what you can't work out. Then draft a table of guides with their scope, prerequisites and sub-guides.

New guides need the user's approval:

1. Save the plan. A new graph has to be created first, because its plan is kept in it. The plan holds the goal, decisions, table of guides and progress, and lists every new guide by its exact name.
2. Show the user the plan in chat, with the list of sources you propose for the manifest, and ask if they approve both.
3. Record the approval, and save the sources with `update_graph`, only after they clearly say yes. If they ask for changes, save those and ask again.

Approval covers the guides the plan lists. Ticking off progress or rewording the plan keeps it, but a guide added later needs a new yes. Editing guides that already exist doesn't need a plan.

If the graph already has a plan, extend it instead of starting another. A plan is part of the graph, so keep learner details out of it.

Check the plan:

- Each guide covers one concept. If a title needs "and", consider splitting it.
- Work down from the lessons to find the pieces, and up from the terms to find gaps.
- Add a prerequisite only if the reader would be lost without it. "Related" isn't enough.
- A dependency between scopes isn't a prerequisite. Use a sub-guide, or link the two guides of the same scope that contain the concepts.
- If several guides share a set of sub-guides, move that set into a new guide of their scope and make it their prerequisite. Otherwise each one repeats the same summaries.
- There are no cycles, counting both kinds of link together.
- The largest scope is small and clearly named, because a graph of more than 24 guides opens on the map with everything else folded away.

Work from the user's sources where there are any, and explain ideas in new words with new examples. Never invent facts, citations or URLs.

## Saving your work

The save tools write the files described in these topics, so pass them the same fields. They refuse content with mistakes and say what is wrong.

- To create something, leave out `revision`. To edit it, read it first and pass the `revision` you got.
- In `save_guide`, pass the frontmatter fields on their own, and only the text as `body`.
- Save guides from the lowest scope up, a few questions at a time, and tours last.

## The manifest

```yaml
format: 1
title: Calculus Foundations
description: Limits and derivatives for first-year students.
scopes: [definition, description, explanation, lesson]   # smallest to largest
relaxed_subguides: false   # true lets a sub-guide skip scopes
require_subguides: true    # every guide above the lowest scope needs a sub-guide
strict_coverage: false     # true needs every line of a guide to be in a segment
tours: []
```

- Name a new graph's file `manifest.yaml`.
- Leave `strict_coverage` off unless the user wants it, because it counts headings and blank lines too.
- `authors` (a list) and `license` are optional and need `format: 2`. Add them only when the user asks, because anyone who gets the graph can see them.
- `sources` is optional and needs `format: 3`. It lists the works the graph is based on, and is covered below.
- `subjects` is optional and needs `format: 4`. It names the broad fields the graph belongs to, and is covered below.
- Raise `format` only for these fields, and never lower it. Older tools can't open a newer format.
- Don't loosen these settings to make a check pass. A failure usually points to a real gap in the design.

### Sources

`sources` tells readers what the graph is based on, and tells you what to work from:

```yaml
sources:
  - title: A First Course in Limits, 2nd edition
    by: Ada Park and Ben Ruiz
    note: Sets the topics and their order.
  - title: Open Calculus Notes
    url: https://example.com/calculus
```

- List only works used to choose the topics, set their order or check facts. Further reading belongs in guides and curriculums.
- Only `title` is required. A `url` must start with `http://` or `https://`.
- Anyone who gets the graph can see the list, so save only entries the user has approved.
- For a private file, name the work and leave out its file name and location. The style guide can say that it's in `.materials/`, but shouldn't name the file either.

### Subjects

`subjects` helps readers find the graph among others:

```yaml
subjects: [Mathematics, Engineering]
```

- List up to three broad fields, main one first. One is often enough.
- Use names that other graphs share. Look at the ones in `list_graphs` first, then at these: Arts, Business, Computer Science, Data and AI, Education, Engineering, Health, History, Languages, Law, Mathematics, Philosophy, Programming, Science, Social Science. Any other name works if none of them fits.
- Leave out narrower topics. The title says what the graph is about, and tags say what each guide is about.
- Add them only when the user asks or agrees, because anyone who gets the graph can see them.

## Guides

```markdown
---
scope: description
prerequisites: [Slope]
sub_guides:
  - guide: Limit
    segment: "## Limits"
tags: [rates-of-change]
---

# Derivative
```

Write from the lowest scope up, so that each parent can be written around finished children.

**Names.** The file name without `.md` is the guide's ID, and every link uses it.

- IDs are unique in the whole graph, ignoring case and folders.
- Use title-case noun phrases of about 40 characters or less, because the map cuts off longer ones.
- Don't use commas or any of `: ? * < > | / \ "`, and don't start or end with a period.

**Text.**

- Give each sub-guide its own `##` section, so that its segment can be the heading.
- GitHub-flavored Markdown, `$inline$` and `$$display$$` math, fenced code with a language, and `mermaid` diagrams all work.
- Don't hard-wrap paragraphs, because a single line break shows as one. Put a blank line between blocks.
- Connect guides with graph links, not `[text](Other.md)`, which breaks in the web viewer.
- Use relative paths for images, in a folder such as `images/`.

**Tags.** They name the topics a guide is about, so that readers can find others on the same topic. Write them in lowercase with hyphens, and reuse the graph's existing tags where they fit. Leave out:

- The subject of the whole graph, such as `calculus` in a calculus graph, because every guide would have it.
- Chapters and parts, such as `chapter-1`. Use tours or curriculums.
- The kind of guide, such as `definition` or `overview`. Use `scope` or the title.

**Folders.** Group guides by topic. Every visible `.md` file counts as a guide, so keep notes in a hidden folder. Files in `public/`, `node_modules/`, `assets/` and `vendor/`, and in the top-level `quizzes/` and `curriculums/`, are never read as guides.

## Segments

Join forms with commas, such as `"4-8, ## Limits, @tip"`.

| Form | Covers |
|---|---|
| `"## Limits"` | That heading, up to the next heading of the same or a higher level. The number of `#` must match, but case doesn't matter. |
| `"@tip"` | The lines between `<!-- @tip -->` and `<!-- /@tip -->`, each on its own line |
| `6-9` or `6` | Lines, where line 1 is the first after the closing `---` |

- Prefer headings, then markers for part of a section. Line numbers go wrong when the text changes.
- A heading can't be used if another heading of that level has the same title, or if its title has a comma.
- Every marker must be used by a sub-guide of the same guide.
- Segments in one guide can't overlap. `# Title` usually covers the whole guide, so it overlaps everything.

## Tours

A tour is an ordered reading list, saved in the manifest:

```yaml
tours:
  - name: Derivatives Track
    guides: [Limit, Slope, Derivative]
```

Put prerequisites and sub-guides before the guides that need them. Include one tour that suits a newcomer.

## Changing an existing graph

- Read the graph first, and keep its scopes, names and folders.
- Don't rename or delete anything by editing files, because questions, quizzes, curriculums and saved progress name each other. Use `preview_change`, which lists every effect, then `confirm_change` once the user agrees.
- A rename leaves text alone, so correct the guide's title and any plan that `preview_change` points out.
- Deleting a guide deletes its questions and the progress on them. If the user wants to keep the questions, save them under another guide first.
- Keep question, unit and criterion IDs as they are, because progress is saved under them.
- After changing a parent's text, check that its segments still cover the right parts.

## Done when

- `check_graph` finds no problems, and every guide is linked or in a tour.
- No placeholder text is left.
- You have reread each parent beside its children, and checked that each prerequisite is really needed. No tool can check this.

Report the number of guides in each scope, the tours, and anything you couldn't confirm.
