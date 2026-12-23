export interface SourceGame {
  id: string;
  number: number;
  // An absent completeness flag means the observation is unknown, not an absence.
  teams: { id: string; name: string; picks: string[]; bans: { championId: string; firstRotation: boolean }[]; picksComplete?: boolean; bansComplete?: boolean }[];
}

export interface SourceSeries {
  id: string;
  date: string;
  games: SourceGame[];
  // True only when the importer can confirm that metadata and feed agree.
  complete?: boolean;
}

interface Counts {
  picks: number;
  bans: number;
  firstRotationBans: number;
}

export interface TeamTendencies {
  id: string;
  name: string;
  seriesCount: number;
  gameCount: number;
  firstDate: string;
  lastDate: string;
  gamesByNumber: Record<string, number>;
  pickGameCount: number;
  banGameCount: number;
  pickGamesByNumber: Record<string, number>;
  banGamesByNumber: Record<string, number>;
  champions: Record<string, Counts & { byGame: Record<string, Counts> }>;
  fearless: {
    seriesCount: number;
    earlyGames: number;
    lateGames: number;
    earlyPicks: Record<string, number>;
    latePicks: Record<string, number>;
  };
}

export interface TendenciesData {
  teams: TeamTendencies[];
  seriesCount: number;
  gameCount: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isCountRecord = (value: unknown): boolean => isRecord(value) && Object.values(value).every(isCount);
const own = <T>(record: Record<string, T>, key: string): T | undefined => Object.hasOwn(record, key) ? record[key] : undefined;
const sum = (record: Record<string, number>) => Object.values(record).reduce((total, count) => total + count, 0);

export function isTendenciesData(value: unknown): value is TendenciesData {
  if (!isRecord(value) || !isCount(value.seriesCount) || !isCount(value.gameCount) || !Array.isArray(value.teams)) return false;
  const seriesCount = value.seriesCount;
  const gameCount = value.gameCount;
  return value.teams.every((team: unknown) => {
    if (!isRecord(team) || typeof team.id !== "string" || typeof team.name !== "string" ||
        !isCount(team.seriesCount) || !isCount(team.gameCount) || typeof team.firstDate !== "string" ||
        typeof team.lastDate !== "string" || !isCountRecord(team.gamesByNumber) ||
        !isCount(team.pickGameCount) || !isCount(team.banGameCount) ||
        !isCountRecord(team.pickGamesByNumber) || !isCountRecord(team.banGamesByNumber) ||
        !isRecord(team.champions) || !isRecord(team.fearless)) return false;
    const games = team.gamesByNumber as Record<string, number>;
    const picks = team.pickGamesByNumber as Record<string, number>;
    const bans = team.banGamesByNumber as Record<string, number>;
    if (team.seriesCount > seriesCount || team.gameCount > gameCount || team.seriesCount > team.gameCount ||
        team.pickGameCount > team.gameCount || team.banGameCount > team.gameCount ||
        sum(games) !== team.gameCount || sum(picks) !== team.pickGameCount || sum(bans) !== team.banGameCount ||
        Object.entries(picks).some(([number, count]) => count > (own(games, number) ?? 0)) ||
        Object.entries(bans).some(([number, count]) => count > (own(games, number) ?? 0))) return false;
    const counts = (entry: unknown, pickSample: number, banSample: number): entry is Counts => isRecord(entry) &&
      isCount(entry.picks) && entry.picks <= pickSample && isCount(entry.bans) && entry.bans <= banSample &&
      isCount(entry.firstRotationBans) && entry.firstRotationBans <= entry.bans;
    const champions = Object.values(team.champions).every((champion) => {
      if (!isRecord(champion) || !counts(champion, team.pickGameCount as number, team.banGameCount as number) || !isRecord(champion.byGame)) return false;
      const byGame = Object.entries(champion.byGame);
      if (!byGame.every(([number, entry]) => counts(entry, own(picks, number) ?? 0, own(bans, number) ?? 0))) return false;
      return (["picks", "bans", "firstRotationBans"] as const).every((key) =>
        byGame.reduce((total, [, entry]) => total + (entry as Counts)[key], 0) === champion[key]);
    });
    const fearless = team.fearless;
    const earlySample = (own(picks, "1") ?? 0) + (own(picks, "2") ?? 0);
    const lateSample = (own(picks, "3") ?? 0) + (own(picks, "4") ?? 0) + (own(picks, "5") ?? 0);
    const phasePicks = (id: string, numbers: string[]) => {
      const champion = own(team.champions as Record<string, Counts & { byGame: Record<string, Counts> }>, id);
      return champion ? numbers.reduce((total, number) => total + (own(champion.byGame, number)?.picks ?? 0), 0) : 0;
    };
    return champions && isCount(fearless.seriesCount) && isCount(fearless.earlyGames) && isCount(fearless.lateGames) &&
      isCountRecord(fearless.earlyPicks) && isCountRecord(fearless.latePicks) &&
      fearless.seriesCount <= team.seriesCount && fearless.earlyGames + fearless.lateGames <= team.pickGameCount &&
      fearless.earlyGames === 2 * fearless.seriesCount && fearless.lateGames <= 3 * fearless.seriesCount &&
      fearless.earlyGames <= earlySample && fearless.lateGames <= lateSample &&
      Object.entries(fearless.earlyPicks as Record<string, number>).every(([id, count]) =>
        count <= (fearless.earlyGames as number) && count <= phasePicks(id, ["1", "2"])) &&
      Object.entries(fearless.latePicks as Record<string, number>).every(([id, count]) =>
        count <= (fearless.lateGames as number) && count <= phasePicks(id, ["3", "4", "5"]));
  });
}

const emptyCounts = (): Counts => ({ picks: 0, bans: 0, firstRotationBans: 0 });
const increment = (counts: Record<string, number>, key: string) => { counts[key] = (own(counts, key) ?? 0) + 1; };
const emptyRecord = <T>(): Record<string, T> => Object.create(null) as Record<string, T>;
const completePicks = (team: SourceGame["teams"][number]) => team.picksComplete === true &&
  team.picks.length === 5 && team.picks.every(Boolean) && new Set(team.picks).size === 5;

function dateOnly(value: string): string {
  const date = /^\d{4}-\d{2}-\d{2}(?=$|T)/.exec(value)?.[0] ?? "";
  const parsed = new Date(`${date}T00:00:00Z`);
  return date && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : "";
}

function isFearless(series: SourceSeries): boolean {
  const seen = new Set<string>();
  if (series.complete !== true || series.games.length < 2 ||
      series.games.some((game) => game.number > series.games.length)) return false;
  const teamIds = new Set(series.games[0].teams.map((team) => team.id));
  if (teamIds.size !== 2) return false;
  for (const game of series.games) {
    if (game.teams.length !== 2 || game.teams.some((team) => !teamIds.has(team.id) || !completePicks(team))) return false;
    for (const team of game.teams) {
      for (const pick of team.picks) {
        if (seen.has(pick)) return false;
        seen.add(pick);
      }
    }
  }
  return true;
}

export function aggregateTendencies(series: SourceSeries[]): TendenciesData {
  const teams = new Map<string, TeamTendencies>();
  let seriesCount = 0;
  let gameCount = 0;
  for (const match of series) {
    if (!match.games.length) continue;
    const ids = new Set<string>();
    const numbers = new Set<number>();
    for (const game of match.games) {
      if (ids.has(game.id) || numbers.has(game.number)) throw new Error(`Duplicate game ID or number in series ${match.id}`);
      if (!game.id || !Number.isSafeInteger(game.number) || game.number < 1) throw new Error(`Invalid game in series ${match.id}`);
      if (new Set(game.teams.map((team) => team.id)).size !== game.teams.length) throw new Error(`Duplicate team in game ${game.id}`);
      ids.add(game.id);
      numbers.add(game.number);
    }
    seriesCount++;
    gameCount += match.games.length;
    const fearless = isFearless(match);
    const date = dateOnly(match.date);
    const present = new Set<string>();
    for (const game of match.games) {
      for (const source of game.teams) {
        let team = teams.get(source.id);
        if (!team) {
          team = {
            id: source.id, name: source.name, seriesCount: 0, gameCount: 0,
            firstDate: date, lastDate: date, gamesByNumber: {}, pickGameCount: 0, banGameCount: 0,
            pickGamesByNumber: {}, banGamesByNumber: {}, champions: emptyRecord(),
            fearless: { seriesCount: 0, earlyGames: 0, lateGames: 0, earlyPicks: emptyRecord(), latePicks: emptyRecord() },
          };
          teams.set(source.id, team);
        }
        if (!present.has(source.id)) {
          present.add(source.id);
          team.seriesCount++;
          if (fearless) team.fearless.seriesCount++;
          if (date && (!team.firstDate || date < team.firstDate)) team.firstDate = date;
          if (date && (!team.lastDate || date > team.lastDate)) team.lastDate = date;
        }
        team.gameCount++;
        increment(team.gamesByNumber, String(game.number));
        const champion = (id: string) => {
          const stats = team!.champions[id] ??= { ...emptyCounts(), byGame: emptyRecord() };
          return { stats, game: stats.byGame[game.number] ??= emptyCounts() };
        };
        if (completePicks(source)) {
          team.pickGameCount++;
          increment(team.pickGamesByNumber, String(game.number));
          for (const pick of source.picks) {
            const counts = champion(pick);
            counts.stats.picks++;
            counts.game.picks++;
          }
        }
        const bans = new Map<string, boolean>();
        if (source.bansComplete === true && source.bans.every((ban) => Boolean(ban.championId))) {
          team.banGameCount++;
          increment(team.banGamesByNumber, String(game.number));
          for (const ban of source.bans) bans.set(ban.championId, (bans.get(ban.championId) ?? false) || ban.firstRotation);
          for (const [id, firstRotation] of bans) {
            const counts = champion(id);
            counts.stats.bans++;
            counts.game.bans++;
            if (firstRotation) {
              counts.stats.firstRotationBans++;
              counts.game.firstRotationBans++;
            }
          }
        }
        if (fearless && game.number >= 1 && game.number <= 5) {
          const early = game.number <= 2;
          if (early) team.fearless.earlyGames++;
          else team.fearless.lateGames++;
          const picks = early ? team.fearless.earlyPicks : team.fearless.latePicks;
          for (const pick of source.picks) increment(picks, pick);
        }
      }
    }
  }
  return { teams: [...teams.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), seriesCount, gameCount };
}

export function buildInsights(team: TeamTendencies | undefined, names: Record<string, string>): {
  topPicks: string[]; topBans: string[]; firstRotation: string[]; shift: string[];
} {
  const result = { topPicks: [] as string[], topBans: [] as string[], firstRotation: [] as string[], shift: [] as string[] };
  if (!team) return result;
  const label = (id: string) => own(names, id) ?? id;
  const sorted = (entries: [string, number][]) => entries.filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || label(a[0]).localeCompare(label(b[0])));
  const all = Object.entries(team.champions);
  for (const [key, output, verb] of [
    ["picks", result.topPicks, "Picked"], ["bans", result.topBans, "Banned"],
    ["firstRotationBans", result.firstRotation, "Banned"],
  ] as const) {
    const phrase = key === "firstRotationBans" ? " in the first rotation" : "";
    const sample = key === "picks" ? team.pickGameCount : team.banGameCount;
    const byGame = key === "picks" ? team.pickGamesByNumber : team.banGamesByNumber;
    for (const [id, count] of sorted(all.map(([id, stats]) => [id, stats[key]])).slice(0, 3)) {
      output.push(`${verb} ${label(id)}${phrase} in ${count}/${sample} games.`);
    }
    for (let game = 1; game <= 5; game++) {
      const sample = own(byGame, String(game)) ?? 0;
      if (!sample) continue;
      const top = sorted(all.map(([id, stats]) => [id, own(stats.byGame, String(game))?.[key] ?? 0]))[0];
      if (top) output.push(`${verb} ${label(top[0])}${phrase} in ${top[1]}/${sample} game ${game}s.`);
    }
  }
  const { earlyPicks, latePicks, earlyGames, lateGames } = team.fearless;
  const ids = [...new Set([...Object.keys(earlyPicks), ...Object.keys(latePicks)])]
    .filter((id) => (own(earlyPicks, id) ?? 0) + (own(latePicks, id) ?? 0) >= 3)
    .sort((a, b) => {
      const difference = (id: string) => Math.abs((earlyGames ? (own(earlyPicks, id) ?? 0) / earlyGames : 0) -
        (lateGames ? (own(latePicks, id) ?? 0) / lateGames : 0));
      return difference(b) - difference(a) || label(a).localeCompare(label(b));
    }).slice(0, 5);
  for (const id of ids) {
    const early = own(earlyPicks, id) ?? 0;
    const late = own(latePicks, id) ?? 0;
    if (!earlyGames || !lateGames) {
      const available = earlyGames ? `${early}/${earlyGames} games 1-2` : `${late}/${lateGames} games 3-5`;
      const missing = earlyGames ? "games 3-5" : "games 1-2";
      result.shift.push(`Picked ${label(id)} in ${available} in Fearless series; no ${missing} were recorded.`);
    } else {
      result.shift.push(`Picked ${label(id)} in ${early}/${earlyGames} games 1-2 and ${late}/${lateGames} games 3-5 in Fearless series.`);
    }
  }
  return result;
}

