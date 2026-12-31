export type Format = 'stroke' | 'stableford';
/**
 * How a set is won: fewest cumulative strokes, best cumulative score (to par, or Stableford points),
 * points for where you place in each round, or the best N round scores.
 */
export const SCORING_RULES = ['total_strokes', 'total', 'place_points', 'best_n'] as const;
export type ScoringRule = (typeof SCORING_RULES)[number];

export interface Hole {
  number: number;
  par: number;
  strokeIndex: number | null;
  yards?: number | null;
}

/** strokes is null when the player picked up. */
export interface Score {
  holeNumber: number;
  strokes: number | null;
}

/** World Handicap System course handicap. A 9-hole tee uses half the index and 9-hole ratings. */
export function courseHandicap(index: number, slope: number, rating: number, par: number, holes: number) {
  return Math.round(((holes === 9 ? index / 2 : index) * slope) / 113 + (rating - par));
}

/** Handicap strokes per hole number. A negative (plus) handicap gives strokes back on the easiest holes. */
export function strokesReceived(handicap: number, holes: Hole[]) {
  const hardestFirst = [...holes].sort((a, b) => a.strokeIndex! - b.strokeIndex!);
  const each = Math.floor(handicap / holes.length);
  const extra = handicap - each * holes.length;
  return new Map(hardestFirst.map((hole, rank) => [hole.number, each + (rank < extra ? 1 : 0)]));
}

export interface HoleResult {
  holeNumber: number;
  par: number;
  /** Net of any handicap strokes. null when the player picked up. */
  net: number | null;
  points: number;
}

export function holeResults(holes: Hole[], scores: Score[], handicap: number | null): HoleResult[] {
  const received = handicap === null ? null : strokesReceived(handicap, holes);
  return scores.flatMap(({ holeNumber, strokes }) => {
    const hole = holes.find((h) => h.number === holeNumber);
    if (!hole) return [];
    const net = strokes === null ? null : strokes - (received?.get(holeNumber) ?? 0);
    const points = net === null ? 0 : Math.max(0, 2 + hole.par - net);
    return [{ holeNumber, par: hole.par, net, points }];
  });
}

/** Best ball: the team takes the better result on each hole. */
export function bestBall(players: HoleResult[][]): HoleResult[] {
  const best = new Map<number, HoleResult>();
  for (const result of players.flat()) {
    const current = best.get(result.holeNumber);
    if (!current || (result.net ?? Infinity) < (current.net ?? Infinity)) best.set(result.holeNumber, result);
  }
  return [...best.values()];
}

export interface Total {
  thru: number;
  points: number;
  /** Net strokes and score to par. null in stroke play once a hole has no score. */
  net: number | null;
  toPar: number | null;
}

export function total(results: HoleResult[]): Total {
  const complete = results.every((r) => r.net !== null);
  const net = complete ? results.reduce((sum, r) => sum + r.net!, 0) : null;
  return {
    thru: results.length,
    points: results.reduce((sum, r) => sum + r.points, 0),
    net,
    toPar: net === null ? null : net - results.reduce((sum, r) => sum + r.par, 0),
  };
}

/** A number where higher is better, or null if there is nothing to rank. */
export function rankValue(format: Format, result: Total) {
  if (result.thru === 0) return null;
  if (format === 'stableford') return result.points;
  return result.toPar === null ? null : -result.toPar;
}

/** Sorts by each key in turn (higher first). Equal keys share a position; a null key is unranked. */
export function rank<T>(entries: T[], keys: (entry: T) => number[] | null) {
  const compare = (a: number[], b: number[]) => {
    const i = a.findIndex((value, at) => value !== b[at]);
    return i === -1 ? 0 : b[i] - a[i];
  };
  const ranked = entries.filter((e) => keys(e) !== null).sort((a, b) => compare(keys(a)!, keys(b)!));
  let position = 0;
  return [
    ...ranked.map((entry, i) => {
      if (i === 0 || compare(keys(entry)!, keys(ranked[i - 1])!) !== 0) position = i + 1;
      return { ...entry, position: position as number | null };
    }),
    ...entries.filter((e) => keys(e) === null).map((entry) => ({ ...entry, position: null as number | null })),
  ];
}

/**
 * Points for one round: with N ranked players, first gets N and last gets 1. Tied players split
 * the points for the places they cover. Unranked players get none.
 */
export function placePoints(positions: (number | null)[]) {
  const ranked = positions.filter((p) => p !== null);
  return positions.map((position) => {
    if (position === null) return 0;
    const tied = ranked.filter((p) => p === position).length;
    return ranked.length - position + 1 - (tied - 1) / 2;
  });
}

export interface ScoredRound {
  format: Format;
  bestBall: boolean;
  holes: Hole[];
  /** courseHandicap is null when the round is scored gross. */
  players: { playerId: string; displayName: string; courseHandicap: number | null; teamNumber: number | null }[];
  scores: (Score & { playerId: string })[];
}

/** A round's leaderboard. `teams` is only there for best ball. */
export function standings(round: ScoredRound) {
  const results = (playerId: string) => {
    const player = round.players.find((p) => p.playerId === playerId)!;
    const scores = round.scores.filter((s) => s.playerId === playerId);
    return holeResults(round.holes, scores, player.courseHandicap);
  };
  const byValue = (entry: Total) => {
    const value = rankValue(round.format, entry);
    return value === null ? null : [value];
  };
  const players = rank(
    round.players.map((p) => ({ playerId: p.playerId, displayName: p.displayName, ...total(results(p.playerId)) })),
    byValue,
  );
  const teamNumbers = [...new Set(round.players.flatMap((p) => p.teamNumber ?? []))];
  const teams = rank(
    teamNumbers.map((teamNumber) => {
      const members = round.players.filter((p) => p.teamNumber === teamNumber);
      return {
        teamNumber,
        players: members.map((p) => p.displayName),
        ...total(bestBall(members.map((p) => results(p.playerId)))),
      };
    }),
    byValue,
  );
  return { players, teams: round.bestBall ? teams : undefined };
}
