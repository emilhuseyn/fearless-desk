# Fearless Desk

A draft desk for League of Legends coaches, built for hard Fearless series. One screen for the pick/ban phase, a
ledger of every champion the series has already burned, and a planner that tells you, before game 1 starts,
where each comfort pick will be spent.

Entry for Category 2 (Macro Scouting & Draft Management) of the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026.

- **Live demo:** https://emilhuseyn.github.io/fearless-desk/ (the tendencies panel shows labelled sample data there,
  not GRID data)
- **Demo video (2:06):** https://youtu.be/JZzVufmtYbM

![Game 2 with Fearless locks](e2e/shots/game2-fearless.png)

## What it does

- **Tournament draft order**, all 20 steps: 3 bans each, picks B1 R1 R2 B2 B3 R3, 2 more bans each (red first),
  picks R4 B4 B5 R5. The current step is highlighted; "No ban" skips a ban.
- **Hard Fearless**: every champion picked in an earlier game is locked for both teams for the rest of the series.
  Locked champions stay in the grid, greyed, with the game and team that used them ("G1 C9"). Bans do not lock.
- **Fast input**: type part of a name and press Enter to lock in the first available match; Ctrl+Z undoes. A coach
  can run a live draft from the keyboard.
- **Series flow**: Bo1/Bo3/Bo5, score, winner per game, side choice for the next game, series end.
- **Fearless ledger**: what each team spent in each game.
- **Pool health**: per role, how many of our priority picks are still open going into the selected game, and which
  were lost. Priorities are typed per role, best first.
- **Series plan**: put comfort picks on games (G1, G2, ...). The plan flags a champion planned twice, or planned
  after it was already played.
- **Opponent tendencies**: inspect a team's picks, bans, first-rotation bans and early-to-late Fearless picks,
  with game counts alongside each insight. Cloud9 Kia is available for self-scouting.
- Autosave in the browser, JSON export/import (share a prep file with the staff), and a print view.

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm run grid    # optional: build local GRID tendencies from the data clone
npm test        # draft rules (Vitest)
npm run e2e     # browser test (Playwright): game 1 by keyboard, then the Fearless locks in game 2
npm run build   # static files in dist/
```

For real tendencies, use Node 22.20 or newer and keep the official GRID data clone at
`../stl-hackathon-2026-grid-starter`, or set `STL_DATA_DIR` to its location. Read the data clone's `AGENTS.md`,
`README.md` and `LICENSE.md` before using it, and use the data only during the authorized hackathon period.
`npm run grid` streams the feeds and writes only aggregates to the git-ignored `.grid/tendencies.json`;
keep the clone and the generated file local. The Vite development server serves that file locally; without it the
panel uses clearly labelled hand-made sample data. Production builds always use the sample and do not copy the
public directory, including any aggregate left in `public/grid/` by an older version.

## Methodology

Fearless Draft changes preparation more than it changes the draft itself: in a Bo5 the pool shrinks by ten
champions a game, and a pick that wins game 1 can cost game 4. So the desk is built around three questions a coach
asks before and during a series:

1. What can we still play right now? (the grid and the ledger)
2. What have we already lost from our pool, per role? (pool health)
3. If we spend this champion now, which later game pays for it? (the plan and its conflict checks)

The rules live in `src/draft.ts` as pure functions with no UI, and `tests/draft.test.ts` checks the order of the
20 steps, locking across a full Bo5 (40 champions gone before game 5), that bans never lock, Fearless off, undo,
skip, series end and plan conflicts.

Tendencies count observed picks and bans separately by team and game number, using complete records for each sample.
A series with at least two complete consecutive games is classified as Fearless when its recorded picks have no
champion repeated across either team's games. The shift compares team picks in games 1-2 and 3-5, and the first ban
rotation is the first six ban steps across both teams. The view reports game samples, not win rates or predictions.

## JetBrains tools

- **Junie (JetBrains' AI coding agent), through Junie CLI:** built the opponent tendencies view: the GRID importer
  (`scripts/grid-tendencies.ts`, Node's built-in zstd, no new dependency), the pure aggregation in
  `src/tendencies.ts`, the panel, unit tests on hand-made fixtures and a browser test.
- **Junie code review (`junie --review`):** reviewed that change and returned "Needs changes": a normal build
  copied the local GRID aggregate into `dist/` (P1), missing picks or bans diluted the rates, a series with a
  missing game could be classified as Fearless, and a repeated game was counted twice (P2). Junie then fixed all
  of them, together with four issues the operator found by checking the panel with the real data.
- **Junie focus fix:** a bug from version 1 scrolled the page back to the top after every change below the fold.
  Junie fixed it while keeping keyboard drafting, and added browser tests.

Each run's prompt and Junie's own unedited report are in [`docs/junie/`](docs/junie/). The Junie runs were
started by an AI agent (Claude Code) on Emil's machine under his JetBrains account, as described there.

## How it was built (AI disclosure)

Nearly all of the code here was written by AI coding agents. Version 1 (draft rules, UI, tests, 18-19 November
2026) was written by Claude Code, Anthropic's coding agent. The opponent tendencies view was added on 24 December
2026 by Junie, JetBrains' coding agent, in Junie CLI runs that Claude Code started; see `docs/junie/`.
`AGENTS.md` holds the guidelines both agents follow.

## GRID data

The tendencies view uses the official GRID League of Legends data provided for this hackathon (LCK, LEC, LTA
North/South and LCS, 2025-2026), under its hackathon licence. The data stays in its own local clone; neither the
data nor the aggregates generated from it are in this repository or in its builds. The public demo and the
screenshots in `e2e/shots/` show the labelled sample instead.

## Credits

Fearless Desk isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are
trademarks or registered trademarks of Riot Games, Inc. Champion names and classes come from Riot's public Data
Dragon (version 16.23.1). Not affiliated with or endorsed by Cloud9. MIT licence.
