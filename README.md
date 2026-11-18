# Fearless Desk

A draft desk for League of Legends coaches, built for hard Fearless series. One screen for the pick/ban phase, a
ledger of every champion the series has already burned, and a planner that tells you, before game 1 starts,
where each comfort pick will be spent.

Entry for Category 2 (Macro Scouting & Draft Management) of the Cloud9 x JetBrains "Sky's The Limit" Hackathon 2026.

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
- Autosave in the browser, JSON export/import (share a prep file with the staff), and a print view.

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm test        # draft rules (Vitest)
npm run e2e     # browser test (Playwright): game 1 by keyboard, then the Fearless locks in game 2
npm run build   # static files in dist/
```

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

Opponent pick/ban tendencies by game number (the GRID data part of the category) plug into the same model: a
series is a list of games with choices per draft step, which is the shape GRID series data maps onto.

## JetBrains tools

To be filled in from the actual IDE sessions.

## Credits

League of Legends and champion names are trademarks of Riot Games. Champion names and classes come from Riot's
public Data Dragon (version 16.23.1). This tool is not endorsed by Riot Games or Cloud9. MIT licence.
