import { describe, expect, it } from "vitest";
import { DRAFT_ORDER, addGame, canChoose, choose, fearlessLocks, newSeries, nextStepIndex, planConflicts, poolHealth, seriesWinner, setWinner, skipBan, undo, type Series } from "../src/draft";

function fill(series: Series, gi: number, champs: string[]): Series {
  let s = series;
  for (const c of champs) s = choose(s, gi, c);
  return s;
}
const twenty = (prefix: string) => Array.from({ length: 20 }, (_, i) => `${prefix}${i}`);

describe("draft order", () => {
  it("has 10 bans and 10 picks, 5 of each per side", () => {
    expect(DRAFT_ORDER).toHaveLength(20);
    for (const side of ["blue", "red"] as const) {
      expect(DRAFT_ORDER.filter((s) => s.side === side && s.action === "ban")).toHaveLength(5);
      expect(DRAFT_ORDER.filter((s) => s.side === side && s.action === "pick")).toHaveLength(5);
    }
  });

  it("follows B1 R1 R2 B2 B3 R3 in pick phase 1 and R4 B4 B5 R5 in pick phase 2", () => {
    const picks = DRAFT_ORDER.filter((s) => s.action === "pick").map((s) => `${s.side[0].toUpperCase()}${s.slot}`);
    expect(picks.join(" ")).toBe("B1 R1 R2 B2 B3 R3 R4 B4 B5 R5");
    const bans2 = DRAFT_ORDER.filter((s) => s.action === "ban" && s.phase === 2).map((s) => s.side[0]);
    expect(bans2.join("")).toBe("rbrb");
  });
});

describe("one game", () => {
  it("walks the steps, refuses repeats, supports skip and undo", () => {
    let s = newSeries(["C9", "TL"], 5);
    expect(nextStepIndex(s.games[0])).toBe(0);
    s = choose(s, 0, "Ahri");
    expect(canChoose(s, 0, "Ahri")).toEqual({ ok: false, why: "already picked or banned in this game" });
    s = skipBan(s, 0);
    expect(nextStepIndex(s.games[0])).toBe(2);
    s = undo(s, 0);
    expect(nextStepIndex(s.games[0])).toBe(1);
    s = fill(s, 0, twenty("X").slice(1));
    expect(nextStepIndex(s.games[0])).toBe(-1);
    expect(canChoose(s, 0, "Zed")).toEqual({ ok: false, why: "draft complete" });
  });
});

describe("hard Fearless", () => {
  it("locks every champion picked in earlier games for both teams, but not bans", () => {
    let s = newSeries(["C9", "TL"], 5);
    s = fill(s, 0, twenty("g1_"));
    s = setWinner(s, 0, "C9");
    s = addGame(s, "TL");
    const locks = fearlessLocks(s, 1);
    expect(locks).toHaveLength(10);
    const pickIds = DRAFT_ORDER.map((st, k) => (st.action === "pick" ? `g1_${k}` : null)).filter(Boolean);
    expect(locks.map((l) => l.champion).sort()).toEqual([...pickIds].sort());
    expect(canChoose(s, 1, "g1_0").ok).toBe(true); // g1_0 was a ban
    const firstPick = pickIds[0] as string;
    const r = canChoose(s, 1, firstPick);
    expect(r.ok).toBe(false);
    expect(locks.find((l) => l.champion === firstPick)?.team).toBe("C9"); // blue side in game 1
  });

  it("is off when Fearless is off", () => {
    let s = newSeries(["C9", "TL"], 3, "off");
    s = fill(s, 0, twenty("a"));
    s = setWinner(s, 0, "TL");
    s = addGame(s, "C9");
    expect(fearlessLocks(s, 1)).toEqual([]);
    expect(canChoose(s, 1, "a6").ok).toBe(true);
  });

  it("shrinks the pool game after game in a full Bo5", () => {
    let s = newSeries(["C9", "TL"], 5);
    const winners = ["C9", "TL", "C9", "TL", "C9"];
    for (let g = 0; g < 5; g++) {
      if (g > 0) s = addGame(s, g % 2 ? "TL" : "C9");
      s = fill(s, g, twenty(`g${g + 1}_`));
      s = setWinner(s, g, winners[g]);
    }
    expect(fearlessLocks(s, 4)).toHaveLength(40);
    expect(seriesWinner(s)).toBe("C9");
    expect(() => addGame(s, "C9")).toThrow();
  });
});

describe("planning", () => {
  it("flags a champion planned twice and one already played", () => {
    let s = newSeries(["C9", "TL"], 5);
    s = fill(s, 0, twenty("p"));
    const played = "p6"; // first pick of game 1
    const conflicts = planConflicts(
      [
        { team: "C9", champion: "Rumble", game: 2 },
        { team: "C9", champion: "Rumble", game: 3 },
        { team: "C9", champion: played, game: 2 },
      ],
      s,
    );
    expect(conflicts.map((c) => c.champion).sort()).toEqual([played, "Rumble"].sort());
  });

  it("reports pool health per role", () => {
    let s = newSeries(["C9", "TL"], 5);
    s = fill(s, 0, twenty("q"));
    s = setWinner(s, 0, "C9");
    s = addGame(s, "TL");
    const h = poolHealth(s, 1, { Mid: ["q6", "Ahri", "Orianna"], Top: ["Rumble"] });
    expect(h.Mid).toEqual({ open: 2, total: 3, lost: ["q6"] });
    expect(h.Top.open).toBe(1);
  });
});
