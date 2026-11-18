// Draft rules for a League of Legends series with Fearless Draft. Pure functions, no DOM.

export type Side = "blue" | "red";
export type Action = "ban" | "pick";

export interface Step {
  side: Side;
  action: Action;
  phase: 1 | 2;
  slot: number; // 1-5 within that side's bans or picks
}

const S = (side: Side, action: Action, phase: 1 | 2, slot: number): Step => ({ side, action, phase, slot });

// Tournament draft: ban phase 1 (3 each), pick phase 1 (B1 R1 R2 B2 B3 R3),
// ban phase 2 (2 each, red first), pick phase 2 (R4 B4 B5 R5).
export const DRAFT_ORDER: readonly Step[] = [
  S("blue", "ban", 1, 1), S("red", "ban", 1, 1), S("blue", "ban", 1, 2), S("red", "ban", 1, 2), S("blue", "ban", 1, 3), S("red", "ban", 1, 3),
  S("blue", "pick", 1, 1), S("red", "pick", 1, 1), S("red", "pick", 1, 2), S("blue", "pick", 1, 2), S("blue", "pick", 1, 3), S("red", "pick", 1, 3),
  S("red", "ban", 2, 4), S("blue", "ban", 2, 4), S("red", "ban", 2, 5), S("blue", "ban", 2, 5),
  S("red", "pick", 2, 4), S("blue", "pick", 2, 4), S("blue", "pick", 2, 5), S("red", "pick", 2, 5),
];

export type FearlessMode = "hard" | "off";

export interface Game {
  blue: string; // team name on blue side
  red: string;
  choices: (string | null)[]; // champion id per DRAFT_ORDER step, null = not yet / skipped ban
  winner: string | null;
}

export interface Series {
  teams: [string, string];
  bestOf: 1 | 3 | 5;
  fearless: FearlessMode;
  games: Game[];
}

export function newSeries(teams: [string, string], bestOf: 1 | 3 | 5 = 5, fearless: FearlessMode = "hard"): Series {
  return { teams, bestOf, fearless, games: [newGame(teams[0], teams[1])] };
}

export function newGame(blue: string, red: string): Game {
  return { blue, red, choices: DRAFT_ORDER.map(() => null), winner: null };
}

export function teamOf(game: Game, side: Side): string {
  return side === "blue" ? game.blue : game.red;
}

export function nextStepIndex(game: Game): number {
  const i = game.choices.findIndex((c, k) => c === null && !skipped(game, k));
  return i;
}

// A ban can be skipped ("no ban"); we store that as the empty string so it is distinct from "not done".
export function skipped(game: Game, k: number): boolean {
  return game.choices[k] === "";
}

export interface Lock {
  champion: string;
  game: number; // 1-based
  team: string;
}

// Champions picked in earlier games. In hard Fearless they are unavailable to both teams for the rest of the series.
export function fearlessLocks(series: Series, gameIndex: number): Lock[] {
  if (series.fearless === "off") return [];
  const out: Lock[] = [];
  series.games.slice(0, gameIndex).forEach((g, gi) => {
    g.choices.forEach((c, k) => {
      if (c && DRAFT_ORDER[k].action === "pick") out.push({ champion: c, game: gi + 1, team: teamOf(g, DRAFT_ORDER[k].side) });
    });
  });
  return out;
}

export type Unavailable = { reason: "fearless"; lock: Lock } | { reason: "used"; step: number };

export function unavailable(series: Series, gameIndex: number): Map<string, Unavailable> {
  const m = new Map<string, Unavailable>();
  for (const lock of fearlessLocks(series, gameIndex)) m.set(lock.champion, { reason: "fearless", lock });
  series.games[gameIndex].choices.forEach((c, k) => {
    if (c) m.set(c, { reason: "used", step: k });
  });
  return m;
}

export function canChoose(series: Series, gameIndex: number, champion: string): { ok: true } | { ok: false; why: string } {
  const game = series.games[gameIndex];
  if (!game) return { ok: false, why: "no such game" };
  if (seriesWinner(series) && gameIndex >= series.games.length - 1 && game.choices.every((c) => c === null)) return { ok: false, why: "series is over" };
  const k = nextStepIndex(game);
  if (k < 0) return { ok: false, why: "draft complete" };
  const u = unavailable(series, gameIndex).get(champion);
  if (u?.reason === "used") return { ok: false, why: "already picked or banned in this game" };
  // Fearless restricts picks; banning a locked champion is pointless but allowed by the client, so we refuse it to save a ban.
  if (u?.reason === "fearless") return { ok: false, why: `locked by Fearless (picked by ${u.lock.team} in game ${u.lock.game})` };
  return { ok: true };
}

