import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { strict as assert } from 'node:assert';
import { aggregateTendencies, type SourceSeries } from '../src/tendencies';

type Row = Record<string, string>;
type SourceGame = SourceSeries['games'][number];
type ImportTeam = SourceGame['teams'][number] & { picksComplete: boolean; bansComplete: boolean };
type ImportGame = Omit<SourceGame, 'teams'> & { teams: ImportTeam[] };
type ImportSeries = Omit<SourceSeries, 'games'> & { complete: boolean; games: ImportGame[] };
type DraftAction = {
  id: string;
  sequenceNumber: number;
  type: string;
  drafter?: { id?: string };
  draftable?: { id?: string; name?: string };
};
type FeedGame = {
  id: string;
  sequenceNumber: number;
  finished?: boolean;
  teams?: { id: string; name?: string }[];
  draftActions?: DraftAction[];
};
type FeedState = { id: string; valid?: boolean; games?: FeedGame[] };
type FeedEvent = { type: string; includesFullState?: boolean; seriesState?: FeedState };
type Envelope = { seriesId: string; sequenceNumber: number; events: FeedEvent[] };

const root = resolve(process.env.STL_DATA_DIR || '../stl-hackathon-2026-grid-starter');
const output = resolve('.grid/tendencies.json');

// Metadata is small; parse quoted commas, escaped quotes, and embedded newlines.
function parseCsv(text: string): Row[] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && !field) quoted = true;
    else if (c === ',') { record.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      record.push(field); field = '';
      if (record.some((value) => value !== '')) records.push(record);
      record = [];
    } else field += c;
  }
  if (quoted) throw new Error('Unterminated quoted CSV field');
  if (field || record.length) { record.push(field); records.push(record); }
  const headers = records.shift();
  if (!headers) throw new Error('Empty CSV');
  return records.map((values) => {
    if (values.length !== headers.length) throw new Error('CSV column count mismatch');
    return Object.fromEntries(headers.map((header, i) => [header, values[i]]));
  });
}

async function csv(path: string): Promise<Row[]> {
  return parseCsv(await readFile(resolve(root, path), 'utf8'));
}

const normalize = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const key = (series: string, session: string | number, game: string) => `${series}\0${session}\0${game}`;

type RosterPicks = { picks: string[]; complete: boolean; duplicates: number; conflicts: number; inactive: number };

function buildRosterPicks(rows: Row[], gameNumber: number, championId: (id: string, name: string) => string | undefined): RosterPicks {
  const players = new Map<string, string>();
  let invalid = false;
  let duplicates = 0;
  let conflicts = 0;
  let inactive = 0;
  for (const row of rows) {
    if (row.participation_status.toLowerCase() === 'inactive') { inactive++; continue; }
    if (row.participation_status.toLowerCase() !== 'active') { invalid = true; continue; }
    const pick = championId(row.character_id, row.character_name) ?? '';
    if (Number(row.game_number) !== gameNumber || !row.player_id || !pick) invalid = true;
    if (!row.player_id) continue;
    if (players.has(row.player_id)) {
      if (players.get(row.player_id) === pick) duplicates++;
      else { conflicts++; invalid = true; }
    } else players.set(row.player_id, pick);
  }
  const picks = [...players.values()];
  return { picks, complete: !invalid && picks.length === 5 && new Set(picks).size === 5, duplicates, conflicts, inactive };
}

// Prefer a complete roster; never blend partial rosters with potentially corrected draft picks.
function choosePicks(roster: RosterPicks, feed: string[]): string[] {
  return roster.complete ? roster.picks : feed;
}

const completePicks = (picks: string[]) => picks.length === 5 && picks.every(Boolean) && new Set(picks).size === 5;

function applyPicks(team: ImportTeam, roster: RosterPicks) {
  const feedComplete = completePicks(team.picks);
  const disagrees = roster.complete && feedComplete && roster.picks.some((pick) => !team.picks.includes(pick));
  team.picks = choosePicks(roster, team.picks);
  team.picksComplete = roster.complete || feedComplete;
  return { feedComplete, disagrees };
}

