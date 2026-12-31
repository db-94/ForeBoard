import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';

import { call, newGroup, pg, setUpDatabase } from './support';

before(setUpDatabase);

const holes = Array.from({ length: 9 }, (_, i) => ({ number: i + 1, par: 4, strokeIndex: i + 1, yards: 350 }));

/** A group with an owner, a joined member, a guest and a nine-hole tee. */
async function club() {
  const owner = randomUUID();
  const friend = randomUUID();
  const groupId = await newGroup(owner);
  const invite = await call('POST /groups/{groupId}/invites', owner, undefined, { groupId });
  await call('POST /invites/accept', friend, { token: invite.body.token, displayName: 'Friend' });
  const at = (sub: string, method: string, path: string, body?: unknown, ids: Record<string, string> = {}) =>
    call(`${method} /groups/{groupId}${path}`, sub, body, { groupId, ...ids });

  const guestId = randomUUID();
  await at(owner, 'POST', '/guests', { id: guestId, displayName: 'Guest' });
  const courseId = randomUUID();
  const teeId = randomUUID();
  await at(owner, 'POST', '/courses', { id: courseId, name: 'Home' });
  const tee = { id: teeId, name: 'White', courseRating: 36, slopeRating: 113, holes };
  assert.equal((await at(owner, 'POST', '/courses/{courseId}/tees', tee, { courseId })).status, 201);

  const group = (await at(owner, 'GET', '')).body;
  const player = (name: string) => group.players.find((p: { displayName: string }) => p.displayName === name).id;
  const ids = { owner: player('Owner'), friend: player('Friend'), guest: guestId };

  async function round(players: object[], extra: object = {}) {
    const id = randomUUID();
    const body = { id, teeId, playDate: '2027-01-02', format: 'stroke', players, ...extra };
    const response = await at(owner, 'POST', '/rounds', body);
    return { id, ...response };
  }
  const score = (sub: string, roundId: string, playerId: string, strokes: number[], recordedAt = '2026-01-02T10:00:00Z') =>
    at(
      sub,
      'POST',
      '/rounds/{roundId}/scores',
      { scores: strokes.map((s, i) => ({ playerId, holeNumber: i + 1, strokes: s, recordedAt })) },
      { roundId },
    );
  const board = async (roundId: string) =>
    (await at(owner, 'GET', '/rounds/{roundId}/leaderboard', undefined, { roundId })).body;

  return { owner, friend, groupId, courseId, at, ids, round, score, board };
}

const nine = (strokes: number) => Array<number>(9).fill(strokes);

test('suggestions are voted on, and a vote can change', async () => {
  const c = await club();
  const id = randomUUID();
  await c.at(c.owner, 'POST', '/suggestions', { id, courseId: c.courseId, playDate: '2027-02-06' });
  const ids = { suggestionId: id };
  await c.at(c.friend, 'PUT', '/suggestions/{suggestionId}/vote', { response: 'no' }, ids);
  await c.at(c.friend, 'PUT', '/suggestions/{suggestionId}/vote', { response: 'yes' }, ids);
  const [suggestion] = (await c.at(c.friend, 'GET', '/suggestions')).body.suggestions;
  assert.deepEqual([suggestion.votes, suggestion.myVote, suggestion.playDate], [{ yes: ['Friend'], maybe: [], no: [] }, 'yes', '2027-02-06']);
});

test('a suggestion is removed by whoever made it or an admin', async () => {
  const c = await club();
  const suggest = async (sub: string) => {
    const id = randomUUID();
    await c.at(sub, 'POST', '/suggestions', { id, playDate: '2027-02-06' });
    await c.at(c.friend, 'PUT', '/suggestions/{suggestionId}/vote', { response: 'yes' }, { suggestionId: id });
    return { suggestionId: id };
  };
  const remove = async (sub: string, ids: Record<string, string>) =>
    (await c.at(sub, 'DELETE', '/suggestions/{suggestionId}', undefined, ids)).status;
  const byOwner = await suggest(c.owner);
  const list = (await c.at(c.friend, 'GET', '/suggestions')).body.suggestions;
  assert.equal(list[0].canRemove, false);
  assert.equal(await remove(c.friend, byOwner), 403);
  assert.equal(await remove(c.owner, byOwner), 204);
  assert.equal(await remove(c.friend, await suggest(c.friend)), 204);
  assert.equal(await remove(c.owner, await suggest(c.friend)), 204);
  assert.equal((await c.at(c.owner, 'GET', '/suggestions')).body.suggestions.length, 0);
});

