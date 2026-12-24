/// <reference types="vite/client" />
import "./style.css";
import data from "./champions.json";
import {
  DRAFT_ORDER, addGame, canChoose, choose, fearlessLocks, newSeries, nextStepIndex, planConflicts, poolHealth, seriesWinner,
  setWinner, skipBan, undo, unavailable, wins, type PlanEntry, type Series,
} from "./draft";
import { SAMPLE_TENDENCIES, buildInsights, isTendenciesData, type TendenciesData, type TeamTendencies } from "./tendencies";

interface Champ { id: string; name: string; tags: string[] }
const CHAMPS: Champ[] = (data as { champions: Champ[] }).champions;
const BY_ID = new Map(CHAMPS.map((c) => [c.id, c]));
const CHAMPION_NAMES = Object.fromEntries(CHAMPS.map((c) => [c.id, c.name]));
const CLASSES = ["All", "Fighter", "Tank", "Mage", "Assassin", "Marksman", "Support"];
const ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"];
const KEY = "fearless-desk.v1";

interface State {
  series: Series;
  game: number; // index of the game on screen
  priorities: Record<string, string[]>; // our team, role -> champion ids
  plan: PlanEntry[];
  filter: string;
  query: string;
}

const app = document.getElementById("app") as HTMLElement;
let st: State = load() ?? fresh();

function fresh(): State {
  return { series: newSeries(["C9", "OPP"], 5, "hard"), game: 0, priorities: Object.fromEntries(ROLES.map((r) => [r, []])), plan: [], filter: "All", query: "" };
}

function load(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as State) : null;
  } catch {
    return null;
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    // private window or blocked storage: the desk still works, it just does not persist
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const nameOf = (id: string | null) => (id ? BY_ID.get(id)?.name ?? id : "");
const ours = () => st.series.teams[0];

let tendencies: TendenciesData | null = null;
let tendenciesSource: "loading" | "grid" | "sample" = "loading";
let tendenciesTeam = "";
let pointerDown = false;
let renderPending = false;

function renderTendencies(): void {
  const panel = document.getElementById("tendencies-content");
  if (!panel) return;
  if (!tendencies) {
    panel.innerHTML = '<p class="tendencies-note" role="status">Loading tendencies…</p>';
    return;
  }

  const teams = tendencies.teams;
  const team: TeamTendencies | undefined = teams.find((item) => item.id === tendenciesTeam) ??
    teams.find((item) => item.name.toLowerCase() === "cloud9 kia") ?? teams[0];
  tendenciesTeam = team?.id ?? "";
  const source = tendenciesSource === "sample"
    ? import.meta.env.DEV
      ? 'Sample data, not GRID. Run <code>npm run grid</code> to generate GRID data, then reload.'
      : 'Sample data, not GRID. GRID data is available only in the local development server.'
    : 'GRID data';
  const groups = team ? buildInsights(team, CHAMPION_NAMES) : null;
  const group = (title: string, lines: string[], empty: string) => `<section class="tendencies-group"><h3>${title}</h3><ul>${lines.length ? lines.map((line) => `<li>${esc(line)}</li>`).join("") : `<li class="empty">${empty}</li>`}</ul></section>`;
  const coverage = team ? `${team.seriesCount} series · ${team.gameCount} games · ${team.firstDate && team.lastDate ? `${esc(team.firstDate)} to ${esc(team.lastDate)}` : "Dates unavailable"}` : "";
  panel.innerHTML = `
    <p class="tendencies-source" role="status">${source}</p>
    ${team && groups ? `
      <div class="tendencies-heading">
        <div class="tendencies-select"><label for="tendencies-team">Select a team</label>
          <select id="tendencies-team">${teams.map((item) => `<option value="${esc(item.id)}" ${item.id === team.id ? "selected" : ""}>${esc(item.name)}</option>`).join("")}</select></div>
        <div><h3 class="tendencies-team-name">${esc(team.name)}</h3><p class="tendencies-note">Coverage: ${coverage}</p></div>
      </div>
      <div class="tendencies-groups">
        ${group("Top picks", groups.topPicks, "No pick tendencies available.")}
        ${group("Top bans", groups.topBans, "No ban tendencies available.")}
        ${group("First-rotation bans", groups.firstRotation, "No first-rotation ban tendencies available.")}
        ${group("Early to late games", groups.shift, "Not enough data to describe a shift.")}
      </div>
      <p class="tendencies-note">Fearless series are inferred from complete recorded picks with no repeats across either team.</p>` : '<p class="tendencies-note">No teams available in this data.</p>'}`;
}

async function loadTendencies(): Promise<void> {
  try {
    if (!import.meta.env.DEV) throw new Error("GRID data is available only in development");
    const response = await fetch(`${import.meta.env.BASE_URL}grid/tendencies.json`);
    if (!response.ok) throw new Error("Tendencies data unavailable");
    const result: unknown = await response.json();
    if (!isTendenciesData(result)) throw new Error("Invalid tendencies data");
    tendencies = result;
    tendenciesSource = "grid";
  } catch {
    tendencies = SAMPLE_TENDENCIES;
    tendenciesSource = "sample";
  }
  renderTendencies();
}

function set(next: Partial<State>, focusSearch = false, changed?: HTMLElement): void {
  st = { ...st, ...next };
  save();
  // A blur change can fire during pointerdown; keep the clicked control alive through click.
  if (pointerDown && (changed || renderPending)) renderPending = true;
  else render(focusSearch, changed);
}

function pickChampion(id: string): void {
  const check = canChoose(st.series, st.game, id);
  if (!check.ok) return flash(check.why);
  // A successful pick replaces any earlier error, so a stale message never sits under the next step.
  flashMsg = "";
  window.clearTimeout(flashTimer);
  set({ series: choose(st.series, st.game, id), query: "" }, true);
}

let flashMsg = "";
let flashTimer = 0;
function flash(msg: string): void {
  flashMsg = msg;
  render();
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => {
    flashMsg = "";
    render();
  }, 2500);
}

