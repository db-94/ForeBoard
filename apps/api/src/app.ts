import { SCORING_RULES } from '@foreboard/shared';
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { z } from 'zod';

import * as courses from './courses';
import type { Db } from './db';
import { ApiError } from './errors';
import * as groups from './groups';
import * as boards from './leaderboards';
import * as planning from './planning';
import * as players from './players';
import * as rounds from './rounds';

const text = (max: number) => z.string().trim().min(1).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const uuid = z.uuid();
const handicapIndex = z.number().min(-10).max(54).multipleOf(0.1).nullable();
const profile = z.object({ displayName: text(50).optional(), handicapIndex: handicapIndex.optional() });

const rule = z.object({
  scoringRule: z.enum(SCORING_RULES),
  bestN: int(1, 50).optional(),
});
const bestNMatches = (r: { scoringRule?: string; bestN?: number }) => (r.scoringRule === 'best_n') === (r.bestN !== undefined);
const bestNMessage = 'bestN goes with the best_n rule, and only with it';

const hole = z.object({
  number: int(1, 18),
  par: int(3, 6),
  strokeIndex: int(1, 18).optional(),
  yards: int(1, 1000).optional(),
});
const unique = (values: unknown[]) => new Set(values).size === values.length;

const schemas = {
  group: z.object({ id: uuid, name: text(80), displayName: text(50) }),
  acceptance: z.object({ token: text(100), displayName: text(50) }),
  guest: z.object({ id: uuid, displayName: text(50), handicapIndex: handicapIndex.optional() }),
  profile,
  course: z.object({ id: uuid, name: text(100), location: text(200).optional() }),
  tee: z.object({
    id: uuid,
    name: text(50),
    courseRating: z.number().min(20).max(90).optional(),
    slopeRating: int(55, 155).optional(),
    holes: z
      .array(hole)
      .refine((h) => h.length === 9 || h.length === 18, 'A tee has 9 or 18 holes')
      .refine((h) => h.every((x) => x.number <= h.length) && unique(h.map((x) => x.number)), 'Number the holes from 1')
      .refine((h) => unique(h.flatMap((x) => x.strokeIndex ?? [])), 'Stroke indexes must differ'),
  }),
  suggestion: z
    .object({ id: uuid, setId: uuid.optional(), courseId: uuid.optional(), playDate: z.iso.date().optional() })
    .refine((s) => s.courseId || s.playDate, 'Suggest a course, a date or both'),
  response: z.object({ response: z.enum(['yes', 'maybe', 'no']) }),
  set: z
    .object({
      id: uuid,
      name: text(80),
      decidedBy: z.enum(['creator', 'vote']),
      scoringRule: rule.shape.scoringRule.optional(),
      bestN: rule.shape.bestN,
    })
    .refine((s) => s.decidedBy === 'creator' || !s.scoringRule, 'A voted set starts without a rule')
    .refine(bestNMatches, bestNMessage),
  rule: rule.refine(bestNMatches, bestNMessage),
  settle: rule.partial().refine(bestNMatches, bestNMessage),
  round: z.object({
    id: uuid,
    setId: uuid.optional(),
    teeId: uuid,
    playDate: z.iso.date(),
    format: z.enum(['stroke', 'stableford']),
    useHandicap: z.boolean().default(false),
    bestBall: z.boolean().default(false),
    players: z
      .array(z.object({ playerId: uuid, teamNumber: int(1, 50).optional() }))
      .min(1)
      .max(60)
      .refine((p) => unique(p.map((x) => x.playerId)), 'A player is listed twice'),
  }),
  scores: z.object({
    scores: z
      .array(
        z.object({
          playerId: uuid,
          holeNumber: int(1, 18),
          strokes: int(1, 30).nullable(),
          recordedAt: z.iso.datetime({ offset: true }),
        }),
      )
      .min(1)
      .max(200), // the app sends longer backlogs in several batches
  }),
};

interface Request {
  db: Db;
  sub: string;
  /** A path parameter that must be an ID. */
  id: (name: string) => string;
  body: <T>(schema: z.ZodType<T>) => T;
}

type Reply = [status: number, body?: unknown];

const ok = (body: unknown): Reply => [200, body];
const done: Reply = [204];
const created = (result: { created: boolean; id: string }): Reply => [result.created ? 201 : 200, { id: result.id }];

const G = '/groups/{groupId}';

