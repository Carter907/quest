# Quest Studio Frontend

React 19 + TypeScript + MobX + Tailwind CSS v4 frontend for `apps/studio` (built with Vite, powered by `@qst/ui`, and embedded by Wails).

## Scripts

Run from this directory or with `pnpm --filter @qst/studio-frontend`:

- `pnpm run dev` — Start the Vite dev server (normally launched automatically by `make studio-dev`)
- `pnpm run check` — Run TypeScript type checking (`tsc --noEmit`)
- `pnpm test` — Run Vitest unit tests
- `pnpm run build` — Build the production bundle into `dist/` (including offline MathLive fonts in `dist/mathlive/fonts`)