test('offline scores sync in any order and the latest wins', async () => {
  const c = await club();
  const { id } = await c.round([{ playerId: c.ids.owner }]);
  const later = await c.score(c.owner, id, c.ids.owner, [5], '2026-01-02T11:00:00Z');
  assert.deepEqual(later.body, { saved: 1, ignored: 0 });
  const older = await c.score(c.owner, id, c.ids.owner, [9], '2026-01-02T10:00:00Z');
  assert.deepEqual(older.body, { saved: 0, ignored: 1 });
  assert.equal((await c.board(id)).players[0].net, 5);
});

test('only people in the round, its creator or an admin can score it', async () => {
  const c = await club();
  const { id } = await c.round([{ playerId: c.ids.owner }, { playerId: c.ids.guest }]);
  assert.equal((await c.score(c.friend, id, c.ids.guest, [4])).status, 403);
  assert.equal((await c.score(c.owner, id, c.ids.guest, [4])).status, 200);
  assert.equal((await c.score(c.owner, id, c.ids.friend, [4])).status, 400);
  assert.equal((await c.score('outsider', id, c.ids.guest, [4])).status, 404);
});

test('a round says who is asking and whether they can score it', async () => {
  const c = await club();
  const view = async (sub: string, roundId: string) => {
    const { body } = await c.at(sub, 'GET', '/rounds/{roundId}', undefined, { roundId });
    assert.equal(body.createdBy, undefined);
    return [body.courseName, body.teeName, body.myPlayerId, body.canScore];
  };
  const solo = await c.round([{ playerId: c.ids.guest }]);
  assert.deepEqual(await view(c.owner, solo.id), ['Home', 'White', null, true]);
  assert.deepEqual(await view(c.friend, solo.id), ['Home', 'White', null, false]);
  const shared = await c.round([{ playerId: c.ids.friend }, { playerId: c.ids.guest }]);
  assert.deepEqual(await view(c.friend, shared.id), ['Home', 'White', c.ids.friend, true]);
});

test('a removed tee takes no new rounds, and its old rounds stay', async () => {
  const c = await club();
  const played = await c.round([{ playerId: c.ids.owner }]);
  const { courseId } = c;
  const [tee] = (await c.at(c.owner, 'GET', '/courses/{courseId}', undefined, { courseId })).body.tees;
  const ids = { courseId, teeId: tee.id };
  assert.equal((await c.at(c.friend, 'DELETE', '/courses/{courseId}/tees/{teeId}', undefined, ids)).status, 204);
  assert.deepEqual((await c.at(c.owner, 'GET', '/courses/{courseId}', undefined, { courseId })).body.tees, []);
  assert.equal((await c.round([{ playerId: c.ids.owner }])).status, 404);
  assert.equal((await c.score(c.owner, played.id, c.ids.owner, nine(4))).status, 200);
  assert.equal((await c.board(played.id)).players[0].toPar, 0);
  assert.equal((await c.at(c.owner, 'GET', '/rounds')).body.rounds[0].teeName, 'White');
});

test('net scoring uses the handicap at the time of the round', async () => {
  const c = await club();
  await call('PATCH /me', c.owner, { handicapIndex: 18 });
  assert.deepEqual((await call('GET /me', c.owner)).body, { displayName: 'Owner', handicapIndex: 18 });
  assert.equal((await c.round([{ playerId: c.ids.friend }], { useHandicap: true })).status, 400);
  const { id } = await c.round([{ playerId: c.ids.owner }], { useHandicap: true });
  await c.score(c.owner, id, c.ids.owner, nine(5));
  await call('PATCH /me', c.owner, { handicapIndex: 0 });
  assert.equal((await c.board(id)).players[0].toPar, 0);
});

test('best ball ranks pairs on their better score each hole', async () => {
  const c = await club();
  const fourth = randomUUID();
  await c.at(c.owner, 'POST', '/guests', { id: fourth, displayName: 'Fourth' });
  const teams = [c.ids.owner, c.ids.friend, c.ids.guest, fourth].map((playerId, i) => ({
    playerId,
    teamNumber: i < 2 ? 1 : 2,
  }));
  assert.equal((await c.round(teams.slice(0, 3), { bestBall: true })).status, 400);
  const { id } = await c.round(teams, { bestBall: true });
  await c.score(c.owner, id, c.ids.owner, [3, 6]);
  await c.score(c.owner, id, c.ids.friend, [6, 3]);
  await c.score(c.owner, id, c.ids.guest, [4, 4]);
  await c.score(c.owner, id, fourth, [4, 4]);
  const { teams: table } = await c.board(id);
  assert.deepEqual(table.map((t: { teamNumber: number; toPar: number }) => [t.teamNumber, t.toPar]), [[1, -2], [2, 0]]);
});

