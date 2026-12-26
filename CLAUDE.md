# Quest: rules for Claude

Read `ATLAS.md` §5 (guardrails) and `CONTRIBUTING.md` before changing `packages/qst-core` or `packages/qst-ui`.

## qst-core and qst-ui

- **The `qst` CLI defines graph syntax and validation.** Match its behavior here. If the CLI looks wrong, raise it and fix it there first, then align `quest`.
- **Change the segment resolvers together.** `packages/qst-core/graph/segments.go` and `packages/qst-ui/src/stores/segments.ts` share `packages/qst-core/graph/testdata/segments.json`. Add a case there for every behavior change.
- **Keep segments as the author wrote them.** Resolve `## Heading` and `@id` to lines only for display and links. Never save resolved lines over the original.
- **Check both apps after a `qst-ui` change.** Studio and the web viewer each have their own `state.ts`, so a shared change often needs an edit in both.

## Working here

- **Commits:** use `git commit -s`, Conventional Commits and a concise subject, with no changelog body. Split by subsystem and leave out unrelated uncommitted edits, including those in files you also changed.
- **Frontend builds:** run Vite production builds one at a time. Each can use over 2 GB of memory.