// ---------------- rendering ----------------
function render(focusSearch = false, changed?: HTMLElement): void {
  const active = document.activeElement as HTMLElement | null;
  const control = active && app.contains(active) && active.matches("input, select, button, textarea") ? active : null;
  const key = control && ["id", "data-role", "data-champ", "data-filter", "data-game", "data-win", "data-unplan"].find((attr) => control.hasAttribute(attr));
  const selector = key ? `[${key}="${CSS.escape(control!.getAttribute(key) as string)}"]` : control?.matches("#planform button") ? "#planform button" : null;
  const input = control instanceof HTMLInputElement ? control : null;
  const value = input && input !== changed && input.id !== "q" ? input.value : null;
  const start = input?.selectionStart;
  const end = input?.selectionEnd;
  const s = st.series;
  const g = s.games[st.game];
  const k = nextStepIndex(g);
  const step = k >= 0 ? DRAFT_ORDER[k] : null;
  const blocked = unavailable(s, st.game);
  const w = wins(s);
  const done = seriesWinner(s);
  const q = st.query.trim().toLowerCase();
  const list = CHAMPS.filter((c) => (st.filter === "All" || c.tags.includes(st.filter)) && (!q || c.name.toLowerCase().includes(q)));

  const slot = (side: "blue" | "red", action: "ban" | "pick") =>
    DRAFT_ORDER.map((d, i) => ({ d, i }))
      .filter(({ d }) => d.side === side && d.action === action)
      .map(({ d, i }) => {
        const v = g.choices[i];
        const cur = i === k;
        return `<li class="slot ${action} ${cur ? "cur" : ""} ${v === "" ? "skip" : ""}" data-step="${i}"><span class="tag">${action === "ban" ? "B" : "P"}${d.slot}</span><span class="nm">${v === "" ? "no ban" : esc(nameOf(v)) || "&nbsp;"}</span></li>`;
      })
      .join("");

  const side = (sd: "blue" | "red") => {
    const team = sd === "blue" ? g.blue : g.red;
    return `<section class="side ${sd}"><h2>${esc(team)} <small>${sd}</small></h2>
      <ol class="bans">${slot(sd, "ban")}</ol><ol class="picks">${slot(sd, "pick")}</ol></section>`;
  };

  const tabs = s.games
    .map((gm, i) => `<button class="tab ${i === st.game ? "on" : ""}" data-game="${i}">G${i + 1}${gm.winner ? ` <b>${esc(gm.winner)}</b>` : ""}</button>`)
    .join("");

  const grid = list
    .map((c) => {
      const u = blocked.get(c.id);
      const label = u ? (u.reason === "fearless" ? `G${u.lock.game} ${esc(u.lock.team)}` : "in draft") : esc(c.tags.join(" / "));
      return `<button class="champ ${u ? "off " + u.reason : ""}" data-champ="${c.id}" ${u ? 'aria-disabled="true"' : ""}><span class="cn">${esc(c.name)}</span><span class="ct">${label}</span></button>`;
    })
    .join("");

  const locks = fearlessLocks(s, s.games.length);
  const ledger = s.games
    .map((_, gi) => {
      const lg = locks.filter((l) => l.game === gi + 1);
      if (!lg.length) return "";
      const byTeam = s.teams.map((t) => `<td><b>${esc(t)}</b> ${lg.filter((l) => l.team === t).map((l) => esc(nameOf(l.champion))).join(", ") || "-"}</td>`).join("");
      return `<tr><th>G${gi + 1}</th>${byTeam}</tr>`;
    })
    .join("");

  const health = poolHealth(s, st.game, st.priorities);
  const healthRows = ROLES.map((r) => {
    const h = health[r] ?? { open: 0, total: 0, lost: [] };
    const pct = h.total ? Math.round((h.open / h.total) * 100) : 0;
    return `<tr><th>${r}</th><td><div class="bar"><span style="width:${pct}%"></span></div></td><td class="num">${h.open}/${h.total}</td>
      <td class="lost">${h.lost.map((c) => esc(nameOf(c))).join(", ")}</td>
      <td><input class="prio" data-role="${r}" value="${esc((st.priorities[r] ?? []).map(nameOf).join(", "))}" placeholder="comma-separated, best first" aria-label="${r} priority list"></td></tr>`;
  }).join("");

  const conflicts = planConflicts(st.plan, s);
  const planRows = st.plan
    .map((e, i) => {
      const bad = conflicts.find((c) => c.entries.includes(e));
      return `<li class="${bad ? "bad" : ""}">G${e.game} · ${esc(e.team)} · ${esc(nameOf(e.champion))}${bad ? ` <em>${esc(bad.why)}</em>` : ""} <button class="x" data-unplan="${i}" aria-label="remove">x</button></li>`;
    })
    .join("");

  const banner = done
    ? `Series over: <b>${esc(done)}</b> wins ${w[done]}-${w[s.teams.find((t) => t !== done) as string]}`
    : step
      ? `<span class="${step.side}">${esc(step.side === "blue" ? g.blue : g.red)}</span> ${step.action === "ban" ? "ban" : "pick"} ${step.slot} <small>step ${k + 1}/20</small>`
      : g.winner
        ? `Game ${st.game + 1} won by <b>${esc(g.winner)}</b>`
        : "Draft complete. Who won?";

  app.innerHTML = `
  <header>
    <h1>FEARLESS DESK</h1>
    <div class="series">
      <input id="t0" value="${esc(s.teams[0])}" aria-label="our team" size="6"> vs <input id="t1" value="${esc(s.teams[1])}" aria-label="opponent" size="6">
      <select id="bo" aria-label="series length">${[1, 3, 5].map((n) => `<option value="${n}" ${n === s.bestOf ? "selected" : ""}>Bo${n}</option>`).join("")}</select>
      <label><input type="checkbox" id="fearless" ${s.fearless === "hard" ? "checked" : ""}> Hard Fearless</label>
      <span class="score">${esc(s.teams[0])} ${w[s.teams[0]]} - ${w[s.teams[1]]} ${esc(s.teams[1])}</span>
    </div>
    <div class="tools"><button id="export">Export</button><label class="btn">Import<input type="file" id="import" accept="application/json" hidden></label><button id="print">Print</button><button id="reset">New series</button></div>
  </header>
  <nav class="tabs">${tabs}${!done && s.games.length < s.bestOf && g.winner ? `<button id="next" class="tab add">+ Game ${s.games.length + 1}</button>` : ""}</nav>
  <main>
    ${side("blue")}
    <section class="center">
      <div class="banner">${banner}</div>
      <div class="controls">
        <input id="q" type="search" placeholder="Type a champion, Enter to lock in" value="${esc(st.query)}" autocomplete="off" aria-label="search champions">
        <button id="skip" ${step?.action === "ban" ? "" : "disabled"}>No ban</button>
        <button id="undo">Undo</button>
        ${k < 0 && !g.winner ? s.teams.map((t) => `<button class="win" data-win="${esc(t)}">${esc(t)} won</button>`).join("") : ""}
      </div>
      <div class="filters">${CLASSES.map((c) => `<button class="chip ${st.filter === c ? "on" : ""}" data-filter="${c}">${c}</button>`).join("")}</div>
      <div class="grid">${grid}</div>
      <div class="flash" role="status">${esc(flashMsg)}</div>
    </section>
    ${side("red")}
  </main>
  <section class="desk">
    <div class="card"><h3>Fearless ledger <small>${locks.length} champions gone for both teams</small></h3><table class="ledger">${ledger || "<tr><td>No picks locked yet.</td></tr>"}</table></div>
    <div class="card"><h3>${esc(ours())} pool health <small>going into game ${st.game + 1}</small></h3><table class="health">${healthRows}</table></div>
    <div class="card"><h3>Series plan <small>where each comfort pick gets spent</small></h3>
      <form id="planform"><select id="pteam">${s.teams.map((t) => `<option>${esc(t)}</option>`).join("")}</select>
      <input id="pchamp" list="champlist" placeholder="champion" aria-label="planned champion"><select id="pgame">${Array.from({ length: s.bestOf }, (_, i) => `<option value="${i + 1}">G${i + 1}</option>`).join("")}</select><button>Add</button></form>
      <datalist id="champlist">${CHAMPS.map((c) => `<option value="${esc(c.name)}">`).join("")}</datalist>
      <ul class="plan">${planRows || "<li class='empty'>Nothing planned.</li>"}</ul></div>
  </section>
  <section class="tendencies card" aria-labelledby="tendencies-title">
    <h2 id="tendencies-title">Tendencies</h2>
    <div id="tendencies-content"></div>
  </section>`;
  renderTendencies();
  const target = selector ? app.querySelector<HTMLElement>(selector) : null;
  if (target) {
    if (target instanceof HTMLInputElement) {
      if (value !== null) target.value = value;
      if (start != null && end != null) target.setSelectionRange(start, end);
    }
    target.focus({ preventScroll: true });
  } else if (focusSearch && !done && (!active || active === document.body)) {
    document.getElementById("q")?.focus({ preventScroll: true });
  }
}