export function choose(series: Series, gameIndex: number, champion: string): Series {
  const check = canChoose(series, gameIndex, champion);
  if (!check.ok) throw new Error(check.why);
  const k = nextStepIndex(series.games[gameIndex]);
  return updateGame(series, gameIndex, (g) => ({ ...g, choices: g.choices.map((c, i) => (i === k ? champion : c)) }));
}

export function skipBan(series: Series, gameIndex: number): Series {
  const g = series.games[gameIndex];
  const k = nextStepIndex(g);
  if (k < 0 || DRAFT_ORDER[k].action !== "ban") throw new Error("only a ban can be skipped");
  return updateGame(series, gameIndex, (x) => ({ ...x, choices: x.choices.map((c, i) => (i === k ? "" : c)) }));
}

export function undo(series: Series, gameIndex: number): Series {
  const g = series.games[gameIndex];
  let last = -1;
  g.choices.forEach((c, i) => {
    if (c !== null) last = i;
  });
  if (last < 0) return series;
  return updateGame(series, gameIndex, (x) => ({ ...x, choices: x.choices.map((c, i) => (i === last ? null : c)) }));
}

export function setWinner(series: Series, gameIndex: number, team: string | null): Series {
  const s = updateGame(series, gameIndex, (g) => ({ ...g, winner: team }));
  return s;
}

export function wins(series: Series): Record<string, number> {
  const w: Record<string, number> = { [series.teams[0]]: 0, [series.teams[1]]: 0 };
  for (const g of series.games) if (g.winner) w[g.winner] = (w[g.winner] ?? 0) + 1;
  return w;
}

export function seriesWinner(series: Series): string | null {
  const need = Math.floor(series.bestOf / 2) + 1;
  const w = wins(series);
  return series.teams.find((t) => w[t] >= need) ?? null;
}

// Next game: the loser of the previous game picks the side (common rule); default here keeps sides and swaps when asked.
export function addGame(series: Series, blue: string): Series {
  if (seriesWinner(series)) throw new Error("series is over");
  if (series.games.length >= series.bestOf) throw new Error("no games left");
  const red = series.teams.find((t) => t !== blue) as string;
  return { ...series, games: [...series.games, newGame(blue, red)] };
}

function updateGame(series: Series, gameIndex: number, f: (g: Game) => Game): Series {
  return { ...series, games: series.games.map((g, i) => (i === gameIndex ? f(g) : g)) };
}

// ---- Fearless planning: where does each comfort pick get spent? ----

export interface PlanEntry {
  team: string;
  champion: string;
  game: number; // 1-based
}

export interface PlanConflict {
  champion: string;
  entries: PlanEntry[];
  why: string;
}

// In hard Fearless a champion can be played once per series, by one team. A plan that uses it twice cannot happen.
export function planConflicts(plan: PlanEntry[], series: Series): PlanConflict[] {
  const out: PlanConflict[] = [];
  const by = new Map<string, PlanEntry[]>();
  for (const e of plan) by.set(e.champion, [...(by.get(e.champion) ?? []), e]);
  for (const [champion, entries] of by) {
    if (series.fearless === "hard" && entries.length > 1) out.push({ champion, entries, why: "planned more than once in a Fearless series" });
  }
  const played = fearlessLocks(series, series.games.length);
  for (const e of plan) {
    const lock = played.find((l) => l.champion === e.champion);
    if (lock && e.game > lock.game) out.push({ champion: e.champion, entries: [e], why: `already played by ${lock.team} in game ${lock.game}` });
  }
  return out;
}

// How many of a team's priority picks are still open going into a given game.
export function poolHealth(series: Series, gameIndex: number, priorities: Record<string, string[]>): Record<string, { open: number; total: number; lost: string[] }> {
  const locked = new Set(fearlessLocks(series, gameIndex).map((l) => l.champion));
  const out: Record<string, { open: number; total: number; lost: string[] }> = {};
  for (const [role, list] of Object.entries(priorities)) {
    const lost = list.filter((c) => locked.has(c));
    out[role] = { open: list.length - lost.length, total: list.length, lost };
  }
  return out;
}