class InvalidGameError extends Error {}

function buildGame(game: FeedGame, meta: Row, championId: (action: DraftAction) => string | undefined, teamNames = new Map<string, string>()): ImportGame {
  const number = Number(meta.game_number);
  if (!Number.isSafeInteger(number) || number < 1 || game.sequenceNumber !== number) throw new InvalidGameError(`Game number mismatch: ${game.id}`);
  const teamIds = [meta.team1_id, meta.team2_id];
  if (!teamIds[0] || !teamIds[1] || teamIds[0] === teamIds[1] || game.teams?.length !== 2 ||
      teamIds.some((id) => !game.teams!.some((team) => team.id === id))) throw new InvalidGameError(`Game teams mismatch: ${game.id}`);
  const teams: ImportTeam[] = teamIds.map((id, i) => ({
    id, name: teamNames.get(id) || meta[`team${i + 1}_name`] || game.teams!.find((team) => team.id === id)?.name || id,
    picks: [], bans: [], picksComplete: false, bansComplete: false,
  }));
  const actions = [...(game.draftActions ?? [])].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const actionIds = new Set<string>();
  const actionNumbers = new Set<number>();
  const banCounts = new Map<string, number>();
  let banNumber = 0;
  let firstRotationBanCount = 0;
  let picksStarted = false;
  for (const action of actions) {
    if (!action.id || actionIds.has(action.id) || !Number.isInteger(action.sequenceNumber) || action.sequenceNumber < 1 || actionNumbers.has(action.sequenceNumber)) {
      throw new InvalidGameError(`Ambiguous draft order: ${game.id}`);
    }
    actionIds.add(action.id);
    actionNumbers.add(action.sequenceNumber);
    if (action.type !== 'pick' && action.type !== 'ban') continue;
    if (action.type === 'ban') {
      banNumber++;
      if (!picksStarted) firstRotationBanCount++;
    }
    else picksStarted = true;
    const team = teams.find((candidate) => candidate.id === action.drafter?.id);
    if (!team) throw new InvalidGameError(`Unknown draft team: ${game.id}`);
    const id = championId(action);
    if (action.type === 'pick') team.picks.push(id ?? '');
    else {
      banCounts.set(team.id, (banCounts.get(team.id) ?? 0) + 1);
      if (id) team.bans.push({ championId: id, firstRotation: !picksStarted && banNumber <= 6 });
    }
  }
  const allBans = teams.flatMap((team) => team.bans);
  const bansComplete = banNumber === 10 && firstRotationBanCount === 6 && allBans.length === 10 &&
    new Set(allBans.map((ban) => ban.championId)).size === 10 && teams.every((team) =>
      banCounts.get(team.id) === 5 && team.bans.length === 5 && team.bans.filter((ban) => ban.firstRotation).length === 3);
  for (const team of teams) {
    team.picksComplete = completePicks(team.picks);
    team.bansComplete = bansComplete;
  }
  return { id: game.id, number, teams };
}