const idByName = (name: string) => CHAMPS.find((c) => c.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null;

// ---------------- events (delegated) ----------------
app.addEventListener("pointerdown", (e) => {
  pointerDown = true;
  if ((e.target as HTMLElement).closest("[data-champ], #skip, #undo")) e.preventDefault();
});

window.addEventListener("pointerup", () => {
  window.setTimeout(() => {
    pointerDown = false;
    if (renderPending) {
      renderPending = false;
      render();
    }
  }, 0);
});

window.addEventListener("pointercancel", () => {
  pointerDown = false;
  if (renderPending) {
    renderPending = false;
    render();
  }
});

app.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const champ = t.closest<HTMLElement>("[data-champ]");
  if (champ) return pickChampion(champ.dataset.champ as string);
  const tab = t.closest<HTMLElement>("[data-game]");
  if (tab) return set({ game: Number(tab.dataset.game) });
  const chip = t.closest<HTMLElement>("[data-filter]");
  if (chip) return set({ filter: chip.dataset.filter as string });
  const win = t.closest<HTMLElement>("[data-win]");
  if (win) return set({ series: setWinner(st.series, st.game, win.dataset.win as string) });
  const un = t.closest<HTMLElement>("[data-unplan]");
  if (un) return set({ plan: st.plan.filter((_, i) => i !== Number(un.dataset.unplan)) });
  switch (t.id) {
    case "skip":
      return set({ series: skipBan(st.series, st.game) }, true);
    case "undo":
      return set({ series: undo(st.series, st.game) }, true);
    case "next": {
      const loser = st.series.teams.find((x) => x !== st.series.games[st.game].winner) as string;
      const blue = window.confirm(`Game ${st.series.games.length + 1}: does ${loser} (lost the last game) take blue side?\nOK = blue, Cancel = red`) ? loser : (st.series.teams.find((x) => x !== loser) as string);
      const series = addGame(st.series, blue);
      return set({ series, game: series.games.length - 1 });
    }
    case "export": {
      const url = URL.createObjectURL(new Blob([JSON.stringify(st, null, 2)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: `fearless-${st.series.teams.join("-vs-")}.json` }).click();
      return URL.revokeObjectURL(url);
    }
    case "print":
      return window.print();
    case "reset":
      if (window.confirm("Start a new series? The current one is replaced (export it first if you want to keep it).")) set(fresh());
  }
});