test('a voted rule is settled by the set creator, who breaks ties', async () => {
  const c = await club();
  const setId = randomUUID();
  await c.at(c.owner, 'POST', '/sets', { id: setId, name: 'Trip', decidedBy: 'vote' });
  const ids = { setId };
  await c.at(c.owner, 'PUT', '/sets/{setId}/vote', { scoringRule: 'total' }, ids);
  await c.at(c.friend, 'PUT', '/sets/{setId}/vote', { scoringRule: 'best_n', bestN: 1 }, ids);
  assert.equal((await c.at(c.friend, 'PUT', '/sets/{setId}/rule', {}, ids)).status, 403);
  assert.equal((await c.at(c.owner, 'PUT', '/sets/{setId}/rule', {}, ids)).status, 409);
  const settled = await c.at(c.owner, 'PUT', '/sets/{setId}/rule', { scoringRule: 'best_n', bestN: 1 }, ids);
  assert.deepEqual(settled.body, { scoringRule: 'best_n', bestN: 1 });

  const day1 = await c.round([{ playerId: c.ids.owner }, { playerId: c.ids.friend }], { setId });
  const day2 = await c.round([{ playerId: c.ids.owner }, { playerId: c.ids.friend }], { setId });
  await c.score(c.owner, day1.id, c.ids.owner, nine(6));
  await c.score(c.owner, day2.id, c.ids.owner, nine(4));
  await c.score(c.owner, day1.id, c.ids.friend, nine(5));
  const board = (await c.at(c.owner, 'GET', '/sets/{setId}/leaderboard', undefined, ids)).body;
  assert.deepEqual(board.players.map((p: { displayName: string; toPar: number }) => [p.displayName, p.toPar]), [['Owner', 0], ['Friend', 9]]);
  assert.equal((await c.round([{ playerId: c.ids.owner }], { setId, format: 'stableford' })).status, 400);
});

test('leaving erases solo rounds and renames the player in shared ones', async () => {
  const c = await club();
  const solo = await c.round([{ playerId: c.ids.owner }]);
  const shared = await c.round([{ playerId: c.ids.owner }, { playerId: c.ids.friend }]);
  await c.score(c.owner, solo.id, c.ids.owner, [4]);
  await c.score(c.owner, shared.id, c.ids.owner, [4]);
  assert.equal((await c.at(c.owner, 'DELETE', '/membership')).status, 204);

  assert.equal((await c.at(c.friend, 'GET', '/rounds')).body.rounds.length, 1);
  const round = (await c.at(c.friend, 'GET', '/rounds/{roundId}', undefined, { roundId: shared.id })).body;
  const gone = round.players.find((p: { playerId: string }) => p.playerId === c.ids.owner);
  assert.match(gone.displayName, /^Golfer \d{4}$/);
  assert.equal(round.scores.length, 1);
  // The remaining member takes over as admin.
  assert.equal((await c.at(c.friend, 'POST', '/invites')).status, 201);
  assert.equal((await c.at(c.owner, 'GET', '')).status, 404);
});

test('deleting an account removes the personal details', async () => {
  const c = await club();
  assert.equal((await call('DELETE /me', c.friend)).status, 204);
  assert.equal((await call('DELETE /me', c.friend)).status, 204);
  assert.deepEqual((await call('GET /groups', c.friend)).body.groups, []);
  const { rows } = await pg.query('SELECT 1 FROM users WHERE cognito_sub = $1', [c.friend]);
  assert.equal(rows.length, 0);
});

for (const [scoringRule, key, expected] of [
  ['total_strokes', 'strokes', [['Owner', 90], ['Friend', 99]]],
  ['total', 'toPar', [['Owner', 18], ['Friend', 27]]],
  ['place_points', 'placePoints', [['Friend', 3], ['Owner', 3]]],
] as const) {
  test(`a set can be decided by ${scoringRule}`, async () => {
    const c = await club();
    const setId = randomUUID();
    await c.at(c.owner, 'POST', '/sets', { id: setId, name: 'Trip', decidedBy: 'creator', scoringRule });
    const players = [{ playerId: c.ids.owner }, { playerId: c.ids.friend }];
    // Owner wins day one by a lot; Friend wins day two by a little.
    for (const [owner, friend] of [[4, 6], [6, 5]]) {
      const { id } = await c.round(players, { setId });
      await c.score(c.owner, id, c.ids.owner, nine(owner));
      await c.score(c.owner, id, c.ids.friend, nine(friend));
    }
    const board = (await c.at(c.owner, 'GET', '/sets/{setId}/leaderboard', undefined, { setId })).body;
    const actual = board.players.map((p: Record<string, unknown>) => [p.displayName, p[key]]);
    assert.deepEqual(actual, expected);
  });
}