function buildSession(indexRow: Row, session: number, final: FeedState | undefined, completeFeed: boolean, metadataRows: Row[],
  convert: (game: FeedGame, meta: Row) => ImportGame): ImportSeries | undefined {
  if (!final) return undefined;
  if (final.id !== indexRow.series_id) throw new Error(`Final series ID mismatch for ${indexRow.series_id}`);
  if (final.valid !== true) return undefined;
  const source: ImportSeries = { id: `${indexRow.series_id}:${session}`, date: indexRow.scheduled_start, games: [], complete: completeFeed };
  const feed = final.games ?? [];
  const count = <T>(items: T[], value: (item: T) => string | number) => {
    const counts = new Map<string | number, number>();
    for (const item of items) counts.set(value(item), (counts.get(value(item)) ?? 0) + 1);
    return counts;
  };
  const feedIds = count(feed, (game) => game.id);
  const feedNumbers = count(feed, (game) => game.sequenceNumber);
  const metaIds = count(metadataRows, (row) => row.game_id);
  const metaNumbers = count(metadataRows, (row) => Number(row.game_number));
  const metadata = new Map(metadataRows.map((row) => [row.game_id, row]));
  for (const game of feed) {
    const meta = metadata.get(game.id);
    if (!game.id || !Number.isSafeInteger(game.sequenceNumber) || game.sequenceNumber < 1 ||
        feedIds.get(game.id) !== 1 || feedNumbers.get(game.sequenceNumber) !== 1 ||
        !meta || metaIds.get(game.id) !== 1 || metaNumbers.get(Number(meta.game_number)) !== 1 ||
        meta.session_valid?.toLowerCase() !== 'true' || meta.finished?.toLowerCase() !== 'true' || game.finished !== true) {
      source.complete = false;
      continue;
    }
    try {
      source.games.push(convert(game, meta));
    } catch (error) {
      if (!(error instanceof InvalidGameError)) throw error;
      source.complete = false;
    }
  }
  source.games.sort((a, b) => a.number - b.number);
  if (source.games.length !== metadataRows.length || source.games.length !== feed.length ||
      source.games.some((game, i) => game.number !== i + 1)) source.complete = false;
  return source;
}