app.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "q") {
    st = { ...st, query: t.value };
    render();
  }
});

app.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "tendencies-team") {
    tendenciesTeam = t.value;
    renderTendencies();
    document.getElementById("tendencies-team")?.focus({ preventScroll: true });
    return;
  }
  if (t.id === "t0" || t.id === "t1") {
    const teams = [...st.series.teams] as [string, string];
    const old = teams[t.id === "t0" ? 0 : 1];
    const name = t.value.trim().slice(0, 12) || old;
    teams[t.id === "t0" ? 0 : 1] = name;
    const rn = (x: string | null) => (x === old ? name : x);
    const series = { ...st.series, teams, games: st.series.games.map((g) => ({ ...g, blue: rn(g.blue) as string, red: rn(g.red) as string, winner: rn(g.winner) })) };
    return set({ series, plan: st.plan.map((p) => ({ ...p, team: rn(p.team) as string })) }, false, t);
  }
  if (t.id === "bo") return set({ series: { ...st.series, bestOf: Number(t.value) as 1 | 3 | 5 } }, false, t);
  if (t.id === "fearless") return set({ series: { ...st.series, fearless: t.checked ? "hard" : "off" } }, false, t);
  if (t.classList.contains("prio")) {
    const ids = t.value.split(",").map(idByName).filter((x): x is string => !!x);
    return set({ priorities: { ...st.priorities, [t.dataset.role as string]: ids } }, false, t);
  }
  if (t.id === "import" && t.files?.[0]) {
    t.files[0].text().then((txt) => {
      try {
        const next = JSON.parse(txt) as State;
        if (!next.series?.games) throw new Error("not a Fearless Desk file");
        set(next);
      } catch (err) {
        flash(String((err as Error).message));
      }
    });
  }
});

