# Junie sessions

Junie is JetBrains' AI coding agent. These are the Junie runs that built and reviewed the opponent tendencies
view, and fixed a focus bug found while recording the demo. Each run has the exact prompt (`*.prompt.md`) and
Junie's own final report, unedited (`*.result.md`).

## How Junie was run

Junie CLI 26.12.2, non-interactive mode, in this repository, on Emil Huseynov's Windows machine and under his
JetBrains account (JetBrains AI Ultimate). The runs were started by Claude Code, Anthropic's AI coding agent,
acting as Emil's operator; Emil did not type these prompts. The operator wrote the prompts, then checked Junie's
changes, re-ran the tests and committed them. Command used for each run:

```
cat <prompt file> | junie --skip-update-check --share-anonymous-statistics=false \
  --output-format json --json-output-file <run>/output.json --log-prompt-usage
```

The review run added `--review`, which starts Junie's code review agent. Anonymous statistics were off for every
run.

## GRID data in these runs

Junie read the official hackathon GRID League of Legends data from its own local clone outside this repository,
as the data licence and its `AGENTS.md` require. Nothing from that clone, and no file generated from it, is
committed here: the reports below contain only counts of what was processed.

## Runs (24 December 2026, Baku time)

| # | What | Junie session | Time | Models | Cost (USD) |
|---|---|---|---|---|---|
| 01 | Build the tendencies view and the GRID importer | `session-261224-013453-13cw` | 01:34-02:08 | gpt-6.1-terra, gpt-6-luna | 1.02 |
| 02 | Code review of 01 (`--review`) | `session-261224-020921-187h` | 02:09-02:16 | gpt-6.1-terra, gpt-6-luna, gpt-5.4-nano | 0.38 |
| 03 | Fix the review findings and four found by the operator | `session-261224-021640-1xew` | 02:16-02:32 | gpt-6.1-terra, gpt-6-luna | 0.70 |
| 04 | Fix the page jumping to the top when editing below the fold | `session-261224-040805-1tpm` | 04:08-04:18 | gpt-6.1-terra, gpt-6-luna | 0.37 |

## What happened

1. **Build.** Junie wrote `scripts/grid-tendencies.ts`, which streams the zstd-compressed GRID feeds with Node's
   built-in decompressor (no new dependency) and writes only aggregates; `src/tendencies.ts`, a pure module that
   counts picks, bans and first-rotation bans per team and game number and compares games 1-2 with games 3-5 in
   Fearless series; the Tendencies panel; unit tests on hand-made fixtures and a browser test. The importer
   processed 44 teams, 728 series and 1,697 games.
2. **Review.** Junie's review agent returned "Needs changes". It reproduced its findings with throwaway tests on
   synthetic data, then deleted them:
   - P1: a normal build copied the local GRID aggregate into `dist/`, so publishing a build could redistribute
     licensed data.
   - P2: games with missing picks or bans counted as "not picked" or "not banned", which diluted the rates.
   - P2: a series with a missing game number could still be classified as Fearless.
   - P2: a game repeated in a feed snapshot was counted twice.
   - The loader checked the types of the aggregate file but not impossible counts.
3. **Fix.** The operator added four issues found by checking the panel with the real data: best-of-one series
   were counted as Fearless, coverage showed raw timestamps, the early-to-late list was not ordered by how much a
   pick changes, and the text used en dashes. Junie fixed all of them: the aggregate now goes to a git-ignored
   `.grid/` folder served only by the development server, production builds always show the labelled sample,
   pick and ban samples use only complete records, a duplicated game is skipped instead of counted twice, a
   series with a gap or duplicate is kept out of Fearless classification, only series with at least two complete
   games can count as Fearless, and the loader rejects impossible counts.

After run 03 the operator re-ran everything: 21 unit tests, 3 browser tests, the production build (no GRID file in
`dist/`) and the GRID import all pass. The operator made one change by hand: the desk browser test now serves the
sample in place of the local GRID file, so the committed screenshots in `e2e/shots/` never show GRID data.

4. **Focus fix.** While scripting the demo video the operator found a bug from version 1: every change re-rendered
   the desk and moved focus to the search box, so editing pool health or the series plan below the fold scrolled
   the page back to the top. Junie kept keyboard drafting (the search box still gets focus after a pick, skip or
   undo) but now focuses without scrolling and leaves other controls focused, and added four browser tests. Junie
   also rewrote the tendencies browser test that loads a valid aggregate and rejects a malformed one into a
   sample-only test, reading the prompt too literally; that test only ever served the hand-made sample, so the
   operator restored it.

After run 04: 21 unit tests, 7 browser tests and the production build pass.

Before the repository went public the operator made one more change by hand: the hand-made sample teams were
renamed from "Cloud9 Kia" and "Sample Rivals" to "Sample Blue" and "Sample Red", so made-up numbers never appear
under a real team's name, and the two browser tests and the screenshots were updated to match. With the local
GRID file, the development server still shows the real team names.

The first build from a clean checkout on GitHub Actions then failed: the Junie-written GRID tests and the Vite
plugin use Node's types, which the project never declared (on Emil's machine they were picked up from a
`node_modules` folder outside the repository). The operator added `@types/node` as a development dependency and
`node` to the TypeScript types; a clean clone outside that folder now builds and passes the unit tests.