const sampleTeam = (id: string, name: string, picks: string[], bans: string[]): SourceGame["teams"][number] => ({
  id, name, picks, picksComplete: true, bansComplete: true, bans: bans.map((championId, i) => ({ championId, firstRotation: i < 3 })),
});

export const SAMPLE_TENDENCIES = aggregateTendencies([{
  id: "sample", date: "2026-01-01", complete: true, games: [
    { id: "sample-1", number: 1, teams: [
      sampleTeam("sample-c9", "Cloud9 Kia", ["Aatrox", "Ahri", "Ashe", "Azir", "Braum"], ["Caitlyn", "Corki", "Diana"]),
      sampleTeam("sample-rivals", "Sample Rivals", ["Draven", "Ekko", "Ezreal", "Fiora", "Garen"], ["Gragas", "Graves", "Gwen"]),
    ] },
    { id: "sample-2", number: 2, teams: [
      sampleTeam("sample-c9", "Cloud9 Kia", ["Hecarim", "Janna", "Jax", "Jhin", "Jinx"], ["Caitlyn", "Corki", "Diana"]),
      sampleTeam("sample-rivals", "Sample Rivals", ["Karma", "Kennen", "Kaisa", "Khazix", "Kindred"], ["Gragas", "Graves", "Gwen"]),
    ] },
    { id: "sample-3", number: 3, teams: [
      sampleTeam("sample-c9", "Cloud9 Kia", ["Leona", "Lissandra", "Lucian", "Lulu", "Lux"], ["Caitlyn", "Corki", "Diana"]),
      sampleTeam("sample-rivals", "Sample Rivals", ["Maokai", "MissFortune", "Nami", "Nautilus", "Orianna"], ["Gragas", "Graves", "Gwen"]),
    ] },
  ],
}]);