app.addEventListener("submit", (e) => {
  e.preventDefault();
  const id = idByName((document.getElementById("pchamp") as HTMLInputElement).value);
  if (!id) return flash("pick a champion from the list");
  const entry = { team: (document.getElementById("pteam") as HTMLSelectElement).value, champion: id, game: Number((document.getElementById("pgame") as HTMLSelectElement).value) };
  set({ plan: [...st.plan, entry] });
});

app.addEventListener("keydown", (e) => {
  const t = e.target as HTMLInputElement;
  // Commit before native Tab navigation so the next control survives the rerender.
  if (e.key === "Tab" && t.matches("input.prio, #t0, #t1") && t.value !== t.defaultValue) {
    t.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (t.id === "q" && e.key === "Enter") {
    e.preventDefault();
    const q = st.query.trim().toLowerCase();
    if (!q) return;
    const blocked = unavailable(st.series, st.game);
    const hit = CHAMPS.find((c) => c.name.toLowerCase().startsWith(q) && !blocked.has(c.id)) ?? CHAMPS.find((c) => c.name.toLowerCase().includes(q) && !blocked.has(c.id));
    if (hit) pickChampion(hit.id);
    else flash("no available champion matches");
  } else if (t.id === "q" && e.key === "Escape") {
    set({ query: "" });
  }
});

window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    set({ series: undo(st.series, st.game) }, true);
  }
});

if (import.meta.env.DEV) Object.assign(window, { __desk: { get state() { return st; }, pick: pickChampion } });

render(true);
void loadTendencies();