function selfTest() {
  assert.deepEqual(parseCsv('a,b\r\n"x,y","a""b\nq"\r\n'), [{ a: 'x,y', b: 'a"b\nq' }]);
  assert.notEqual(key('series', 1, 'game'), key('series', 2, 'game'));
  const meta = { game_number: '1', team1_id: 'a', team2_id: 'b', team1_name: 'A', team2_name: 'B' };
  const actions: DraftAction[] = Array.from({ length: 8 }, (_, i) => ({
    id: String(i + 1), sequenceNumber: i + 1, type: i === 6 ? 'pick' : 'ban',
    drafter: { id: i % 2 ? 'b' : 'a' }, draftable: { name: i === 0 || i === 6 ? 'unknown' : String(i + 1) },
  }));
  const game: FeedGame = { id: 'game', sequenceNumber: 1, teams: [{ id: 'a' }, { id: 'b' }], draftActions: actions.reverse() };
  const convert = (action: DraftAction) => action.draftable?.name === 'unknown' ? undefined : action.draftable?.name;
  const result = buildGame(game, meta, convert);
  assert.deepEqual(result.teams[0].picks, ['']);
  const bans = result.teams.flatMap((team) => team.bans);
  assert.equal(bans.filter((ban) => ban.firstRotation).length, 5);
  assert.equal(bans.find((ban) => ban.championId === '8')?.firstRotation, false);
  assert.throws(() => buildGame({ ...game, draftActions: [...actions, actions[0]] }, meta, convert), /Ambiguous draft order/);
  assert.throws(() => buildGame({ ...game, draftActions: [...actions, { ...actions[0], id: 'another' }] }, meta, convert), /Ambiguous draft order/);
  assert.throws(() => buildGame({ ...game, sequenceNumber: 2 }, meta, convert), /Game number mismatch/);
  assert.throws(() => buildGame({ ...game, teams: [{ id: 'a' }, { id: 'x' }] }, meta, convert), /Game teams mismatch/);
  assert.throws(() => buildGame({ ...game, draftActions: [{ ...actions[0], drafter: { id: 'x' } }] }, meta, convert), /Unknown draft team/);
  assert.equal(buildGame(game, meta, convert, new Map([['a', 'Current name']])).teams[0].name, 'Current name');
  const withSkippedAndUndone = Array.from({ length: 8 }, (_, i) => ({
    id: `ban${i}`, sequenceNumber: i < 2 ? i + 1 : i + 2, type: i === 5 ? 'pick' : 'ban',
    drafter: { id: i % 2 ? 'b' : 'a' }, draftable: { name: i === 1 ? 'unknown' : `ban${i}` },
  }));
  const finalBans = buildGame({ ...game, draftActions: withSkippedAndUndone }, meta, convert).teams.flatMap((team) => team.bans);
  assert.equal(finalBans.filter((ban) => ban.firstRotation).length, 4);
  assert.equal(finalBans.find((ban) => ban.championId === 'ban6')?.firstRotation, false);
  const roster = Array.from({ length: 5 }, (_, i) => ({
    game_number: '1', player_id: `p${i}`, character_id: `c${i}`, character_name: `c${i}`, participation_status: 'active',
  }));
  const resolve = (_id: string, name: string) => name || undefined;
  const feed = ['f0', 'f1', 'f2', 'f3', 'f4'];
  const rosterResult = buildRosterPicks([...roster, roster[0], { ...roster[0], participation_status: 'inactive' }], 1, resolve);
  assert.equal(rosterResult.complete, true);
  assert.equal(rosterResult.duplicates, 1);
  assert.deepEqual(choosePicks(rosterResult, feed), roster.map((row) => row.character_name));
  for (const rows of [roster.slice(0, 4), [...roster, { ...roster[0], character_name: 'different' }],
    [...roster, { ...roster[0], participation_status: 'unknown' }],
    roster.map((row, i) => i ? row : { ...row, character_name: '' }),
    roster.map((row, i) => i ? row : { ...row, game_number: '2' }),
    roster.map((row, i) => i === 1 ? { ...row, character_name: 'c0' } : row)]) {
    const incomplete = buildRosterPicks(rows, 1, resolve);
    assert.equal(incomplete.complete, false);
    assert.deepEqual(choosePicks(incomplete, feed), feed);
  }
  const drafters = ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'b', 'a', 'a', 'b', 'b', 'a', 'b', 'a', 'b', 'a', 'a', 'b'];
  const fullActions: DraftAction[] = Array.from({ length: 20 }, (_, i) => ({
    id: `action${i}`, sequenceNumber: i + 1, type: i < 6 || (i >= 12 && i < 16) ? 'ban' : 'pick',
    drafter: { id: drafters[i] }, draftable: { name: `champion${i}` },
  }));
  const fullGame = { ...game, finished: true, draftActions: fullActions };
  const completeGame = buildGame(fullGame, meta, convert);
  assert.ok(completeGame.teams.every((team) => team.picksComplete && team.bansComplete));
  assert.equal(completeGame.teams.flatMap((team) => team.bans).filter((ban) => ban.firstRotation).length, 6);
  assert.equal(completeGame.teams.flatMap((team) => team.bans).filter((ban) => !ban.firstRotation).length, 4);
  const normalSamples = aggregateTendencies([{ id: 'normal-bans', date: '', games: [completeGame], complete: true }]);
  assert.ok(normalSamples.teams.every((team) => team.banGameCount === 1 && Object.values(team.champions).reduce((sum, stats) => sum + stats.firstRotationBans, 0) === 3));
  const missingBan = buildGame({ ...fullGame, draftActions: fullActions.map((action, i) => i === 0 ? { ...action, draftable: { name: 'unknown' } } : action) }, meta, convert);
  assert.equal(missingBan.teams[0].bansComplete, false);
  assert.equal(missingBan.teams[0].picksComplete, true);
  assert.equal(missingBan.teams[1].bansComplete, false);
  assert.equal(missingBan.teams[1].picksComplete, true);
  for (const missing of [0, 1, 12, 13]) {
    const partialOpponent = buildGame({ ...fullGame, draftActions: fullActions.filter((_, i) => i !== missing) }, meta, convert);
    assert.ok(partialOpponent.teams.every((team) => !team.bansComplete && team.picksComplete));
    const aggregated = aggregateTendencies([{ id: 'partial-bans', date: '', games: [partialOpponent], complete: true }]);
    assert.ok(aggregated.teams.every((team) => team.banGameCount === 0 && team.pickGameCount === 1));
  }
  const missingPick = buildGame({ ...fullGame, draftActions: fullActions.slice(0, -1) }, meta, convert);
  assert.equal(missingPick.teams[1].picksComplete, false);
  assert.equal(missingPick.teams[1].bansComplete, true);
  const duplicateBan = buildGame({ ...fullGame, draftActions: fullActions.map((action, i) => i === 2 ? { ...action, draftable: fullActions[0].draftable } : action) }, meta, convert);
  assert.equal(duplicateBan.teams[0].bansComplete, false);
  assert.equal(duplicateBan.teams[1].bansComplete, false);
  const duplicateOpposingBan = buildGame({ ...fullGame, draftActions: fullActions.map((action, i) => i === 1 ? { ...action, draftable: fullActions[0].draftable } : action) }, meta, convert);
  assert.ok(duplicateOpposingBan.teams.every((team) => !team.bansComplete && team.picksComplete));
  const misplacedBan = buildGame({ ...fullGame, draftActions: fullActions.map((action, i) => i === 5 || i === 6 ? { ...action, sequenceNumber: i === 5 ? 7 : 6 } : action) }, meta, convert);
  assert.ok(misplacedBan.teams.every((team) => !team.bansComplete && team.picksComplete));
  const bansBeforePicks = [...fullActions.filter((action) => action.type === 'ban'), ...fullActions.filter((action) => action.type === 'pick')]
    .map((action, i) => ({ ...action, sequenceNumber: i + 1 }));
  assert.ok(buildGame({ ...fullGame, draftActions: bansBeforePicks }, meta, convert).teams.every((team) => !team.bansComplete && team.picksComplete));
  const unbalancedRotation = buildGame({ ...fullGame, draftActions: fullActions.map((action, i) => i === 5 || i === 13 ? { ...action, drafter: fullActions[i === 5 ? 13 : 5].drafter } : action) }, meta, convert);
  assert.ok(unbalancedRotation.teams.every((team) => !team.bansComplete && team.picksComplete));
  const duplicatePick = buildGame({ ...fullGame, draftActions: fullActions.map((action, i) => i === 10 ? { ...action, draftable: fullActions[6].draftable } : action) }, meta, convert);
  assert.equal(duplicatePick.teams[0].picksComplete, false);
  assert.equal(applyPicks(duplicatePick.teams[0], buildRosterPicks(roster.slice(0, 4), 1, resolve)).feedComplete, false);
  assert.equal(duplicatePick.teams[0].picksComplete, false);
  applyPicks(missingPick.teams[1], rosterResult);
  assert.equal(missingPick.teams[1].picksComplete, true);
  applyPicks(completeGame.teams[0], buildRosterPicks(roster.slice(0, 4), 1, resolve));
  assert.equal(completeGame.teams[0].picksComplete, true);
  assert.equal(applyPicks(completeGame.teams[1], rosterResult).disagrees, true);

  const indexRow = { series_id: 'series', scheduled_start: '2026-01-01' };
  const metadata = (id: string, number: number): Row => ({ ...meta, game_id: id, game_number: String(number), session_valid: 'true', finished: 'true' });
  const feedGame = (id: string, number: number): FeedGame => ({ ...fullGame, id, sequenceNumber: number });
  const rows = [metadata('g1', 1), metadata('g2', 2), metadata('g3', 3)];
  const feeds = [feedGame('g1', 1), feedGame('g2', 2), feedGame('g3', 3)];
  const sessionResult = (metadataRows: Row[], feedGames: FeedGame[], ended = true) => buildSession(indexRow, 1,
    { id: 'series', valid: true, games: feedGames }, ended, metadataRows, (item, row) => buildGame(item, row, convert))!;
  assert.equal(sessionResult(rows, feeds).complete, true);
  for (const result of [
    sessionResult(rows, feeds.slice(0, 2)),
    sessionResult(rows.slice(0, 2), feeds),
    sessionResult(rows, feeds.map((item, i) => i === 1 ? { ...item, finished: false } : item)),
    sessionResult(rows.map((row, i) => i === 1 ? { ...row, finished: 'false' } : row), feeds),
    sessionResult(rows.map((row, i) => i === 1 ? { ...row, session_valid: 'false' } : row), feeds),
    sessionResult(rows, feeds, false),
    sessionResult(rows.slice(1), feeds.slice(1)),
    sessionResult([rows[0], rows[2]], [feeds[0], feeds[2]]),
    sessionResult(rows, feeds.map((item, i) => i === 1 ? { ...item, teams: [{ id: 'a' }, { id: 'x' }] } : item)),
    sessionResult(rows, feeds.map((item, i) => i === 1 ? { ...item, sequenceNumber: 4 } : item)),
  ]) {
    assert.equal(result.complete, false);
    assert.ok(result.games.length > 0);
  }
  for (const result of [
    sessionResult(rows, [...feeds, feeds[1]]),
    sessionResult(rows, [...feeds, feedGame('g2', 4)]),
    sessionResult(rows, [...feeds, feedGame('extra', 2)]),
    sessionResult([...rows, rows[1]], feeds),
    sessionResult([...rows, metadata('g2', 4)], feeds),
    sessionResult([...rows, metadata('extra', 2)], feeds),
  ]) {
    assert.equal(result.complete, false);
    assert.deepEqual(result.games.map((item) => item.id), ['g1', 'g3']);
  }
  assert.equal(buildSession(indexRow, 1, undefined, true, rows, (item, row) => buildGame(item, row, convert)), undefined);
  assert.equal(buildSession(indexRow, 1, { id: 'series', valid: false, games: feeds }, true, rows, (item, row) => buildGame(item, row, convert)), undefined);
  assert.throws(() => buildSession(indexRow, 1, { id: 'other', valid: true, games: feeds }, true, rows, (item, row) => buildGame(item, row, convert)), /Final series ID mismatch/);
  const secondActions = fullActions.map((action) => ({ ...action, draftable: { name: `${action.draftable!.name}-game2` } }));
  const secondGame = { ...feeds[1], draftActions: secondActions };
  const intact = sessionResult(rows.slice(0, 2), [feeds[0], secondGame]);
  assert.equal(aggregateTendencies([intact]).teams.find((team) => team.id === 'a')?.fearless.seriesCount, 1);
  const partial = sessionResult(rows.slice(0, 2), [feeds[0]]);
  const partialTeam = aggregateTendencies([partial]).teams.find((team) => team.id === 'a')!;
  assert.equal(partialTeam.gameCount, 1);
  assert.equal(partialTeam.fearless.seriesCount, 0);
  const secondMissingPick = buildGame({ ...secondGame, draftActions: secondActions.filter((_, i) => i !== 10) }, rows[1], convert);
  const samples = aggregateTendencies([{ ...intact, games: [missingBan, secondMissingPick] }]).teams.find((team) => team.id === 'a')!;
  assert.equal(samples.pickGameCount, 1);
  assert.equal(samples.banGameCount, 1);
  console.log('GRID importer self-test passed.');
}

