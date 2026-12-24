# Devpost submission draft: Fearless Desk

Working draft of the Devpost form for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026. Lines marked
**[PENDING]** wait for Emil: the public repo and switching the video to Public. Nothing here is submitted yet.

## Form fields

- **Project name:** Fearless Desk
- **Elevator pitch (max 200 characters):** A draft desk for LoL coaches in hard Fearless series: run the 20-step
  draft from the keyboard, see what each game burned, and plan which game pays for every comfort pick.
- **Category:** Category 2 (LoL): Macro Scouting & Draft Management System
- **Code repository:** https://github.com/emilhuseyn/fearless-desk (public, MIT licence) **[PENDING: made public]**
- **Working demo:** https://emilhuseyn.github.io/fearless-desk/ **[PENDING: GitHub Pages after the repo is public]**
- **Demo video (YouTube, public, under 3 minutes):** https://youtu.be/JZzVufmtYbM (2:06) **[PENDING: Unlisted now, switched to Public at "public et"]**
- **Bonus prize link (Best AI-Powered Workflow Story):** https://github.com/emilhuseyn/fearless-desk/blob/main/AI_SHOWCASE.md **[PENDING]**
- **Built with:** typescript, vite, vitest, playwright, junie, grid

## About the project

### The problem

Fearless Draft changes preparation more than it changes the draft. In a hard Fearless Bo5 every champion picked
in a game is gone for both teams for the rest of the series, so the pool shrinks by ten champions a game. The pick
that wins game 1 can be the pick you are missing in game 4. Coaches track this today in spreadsheets that do not
know the draft order, do not lock anything, and cannot say which later game pays for a pick made now.

### Who it is for

A League of Legends coaching staff preparing for and running a Fearless series: the head coach on the draft call,
and the analyst who prepares the pool plan before game 1.

### What it does

- **Tournament draft order**, all 20 steps: 3 bans each, picks B1 R1 R2 B2 B3 R3, 2 more bans each (red first),
  picks R4 B4 B5 R5. The current step is highlighted, and "No ban" skips a ban.
- **Hard Fearless locks**: every champion picked in an earlier game is locked for both teams. Locked champions stay
  in the grid, greyed, with the game and team that used them ("G1 C9"). Bans do not lock.
- **Keyboard drafting**: type part of a name and press Enter to lock in the first available match; Ctrl+Z undoes.
  A coach can run a live draft without the mouse.
- **Series flow**: Bo1, Bo3 or Bo5, score, winner per game, side choice for the next game, series end.
- **Fearless ledger**: what each team spent in each game.
- **Pool health**: per role, how many of our priority picks are still open going into the selected game, and which
  were lost.
- **Series plan**: put comfort picks on games (G1, G2, ...). The plan flags a champion planned twice, or planned
  after it was already played.
- **Opponent tendencies** (built by Junie): pick a team and see what it picks and bans, overall and by game
  number, which bans it spends in the first rotation, and which picks move between games 1-2 and games 3-5 of its
  Fearless series. Every line shows the count and the sample, for example "7/12 games". It reads the official
  GRID data from a local clone. The public demo shows a clearly labelled sample instead, because the data licence
  does not allow redistributing the data.
- Autosave in the browser, JSON export and import to share a prep file with the staff, and a print view.

### Methodology write-up

The desk is built around three questions a coach asks before and during a Fearless series:

1. What can we still play right now? (the grid and the ledger)
2. What have we already lost from our pool, per role? (pool health)
3. If we spend this champion now, which later game pays for it? (the series plan and its conflict checks)

A fourth question comes from the category brief: what does this opponent repeat, and how does its draft shift
in games 3 to 5 of a Fearless series? The tendencies view answers it from the official GRID League of Legends data
for this hackathon (LCK, LEC, LTA North/South and LCS, 2025-2026): 44 teams, 728 series and 1,697 games.

- Picks and bans are counted per team and per game number, and each line uses only games whose record of that
  action is complete, so a missing pick is never counted as "not picked".