/** Every signed-in route. CDK reads the keys, so a route only needs adding here. */
export const routes: Record<string, (request: Request) => Promise<Reply>> = {
  'GET /me': async ({ db, sub }) => ok(await players.getMe(db, sub)),
  'PATCH /me': async ({ db, sub, body }) => (await players.updateMe(db, sub, body(schemas.profile)), done),
  'DELETE /me': async ({ db, sub }) => (await players.deleteAccount(db, sub), done),

  'GET /groups': async ({ db, sub }) => ok({ groups: await groups.listGroups(db, sub) }),
  'POST /groups': async ({ db, sub, body }) => created(await groups.createGroup(db, sub, body(schemas.group))),
  [`GET ${G}`]: async ({ db, sub, id }) => ok(await groups.getGroup(db, sub, id('groupId'))),
  [`POST ${G}/invites`]: async ({ db, sub, id }) => [201, await groups.createInvite(db, sub, id('groupId'))],
  [`DELETE ${G}/invites/{inviteId}`]: async ({ db, sub, id }) =>
    (await groups.revokeInvite(db, sub, id('groupId'), id('inviteId')), done),
  'POST /invites/accept': async ({ db, sub, body }) =>
    ok(await groups.acceptInvite(db, sub, body(schemas.acceptance))),
  [`DELETE ${G}/membership`]: async ({ db, sub, id }) => (await players.leaveGroup(db, sub, id('groupId')), done),

  [`POST ${G}/guests`]: async ({ db, sub, id, body }) =>
    created(await players.addGuest(db, sub, id('groupId'), body(schemas.guest))),
  [`PATCH ${G}/guests/{playerId}`]: async ({ db, sub, id, body }) =>
    (await players.updateGuest(db, sub, id('groupId'), id('playerId'), body(schemas.profile)), done),
  [`DELETE ${G}/guests/{playerId}`]: async ({ db, sub, id }) =>
    (await players.removeGuest(db, sub, id('groupId'), id('playerId')), done),

  [`GET ${G}/courses`]: async ({ db, sub, id }) =>
    ok({ courses: await courses.listCourses(db, sub, id('groupId')) }),
  [`POST ${G}/courses`]: async ({ db, sub, id, body }) =>
    created(await courses.createCourse(db, sub, id('groupId'), body(schemas.course))),
  [`GET ${G}/courses/{courseId}`]: async ({ db, sub, id }) =>
    ok(await courses.getCourse(db, sub, id('groupId'), id('courseId'))),
  [`POST ${G}/courses/{courseId}/tees`]: async ({ db, sub, id, body }) =>
    created(await courses.addTee(db, sub, id('groupId'), id('courseId'), body(schemas.tee))),
  [`DELETE ${G}/courses/{courseId}/tees/{teeId}`]: async ({ db, sub, id }) =>
    (await courses.removeTee(db, sub, id('groupId'), id('courseId'), id('teeId')), done),

  [`GET ${G}/suggestions`]: async ({ db, sub, id }) =>
    ok({ suggestions: await planning.listSuggestions(db, sub, id('groupId')) }),
  [`POST ${G}/suggestions`]: async ({ db, sub, id, body }) =>
    created(await planning.createSuggestion(db, sub, id('groupId'), body(schemas.suggestion))),
  [`DELETE ${G}/suggestions/{suggestionId}`]: async ({ db, sub, id }) =>
    (await planning.removeSuggestion(db, sub, id('groupId'), id('suggestionId')), done),
  [`PUT ${G}/suggestions/{suggestionId}/vote`]: async ({ db, sub, id, body }) => {
    const { response } = body(schemas.response);
    await planning.voteOnSuggestion(db, sub, id('groupId'), id('suggestionId'), response);
    return done;
  },

  [`GET ${G}/sets`]: async ({ db, sub, id }) => ok({ sets: await planning.listSets(db, sub, id('groupId')) }),
  [`POST ${G}/sets`]: async ({ db, sub, id, body }) =>
    created(await planning.createSet(db, sub, id('groupId'), body(schemas.set))),
  [`PUT ${G}/sets/{setId}/vote`]: async ({ db, sub, id, body }) =>
    (await planning.voteOnRule(db, sub, id('groupId'), id('setId'), body(schemas.rule)), done),
  [`PUT ${G}/sets/{setId}/rule`]: async ({ db, sub, id, body }) =>
    ok(await planning.settleRule(db, sub, id('groupId'), id('setId'), body(schemas.settle))),
  [`GET ${G}/sets/{setId}/leaderboard`]: async ({ db, sub, id }) =>
    ok(await boards.setLeaderboard(db, sub, id('groupId'), id('setId'))),

  [`GET ${G}/rounds`]: async ({ db, sub, id }) => ok({ rounds: await rounds.listRounds(db, sub, id('groupId')) }),
  [`POST ${G}/rounds`]: async ({ db, sub, id, body }) =>
    created(await rounds.createRound(db, sub, id('groupId'), body(schemas.round) as rounds.NewRound)),
  [`GET ${G}/rounds/{roundId}`]: async ({ db, sub, id }) =>
    ok(await rounds.getRound(db, sub, id('groupId'), id('roundId'))),
  [`POST ${G}/rounds/{roundId}/scores`]: async ({ db, sub, id, body }) =>
    ok(await rounds.saveScores(db, sub, id('groupId'), id('roundId'), body(schemas.scores).scores)),
  [`GET ${G}/rounds/{roundId}/leaderboard`]: async ({ db, sub, id }) =>
    ok(await boards.roundLeaderboard(db, sub, id('groupId'), id('roundId'))),
};

export function createHandler(db: Db) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyStructuredResultV2> => {
    try {
      if (event.routeKey === 'GET /health') return json(200, { ok: true });
      const route = routes[event.routeKey];
      if (!route) throw new ApiError(404, 'Not found');
      const [status, value] = await route({
        db,
        // API Gateway has already verified the Cognito token on every one of these routes.
        sub: event.requestContext.authorizer.jwt.claims.sub as string,
        id: (name) => {
          const parsed = uuid.safeParse(event.pathParameters?.[name]);
          if (!parsed.success) throw new ApiError(404, 'Not found');
          return parsed.data;
        },
        body: (schema) => parseBody(event, schema),
      });
      return json(status, value);
    } catch (error) {
      if (error instanceof ApiError) return json(error.statusCode, { message: error.message });
      console.error(error);
      return json(500, { message: 'Something went wrong' });
    }
  };
}

function parseBody<T>(event: APIGatewayProxyEventV2WithJWTAuthorizer, schema: z.ZodType<T>): T {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body;
  let value: unknown;
  try {
    value = JSON.parse(raw ?? '');
  } catch {
    throw new ApiError(400, 'The body must be JSON');
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, z.prettifyError(parsed.error));
  return parsed.data;
}

function json(statusCode: number, value?: unknown): APIGatewayProxyStructuredResultV2 {
  if (value === undefined) return { statusCode };
  return { statusCode, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) };
}
