Fix the findings from the code review of the uncommitted opponent tendencies change in this working tree. Keep the existing design; no new dependencies; do not commit.

Review findings to fix:
1. P1: the GRID aggregate must never reach a production build. Stop writing it under public/. Write it to a git-ignored folder outside public/ (for example .grid/tendencies.json, add that folder to .gitignore) and serve it to the app only in development through a small dev-server middleware in vite.config.ts at the same URL the app fetches. A normal `npm run build` must produce a dist/ with no GRID file, and the app must fall back to the labelled sample there. Update the README data instructions to match.
2. P2: games with incomplete picks or a missing or partial draft must not count as observed absences. Track pick completeness and ban completeness separately and use the matching observed-game counts as denominators for pick lines and ban lines.
3. P2: a series with a gap in game numbers, or whose metadata and feed disagree on the games played, is incomplete. Keep its valid individual games in the per-game counts, but exclude the series from Fearless classification and from the early versus late comparison.
4. P2: reject duplicate game IDs or duplicate game numbers within one session instead of counting them twice.
5. P2: isTendenciesData must also check count relationships: per-game counts not above their sample, first-rotation bans not above bans, Fearless counts not above their samples, and champion keys that are own properties only (a key such as "constructor" must not break rendering).

Further fixes found when checking the panel with the real data:
6. A best-of-one cannot show Fearless behaviour, yet it currently counts as a Fearless series. Only series with at least two complete games can be classified as Fearless.
7. Coverage dates show raw timestamps such as 2025-01-26T00:00:00Z. Show plain dates (YYYY-MM-DD).
8. The "Early to late games" list is not ordered by how much a pick changes. Order it by the largest absolute difference between the early-game rate and the late-game rate, show at most five lines, and skip champions with fewer than three picks in total.
9. Use a plain hyphen in all user-facing text, README included: "games 1-2", "games 3-5". No en or em dashes anywhere.

Add or update unit tests for every fix above using hand-made fixture data only (never GRID data), keep the importer self-test passing, and update the e2e test if needed so it still passes without any local GRID file. Then run `npm test`, `npm run build` (and confirm dist/ has no grid file), `npm run grid` against the local data, and `npx playwright test`, and report the results.