- The first ban rotation is the first six ban steps.
- A series counts as Fearless only if it has at least two complete consecutive games and no champion is picked
  twice by either team across them. Series with a missing or repeated game are left out.
- The early-to-late list compares pick rates in games 1-2 with games 3-5 and is ordered by the size of the change.
- It reports samples, not predictions or win rates. The data stays in its own local clone and is never committed,
  as its licence requires; the importer writes only aggregates to a git-ignored folder that only the development
  server reads.

The draft rules live in `src/draft.ts` as pure functions with no UI. `tests/draft.test.ts` checks the 20-step
order, locking across a full Bo5 (40 champions gone before game 5), that bans never lock, Fearless off, undo,
skip, series end and plan conflicts. A Playwright test drafts game 1 from the keyboard and checks the Fearless
locks in game 2 in a real browser.

### JetBrains tools: what each one did

- **Junie (JetBrains' AI coding agent), through Junie CLI:** built the whole opponent tendencies view from the
  prompt in `docs/junie/`: the GRID importer (streams the zstd feeds with Node's built-in decompressor, no new
  dependency), the pure aggregation module, the panel, unit tests on hand-made fixtures and a browser test.
- **Junie code review (`junie --review`):** reviewed that change and returned "Needs changes". Its most important
  finding (P1) was that a normal build copied the local GRID aggregate into `dist/`, so publishing a build could
  have redistributed licensed data. It also found that missing picks or bans diluted the rates, that a series
  with a missing game could be classified as Fearless, and that a repeated game was counted twice (P2).
- **Junie fix run:** fixed every review finding plus four issues the operator found by checking the panel with
  the real data (best-of-one series counted as Fearless, raw timestamps, an unordered early-to-late list, en
  dashes in the text).
- **Junie focus fix:** while scripting the demo video, the operator found that every change moved focus to the
  search box and scrolled the page back to the top, so editing pool health or the series plan was awkward. Junie
  kept keyboard drafting, stopped the scroll jump and added four browser tests for it.
- Four Junie runs, about 67 minutes of agent time and USD 2.48 of JetBrains AI credit. Afterwards 21 unit tests,
  7 browser tests, the production build and the GRID import pass. Prompts, Junie's own reports and session IDs
  are in `docs/junie/`.

### How it was built, and by whom (AI disclosure)

Nearly all of the code in this repository was written by AI coding agents, not typed by hand.

- **Version 1** (draft rules, UI, tests, 18-19 November 2026) was written by Claude Code, Anthropic's AI coding
  agent, from a brief written for this category.
- **The opponent tendencies view** (24 December 2026) was written by Junie, JetBrains' AI coding agent, then
  reviewed by Junie's code review agent and fixed by Junie. The four Junie CLI runs were started by Claude Code,
  acting as Emil's operator, on Emil's machine under his JetBrains account; Emil did not type the Junie prompts.
  Claude Code wrote the prompts, checked Junie's changes against the real data, re-ran the tests and committed
  them. It changed one line by hand: the desk browser test serves the sample so screenshots never show GRID data.
- **Emil Huseynov** chose to enter and decided who runs Junie and which data to use. On his instruction the
  operator set up his JetBrains account, licences and Junie login. On 24 December 2026 he reviewed the
  tendencies view running in the browser and approved it. He watched the demo video and
  approved it the same day.
- The demo video is a scripted screen recording of the running app (Playwright) with on-screen captions written
  by Claude Code. No AI-generated voice. [PENDING: Emil may add his own voice.]

### Challenges

- Getting the Fearless lock right without hiding information: a locked champion stays visible with where it went,
  because "who took it and when" is part of the read.
- Keeping the draft rules free of UI code so they can be tested over a full Bo5 instead of clicked through by hand.

### What's next

- Live win-probability impact of the next pick, from historical drafts.
- A shared desk for the whole staff (one drafts, others annotate).

### Credits and notices

Fearless Desk isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are
trademarks or registered trademarks of Riot Games, Inc. Champion names and classes come from Riot's public Data
Dragon (version 16.23.1). Not affiliated with or endorsed by Cloud9. MIT licence.
