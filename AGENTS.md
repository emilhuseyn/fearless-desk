# AGENTS.md

Guidelines for coding agents (Junie, JetBrains Air agents, Claude Code) working on Fearless Desk.

## Project

A League of Legends draft desk for coaches preparing hard Fearless series. TypeScript, Vite, no UI framework.
Entry for Category 2 of the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026.

## Commands

- `npm install`
- `npm test` - Vitest unit tests (`tests/`)
- `npm run e2e` - Playwright browser test (`e2e/`)
- `npm run build` - type check and static build into `dist/`
- `npm run dev` - dev server on http://localhost:5173

All of `npm test`, `npm run e2e` and `npm run build` must pass before a change is done.

## Rules

- Draft rules live in `src/draft.ts` as pure functions with no DOM. Do not change the 20-step order or the
  Fearless locking rules without a test that shows why.
- New logic goes into its own pure module under `src/` with Vitest tests under `tests/`. `src/main.ts` only
  renders and wires events.
- Every number shown to a coach carries its sample size (for example "7/12 games").
- Keep the UI readable at 1366x768 and printable (see the print view).
- Plain English in the UI. No new runtime dependencies unless there is no small alternative.

## GRID data

The official hackathon data lives in a separate clone, never inside this repo:
`STL_DATA_DIR`, default `../stl-hackathon-2026-grid-starter`. Read its `AGENTS.md` and `LICENSE.md` first.
Never commit GRID files or anything that contains or lets someone rebuild them (`.zst`, `.jsonl`, CSV copies,
caches). Generated files go to git-ignored paths. Check `git diff --cached --name-only` before every commit.
