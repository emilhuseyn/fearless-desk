import { describe, expect, it } from "vitest";
import { aggregateTendencies, buildInsights, isTendenciesData, type SourceGame, type SourceSeries } from "../src/tendencies";

const five = (prefix: string) => Array.from({ length: 5 }, (_, i) => `${prefix}${i}`);
const team = (id: string, picks: string[], bans: string[] = []): SourceGame["teams"][number] => ({
  id, name: id, picks, picksComplete: true, bansComplete: true,
  bans: bans.map((championId, i) => ({ championId, firstRotation: i === 0 })),
});
const game = (number: number, a = five(`a${number}`), b = five(`b${number}`), bans: string[] = []): SourceGame => ({
  id: `g${number}`, number, teams: [team("a", a, bans), team("b", b)],
});
const series = (id: string, games: SourceGame[], complete = true, date = "2026-01-03T12:00:00Z"): SourceSeries => ({ id, date, complete, games });
const aTeam = (data: ReturnType<typeof aggregateTendencies>) => data.teams.find((t) => t.id === "a")!;

describe("opponent tendencies", () => {
  it("uses independently complete samples for picks and bans, including per-game rates", () => {
    const first = game(1, five("a"), five("b"), ["Azir", "Ahri"]);
    const second = game(1, five("c"), five("d"), ["Azir"]);
    const third = game(2, five("e"), five("f"), ["Azir"]);
    first.teams[0].bansComplete = false;
    second.teams[0].picksComplete = false;
    third.teams[0].bansComplete = false;
    const data = aggregateTendencies([series("one", [first]), series("two", [second]), series("three", [third])]);
    const a = aTeam(data);
    expect([a.gameCount, a.pickGameCount, a.banGameCount]).toEqual([3, 2, 1]);
    expect(a.gamesByNumber).toEqual({ 1: 2, 2: 1 });
    expect(a.pickGamesByNumber).toEqual({ 1: 1, 2: 1 });
    expect(a.banGamesByNumber).toEqual({ 1: 1 });
    expect(a.champions.c0).toBeUndefined();
    expect(a.champions.Azir.bans).toBe(1);
    expect(a.champions.Ahri).toBeUndefined();
    const insights = buildInsights(a, {});
    expect(insights.topPicks).toContain("Picked a0 in 1/2 games.");
    expect(insights.topBans).toContain("Banned Azir in 1/1 games.");
    expect(insights.firstRotation).toContain("Banned Azir in the first rotation in 1/1 game 1s.");
    expect(isTendenciesData(data)).toBe(true);
  });

  it("does not count missing completeness signals or malformed complete picks as absences", () => {
    const g = game(1, ["partial"], five("b"), ["Azir"]);
    delete g.teams[0].bansComplete;
    const unknown = game(1, five("c"), five("d"));
    delete unknown.teams[0].picksComplete;
    unknown.teams[0].bans = [{ championId: "", firstRotation: true }];
    const duplicates = game(1, ["x", "x", "y", "z", "w"], five("e"));
    duplicates.teams[0].bansComplete = false;
    const a = aTeam(aggregateTendencies([series("one", [g]), series("two", [unknown]), series("three", [duplicates])]));
    expect([a.pickGameCount, a.banGameCount]).toEqual([0, 0]);
    expect(a.champions).toEqual({});
    expect(buildInsights(a, {}).topBans).toEqual([]);
  });

  it("classifies only explicitly complete, contiguous, multi-game series with unique picks as Fearless", () => {
    const valid = series("valid", [game(1), game(2), game(3)]);
    const gap = series("gap", [game(1), game(3)]);
    const metadataMismatch = series("mismatch", [game(1), game(2)], false);
    const missingSignal = { ...series("unknown", [game(1), game(2)]), complete: undefined };
    const single = series("single", [game(1)]);
    const repeated = series("repeat", [game(1), game(2, ["a10", ...five("x").slice(1)])]);
    const partial = series("partial", [game(1), game(2)]);
    partial.games[0].teams[0].picksComplete = false;
    const data = aggregateTendencies([valid, gap, metadataMismatch, missingSignal, single, repeated, partial]);
    const a = aTeam(data);
    expect([a.seriesCount, a.gameCount, a.fearless.seriesCount]).toEqual([7, 14, 1]);
    expect([a.fearless.earlyGames, a.fearless.lateGames]).toEqual([2, 1]);
    expect(a.fearless.earlyPicks.a10).toBe(1);
    expect(a.fearless.latePicks.a30).toBe(1);
    expect(isTendenciesData(data)).toBe(true);
  });

  it("rejects changing teams and repeated champions within one game as Fearless", () => {
    const changed = series("changed", [game(1), game(2)]);
    changed.games[1].teams[1].id = "c";
    const sameGame = series("same", [game(1), game(2)]);
    sameGame.games[1].teams[1].picks[0] = sameGame.games[1].teams[0].picks[0];
    const data = aggregateTendencies([changed, sameGame]);
    expect(aTeam(data).fearless.seriesCount).toBe(0);
    expect(isTendenciesData(data)).toBe(true);
  });

  it("rejects duplicate IDs and numbers within a series but allows them across series", () => {
    expect(() => aggregateTendencies([series("one", [game(1), { ...game(2), id: "g1" }])])).toThrow(/duplicate/i);
    expect(() => aggregateTendencies([series("one", [game(1), { ...game(1), id: "other" }])])).toThrow(/duplicate/i);
    expect(aggregateTendencies([series("one", [game(1)]), series("two", [game(1)])]).gameCount).toBe(2);
  });

  it("normalizes date coverage and ignores missing or invalid dates", () => {
    const a = aTeam(aggregateTendencies([
      series("one", [game(1)], true, "2026-02-03T22:15:00Z"),
      series("two", [game(1)], true, "2026-01-01"),
      series("three", [game(1)], true, ""),
      series("four", [game(1)], true, "not-a-date"),
    ]));
    expect([a.firstDate, a.lastDate]).toEqual(["2026-01-01", "2026-02-03"]);
  });

  it("supports champion IDs that are inherited object property names", () => {
    const data = aggregateTendencies([series("one", [game(1, ["constructor", "__proto__", "toString", "x", "y"], five("b"), ["__proto__", "constructor"])])]);
    const a = aTeam(data);
    const constructorId: string = "constructor";
    expect(Object.hasOwn(a.champions, "__proto__")).toBe(true);
    expect(a.champions[constructorId].picks).toBe(1);
    expect(a.champions.__proto__.bans).toBe(1);
    expect(buildInsights(a, {}).topPicks.join(" ")).toContain("constructor");
    expect(isTendenciesData(JSON.parse(JSON.stringify(data)))).toBe(true);
  });

  it("orders at most five shifts by absolute rate change and requires three total picks", () => {
    const a = aTeam(aggregateTendencies([series("one", [game(1), game(2), game(3)])]));
    a.fearless.earlyGames = 10;
    a.fearless.lateGames = 5;
    a.fearless.earlyPicks = { alpha: 8, beta: 1, gamma: 4, delta: 3, epsilon: 0, zeta: 2, tiny: 2 };
    a.fearless.latePicks = { alpha: 0, beta: 4, gamma: 1, delta: 0, epsilon: 3, zeta: 1, tiny: 0 };
    const shift = buildInsights(a, {}).shift;
    expect(shift).toHaveLength(5);
    expect(shift.map((line) => line.split(" ")[1])).toEqual(["alpha", "beta", "epsilon", "delta", "gamma"]);
    expect(shift.join(" ")).not.toContain("tiny");
    expect(shift.join(" ")).not.toMatch(/[\u2013\u2014]/);
  });

  it("reports missing late samples without inventing a zero rate", () => {
    const a = aTeam(aggregateTendencies([series("one", [game(1), game(2)])]));
    a.fearless.earlyPicks = { Alpha: 3 };
    const shift = buildInsights(a, {}).shift[0];
    expect(shift).toContain("no games 3-5 were recorded");
    expect(shift).not.toContain("0/0");
    expect(buildInsights(undefined, {}).topPicks).toEqual([]);
  });

  it("validates overall, per-game, first-rotation, and Fearless count relationships", () => {
    const data = aggregateTendencies([series("one", [game(1, five("a"), five("b"), ["Azir"]), game(2), game(3)])]);
    const invalid = (change: (copy: typeof data) => void) => {
      const copy = structuredClone(data);
      change(copy);
      expect(isTendenciesData(copy)).toBe(false);
    };
    expect(isTendenciesData(data)).toBe(true);
    expect(isTendenciesData(null)).toBe(false);
    invalid((d) => { d.gameCount = -1; });
    invalid((d) => { aTeam(d).pickGameCount = 4; });
    invalid((d) => { aTeam(d).pickGamesByNumber[1] = 2; });
    invalid((d) => { aTeam(d).champions.a0.picks = 4; });
    invalid((d) => { aTeam(d).champions.a0.byGame[1].picks = 2; });
    invalid((d) => { aTeam(d).champions.Azir.firstRotationBans = 2; });
    invalid((d) => { aTeam(d).champions.Azir.byGame[1].firstRotationBans = 2; });
    invalid((d) => { aTeam(d).fearless.seriesCount = 2; });
    invalid((d) => { aTeam(d).fearless.earlyGames = 4; });
    invalid((d) => { aTeam(d).fearless.lateGames = 2; });
    invalid((d) => { aTeam(d).fearless.earlyPicks.a0 = 3; });
    invalid((d) => { aTeam(d).fearless.earlyPicks.a0 = 2; });
    invalid((d) => { aTeam(d).fearless.earlyPicks.unknown = 1; });
    invalid((d) => { aTeam(d).fearless.latePicks.a0 = 1; });
    invalid((d) => { aTeam(d).fearless.latePicks.a30 = 2; });
  });
});