async function main() {
  const [index, games, rosters, teams, characters, championText] = await Promise.all([
    csv('lol/series.csv'), csv('meta/games.csv'), csv('meta/rosters.csv'), csv('meta/teams.csv'),
    csv('meta/characters.csv'), readFile('src/champions.json', 'utf8'),
  ]);
  const champions: { id: string; name: string }[] = JSON.parse(championText).champions;
  const names = new Map<string, string | null>();
  for (const champion of champions) {
    for (const name of [champion.id, champion.name]) {
      const normalized = normalize(name);
      if (names.has(normalized) && names.get(normalized) !== champion.id) names.set(normalized, null);
      else names.set(normalized, champion.id);
    }
  }
  const characterNames = new Map(characters.filter((row) => row.title === 'lol').map((row) => [row.character_id, row.name]));
  const gameRows = new Map<string, Row>();
  const sessionRows = new Map<string, Row[]>();
  const eligibleSeries = new Set<string>();
  for (const row of games) {
    if (row.title !== 'lol') continue;
    const sessionKey = key(row.series_id, row.session, '');
    const group = sessionRows.get(sessionKey) ?? [];
    group.push(row);
    sessionRows.set(sessionKey, group);
    if (row.session_valid.toLowerCase() !== 'true' || row.finished.toLowerCase() !== 'true') continue;
    const gameKey = key(row.series_id, row.session, row.game_id);
    if (!gameRows.has(gameKey)) gameRows.set(gameKey, row);
    eligibleSeries.add(row.series_id);
  }
  const teamNames = new Map<string, string>();
  for (const row of teams) {
    if (row.title !== 'lol' || !row.team_id || !row.name) continue;
    if (teamNames.has(row.team_id) && teamNames.get(row.team_id) !== row.name) throw new Error(`Conflicting team metadata: ${row.team_id}`);
    teamNames.set(row.team_id, row.name);
  }
  const rosterRows = new Map<string, Row[]>();
  let rejectedRosterTeams = 0;
  for (const row of rosters) {
    if (row.title !== 'lol') continue;
    const gameKey = key(row.series_id, row.session, row.game_id);
    const game = gameRows.get(gameKey);
    if (!game) continue;
    if (row.team_id !== game.team1_id && row.team_id !== game.team2_id) { rejectedRosterTeams++; continue; }
    const rosterKey = `${gameKey}\0${row.team_id}`;
    const group = rosterRows.get(rosterKey) ?? [];
    group.push(row);
    rosterRows.set(rosterKey, group);
  }

  const unmatched = { roster: new Map<string, number>(), feed: new Map<string, number>() };
  const series: SourceSeries[] = [];
  let incompleteGames = 0;
  let incompleteBanGames = 0;
  let incompleteSeries = 0;
  let missingSnapshots = 0;
  let missingStarts = 0;
  let matchedGames = 0;
  let processedFeeds = 0;
  let rosterComplete = 0;
  let fallbackComplete = 0;
  let fallbackIncomplete = 0;
  let comparable = 0;
  let disagreements = 0;
  let duplicateRows = 0;
  let conflictingRows = 0;
  let inactiveRows = 0;
  let missingTeamNames = 0;
  const seenIndex = new Set<string>();

  function championId(id: string, providedName: string, source: 'roster' | 'feed'): string | undefined {
    const name = characterNames.get(id) || providedName || '';
    const mapped = names.get(normalize(name));
    if (!mapped) unmatched[source].set(name || '(missing name)', (unmatched[source].get(name || '(missing name)') ?? 0) + 1);
    return mapped || undefined;
  }

  function collectSession(indexRow: Row, session: number, final: FeedState | undefined, ended: boolean, started: boolean) {
    if (!final || !ended) missingSnapshots++;
    let picksDisagree = false;
    const source = buildSession(indexRow, session, final, ended && started, sessionRows.get(key(indexRow.series_id, session, '')) ?? [], (game, meta) => {
      const sourceGame = buildGame(game, meta, (action) => championId(action.draftable?.id ?? '', action.draftable?.name ?? '', 'feed'), teamNames);
      for (const team of sourceGame.teams) {
        if (!teamNames.has(team.id)) missingTeamNames++;
        const roster = buildRosterPicks(rosterRows.get(`${key(indexRow.series_id, session, game.id)}\0${team.id}`) ?? [], sourceGame.number,
          (id, name) => championId(id, name, 'roster'));
        duplicateRows += roster.duplicates;
        conflictingRows += roster.conflicts;
        inactiveRows += roster.inactive;
        const { feedComplete, disagrees } = applyPicks(team, roster);
        if (roster.complete) {
          rosterComplete++;
          if (feedComplete) {
            comparable++;
            if (disagrees) { disagreements++; picksDisagree = true; }
          }
        } else if (feedComplete) fallbackComplete++;
        else fallbackIncomplete++;
      }
      if (sourceGame.teams.some((team) => !team.picksComplete)) incompleteGames++;
      if (sourceGame.teams.some((team) => !team.bansComplete)) incompleteBanGames++;
      matchedGames++;
      return sourceGame;
    });
    if (source?.games.length) {
      if (picksDisagree) source.complete = false;
      if (!source.complete) incompleteSeries++;
      series.push(source);
    }
  }

  for (const row of index) {
    if (!row.series_id || seenIndex.has(row.series_id)) throw new Error(`Missing or duplicate series index ID: ${row.series_id}`);
    seenIndex.add(row.series_id);
    if (!eligibleSeries.has(row.series_id)) continue;
    const path = resolve(root, row.file);
    const relativePath = relative(root, path);
    if (!row.file || relativePath.startsWith('..') || isAbsolute(relativePath)) throw new Error('Indexed feed path escapes data directory');
    const input = createReadStream(path);
    const decoder = createZstdDecompress();
    input.on('error', (error) => decoder.destroy(error));
    input.pipe(decoder);
    const lines = createInterface({ input: decoder, crlfDelay: Infinity });
    let session = 0;
    let previousSequence = 0;
    let final: FeedState | undefined;
    let ended = false;
    let started = false;
    try {
      for await (const line of lines) {
        if (!line.trim()) continue;
        const envelope: Envelope = JSON.parse(line);
        if (envelope.seriesId !== row.series_id) throw new Error(`Envelope series ID mismatch in ${row.file}`);
        for (const event of envelope.events) {
          if (!session && event.type !== 'grid-started-feed') { session = 1; missingStarts++; }
          if (event.type === 'grid-started-feed') {
            if (session) collectSession(row, session, final, ended, started);
            session++; previousSequence = 0; final = undefined; ended = false; started = true;
          }
          if (event.includesFullState && event.seriesState) final = event.seriesState;
          if (event.type === 'grid-ended-feed') ended = true;
        }
        if (!Number.isInteger(envelope.sequenceNumber) || envelope.sequenceNumber <= previousSequence) throw new Error(`Invalid sequence in ${row.file}`);
        previousSequence = envelope.sequenceNumber;
      }
      if (session) collectSession(row, session, final, ended, started);
      else throw new Error(`Empty feed: ${row.file}`);
    } finally {
      lines.close();
      input.destroy();
      decoder.destroy();
    }
    processedFeeds++;
    if (processedFeeds % 100 === 0) console.log(`Processed ${processedFeeds}/${eligibleSeries.size} indexed feeds.`);
  }
  const result = aggregateTendencies(series);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(result)}\n`, 'utf8');
  console.log(`Teams: ${result.teams.length}; series: ${result.seriesCount}; games: ${result.gameCount}.`);
  console.log(`Finished valid metadata games matched: ${matchedGames}/${gameRows.size}; games with incomplete mapped picks: ${incompleteGames}; games with incomplete mapped bans: ${incompleteBanGames}; incomplete feed sessions: ${missingSnapshots}.`);
  console.log(`Included series with incomplete or inconsistent game coverage: ${incompleteSeries}.`);
  console.log(`Feeds without an initial start marker (assumed session 1): ${missingStarts}.`);
  console.log(`Team-games: roster complete ${rosterComplete}; feed fallback complete ${fallbackComplete}, incomplete ${fallbackIncomplete}; comparable roster/feed ${comparable}, disagreements ${disagreements}.`);
  console.log(`Roster rows: duplicate ${duplicateRows}, conflicting ${conflictingRows}, inactive ${inactiveRows}, unexpected-team ${rejectedRosterTeams}; team-games without current metadata name ${missingTeamNames}.`);
  for (const source of ['roster', 'feed'] as const) {
    const entries = [...unmatched[source]].sort(([a], [b]) => a.localeCompare(b));
    console.log(`Unmatched ${source} champion names: ${entries.length ? entries.map(([name, count]) => `${name} (${count})`).join(', ') : 'none'}.`);
  }
}

if (process.argv.includes('--self-test')) selfTest();
else main().catch((error: unknown) => {
  console.error('GRID import failed:', error);
  process.exitCode = 1;
});