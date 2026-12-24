# AI-powered workflow story: Fearless Desk

> This write-up was drafted by Claude Code (Anthropic's AI coding agent) from the real session logs in
> `docs/junie/`. Emil Huseynov read it and approved it on 24 December 2026, without edits of his own.

## The short version

Two AI coding agents built this draft desk. The most valuable moment was when one of them stopped a licence
problem before anything was published.

- **Claude Code** (Anthropic) wrote version 1 in November 2026: the 20-step draft, hard Fearless locks, pool
  health, the series plan, unit tests and a browser test.
- **Junie** (JetBrains) added the opponent tendencies view on 24 December 2026, reading the official GRID
  League of Legends data for this hackathon. Then **Junie's code review agent** found that a normal build would
  have shipped the licensed GRID aggregate inside `dist/`, plus four counting bugs, and Junie fixed them.
- A single file, `AGENTS.md`, gave both agents the same commands, the same rules and the same GRID data rules.

## Why the workflow looks like this

The GRID data comes with a strict licence: it may be used for the hackathon but never committed or
redistributed, and nothing may be committed from which it could be rebuilt. An agent that "just builds the
feature" can break that without noticing, because a generated file in the wrong folder is invisible in a diff.
So the rule was written once in `AGENTS.md`, the data lives in its own clone outside the repo, and every change
had to pass `npm test`, `npm run e2e` and `npm run build` before it counted as done.

## The Junie runs

All four runs used Junie CLI 26.12.2 in non-interactive mode, under Emil's JetBrains account (JetBrains AI
Ultimate), with anonymous statistics off. Claude Code started them, acting as Emil's operator; Emil did not type
the prompts.

| Run | What Junie did | Time | Cost |
|---|---|---|---|
| 01 Build | Wrote the GRID importer (Node's built-in zstd, no new dependency), a pure aggregation module, the Tendencies panel, unit tests on hand-made fixtures and a browser test. Processed 44 teams, 728 series and 1,697 games | 34 min | USD 1.02 |
| 02 Review (`junie --review`) | Returned "Needs changes" with one P1 and several P2 findings, each reproduced with throwaway tests on synthetic data that it then deleted | 7 min | USD 0.38 |
| 03 Fix | Fixed every finding, plus four issues the operator found in the panel, and added tests | 16 min | USD 0.70 |
| 04 Focus fix | Fixed a version 1 bug found while scripting the demo video: every change scrolled the page back to the top. Added four browser tests | 10 min | USD 0.37 |

## What the review caught

1. **The licensed data would have shipped (P1).** The importer wrote its aggregate under `public/`, and Vite
   copies `public/` into every build. Anyone deploying a normal build, for example to GitHub Pages, would have
   published GRID-derived data. The tests passed and the README even warned about it, but the warning was the
   only safeguard. The fix moved the file to a git-ignored `.grid/` folder that only the development server
   reads. Production builds now always show the labelled sample, and a test checks the endpoint.
2. **Missing data counted as a "no" (P2).** A game with a missing pick or ban record counted as "not picked" or
   "not banned", which quietly lowered every rate. Each line now uses only games whose record of that action is
   complete.
3. **Gaps made fake Fearless series (P2).** A series with game 2 missing from the feed could still be
   classified as Fearless, although game 2 might have repeated a champion. Series with gaps are now excluded.
4. **Repeated games counted twice (P2).** A game listed twice in a feed snapshot doubled its counts. It is now
   skipped and its series is marked incomplete.

## What the operator caught

Looking at the panel with the real data for Cloud9 Kia showed four more problems that no test covered: every
best-of-one counted as a Fearless series (one game cannot repeat a champion), coverage dates showed raw
timestamps, the early-to-late list was not ordered by how much a pick changes, and the text used en dashes. They
went into the same Junie fix run.

## What did not go perfectly

- Junie's first build passed all its own tests and still had the P1 leak. Green tests were not enough; a second
  agent reading the change with the licence in mind was.
- After the fix, the desk browser test still took full-page screenshots in development, where the real GRID file
  is served. The operator changed that one test by hand so committed screenshots show only the sample.
- The GRID import takes about 4 minutes, because it streams every event in every feed.
- In run 04 Junie read "every browser test must serve the sample" too literally and turned the test that loads a
  valid aggregate and rejects a malformed one into a sample-only test. That test never used GRID data, so the
  operator restored it.

## Numbers

- 4 Junie runs, about 67 minutes of agent time, about USD 2.48 of JetBrains AI credit.
- 21 unit tests and 7 browser tests pass after the changes; the production build contains no GRID file.
- Prompts, Junie's own unedited reports, session IDs and models: [`docs/junie/`](docs/junie/).
