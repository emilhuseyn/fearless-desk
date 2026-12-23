# Devpost submission draft: Fearless Desk

Working draft of the Devpost form for the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026. Lines marked
**[PENDING]** are filled in after the Junie feature work and the video. Nothing here is submitted yet.

## Form fields

- **Project name:** Fearless Desk
- **Elevator pitch (max 200 characters):** A draft desk for LoL coaches in hard Fearless series: run the 20-step
  draft from the keyboard, see what each game burned, and plan which game pays for every comfort pick.
- **Category:** Category 2 (LoL): Macro Scouting & Draft Management System
- **Code repository:** https://github.com/emilhuseyn/fearless-desk (public, MIT licence) **[PENDING: made public]**
- **Working demo:** https://emilhuseyn.github.io/fearless-desk/ **[PENDING: GitHub Pages after the repo is public]**
- **Demo video (YouTube, public, under 3 minutes):** **[PENDING]**
- **Bonus prize link (Best AI-Powered Workflow Story):** https://github.com/emilhuseyn/fearless-desk/blob/main/AI_SHOWCASE.md **[PENDING]**
- **Built with:** typescript, vite, vitest, playwright, junie, jetbrains-air, webstorm **[keep only the JetBrains tools actually used]**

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
- **[PENDING: Opponent tendencies]**: the feature added with Junie (see below). One short paragraph once it works.
- Autosave in the browser, JSON export and import to share a prep file with the staff, and a print view.

### Methodology write-up

The desk is built around three questions a coach asks before and during a Fearless series:

1. What can we still play right now? (the grid and the ledger)
2. What have we already lost from our pool, per role? (pool health)
3. If we spend this champion now, which later game pays for it? (the series plan and its conflict checks)

**[PENDING, if the GRID feature is built:]** A fourth question comes from the category brief: what does this
opponent repeat, and how does its draft shift in games 3 to 5 of a Fearless series? The tendencies view answers it
from the official GRID League of Legends data for this hackathon (LCK, LEC, LTA and LCS, 2025-2026), with the
sample size next to every number. The data stays in its own local clone and is never committed, as its licence
requires.

The draft rules live in `src/draft.ts` as pure functions with no UI. `tests/draft.test.ts` checks the 20-step
order, locking across a full Bo5 (40 champions gone before game 5), that bans never lock, Fearless off, undo,
skip, series end and plan conflicts. A Playwright test drafts game 1 from the keyboard and checks the Fearless
locks in game 2 in a real browser.

### JetBrains tools: what each one did

**[PENDING: write only what actually happened.]** Template:

- **Junie (JetBrains' AI coding agent), [Junie CLI / in JetBrains Air in WebStorm]:** implemented the
  [Opponent tendencies] feature from the prompt in `docs/junie/`: [what it built, which tests it added]. Its plan
  and session log are in `docs/junie/`.
- **Junie code review (`junie --review`):** reviewed the feature diff; [what it found, what was changed].
- **WebStorm:** [only if used: for example, running the Vitest and Playwright configurations and reviewing
  Junie's diff].
- The `.junie/` and `.idea/` folders are committed as evidence, as the rules suggest.

### How it was built, and by whom (AI disclosure)

Nearly all of the code in this repository was written by AI coding agents, not typed by hand.

- **Version 1** (draft rules, UI, tests, 18-19 November 2026) was written by Claude Code, Anthropic's AI coding
  agent, from a brief written for this category.
- **[PENDING] The [Opponent tendencies] feature** was implemented by Junie, JetBrains' AI coding agent, on
  [date]. [State who started each Junie run: Emil in the IDE, or an AI agent running Junie CLI on Emil's
  machine under his JetBrains account.]
- **Emil Huseynov** [PENDING: list only what he did, for example: chose to enter, set the scope, reviewed and
  tested the feature, recorded the demo video].
- The demo video uses [Emil's own voice / on-screen captions], no AI-generated voice.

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
