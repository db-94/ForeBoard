import { isNew, requireInGroup, requireMember, retryOnDuplicate } from './access';
import type { Db, Query } from './db';
import { ApiError } from './errors';

export function createCourse(
  db: Db,
  sub: string,
  groupId: string,
  input: { id: string; name: string; location?: string },
) {
  return retryOnDuplicate(db, async (query) => {
    await requireMember(query, sub, groupId);
    if (!(await isNew(query, 'courses', input.id, groupId))) return { created: false, id: input.id };
    await query('INSERT INTO courses (id, group_id, name, location) VALUES ($1, $2, $3, $4)', [
      input.id,
      groupId,
      input.name,
      input.location ?? null,
    ]);
    return { created: true, id: input.id };
  });
}

export interface NewTee {
  id: string;
  name: string;
  courseRating?: number;
  slopeRating?: number;
  holes: { number: number; par: number; strokeIndex?: number; yards?: number }[];
}

/** Tees are never edited, so that old results don't change. Add a new one instead. */
export function addTee(db: Db, sub: string, groupId: string, courseId: string, input: NewTee) {
  return retryOnDuplicate(db, async (query) => {
    await requireMember(query, sub, groupId);
    await requireInGroup(query, 'courses', courseId, groupId);
    const [existing] = await query<{ courseId: string }>('SELECT course_id AS "courseId" FROM tees WHERE id = $1', [
      input.id,
    ]);
    if (existing) {
      if (existing.courseId !== courseId) throw new ApiError(409, 'That ID is already in use');
      return { created: false, id: input.id };
    }
    await query(
      'INSERT INTO tees (id, course_id, name, hole_count, course_rating, slope_rating) VALUES ($1, $2, $3, $4, $5, $6)',
      [input.id, courseId, input.name, input.holes.length, input.courseRating ?? null, input.slopeRating ?? null],
    );
    for (const hole of input.holes) {
      await query('INSERT INTO holes (tee_id, hole_number, par, stroke_index, yards) VALUES ($1, $2, $3, $4, $5)', [
        input.id,
        hole.number,
        hole.par,
        hole.strokeIndex ?? null,
        hole.yards ?? null,
      ]);
    }
    return { created: true, id: input.id };
  });
}

/** Hides a tee from new rounds. Rounds already played from it keep it. */
export function removeTee(db: Db, sub: string, groupId: string, courseId: string, teeId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    await requireInGroup(query, 'courses', courseId, groupId);
    await query('UPDATE tees SET archived_at = now() WHERE id = $1 AND course_id = $2 AND archived_at IS NULL', [
      teeId,
      courseId,
    ]);
  });
}

export function listCourses(db: Db, sub: string, groupId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    return query('SELECT id, name, location FROM courses WHERE group_id = $1 ORDER BY name', [groupId]);
  });
}

export function getCourse(db: Db, sub: string, groupId: string, courseId: string) {
  return db.transaction(async (query) => {
    await requireMember(query, sub, groupId);
    await requireInGroup(query, 'courses', courseId, groupId);
    const [course] = await query('SELECT id, name, location FROM courses WHERE id = $1', [courseId]);
    const tees = await query<{ id: string }>(
      `SELECT id, name, course_rating::float AS "courseRating", slope_rating AS "slopeRating"
         FROM tees WHERE course_id = $1 AND archived_at IS NULL ORDER BY name`,
      [courseId],
    );
    return {
      ...course,
      tees: await Promise.all(tees.map(async (tee) => ({ ...tee, holes: await teeHoles(query, tee.id) }))),
    };
  });
}

export function teeHoles(query: Query, teeId: string) {
  return query<{ number: number; par: number; strokeIndex: number | null; yards: number | null }>(
    `SELECT hole_number AS number, par, stroke_index AS "strokeIndex", yards
       FROM holes WHERE tee_id = $1 ORDER BY hole_number`,
    [teeId],
  );
}
