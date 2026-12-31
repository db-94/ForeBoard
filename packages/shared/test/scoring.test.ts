import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bestBall, courseHandicap, holeResults, placePoints, rank, strokesReceived, total, type Hole } from '../src';

const holes: Hole[] = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, strokeIndex: i + 1 }));
const sum = (map: Map<number, number>) => [...map.values()].reduce((a, b) => a + b, 0);

test('course handicap', () => {
  assert.equal(courseHandicap(10, 113, 72, 72, 18), 10);
  assert.equal(courseHandicap(18.4, 130, 71.5, 72, 18), 21);
  assert.equal(courseHandicap(10, 113, 36, 36, 9), 5);
});

test('handicap strokes follow the stroke index', () => {
  const twenty = strokesReceived(20, holes);
  assert.deepEqual([twenty.get(1), twenty.get(2), twenty.get(3), sum(twenty)], [2, 2, 1, 20]);
  const plusTwo = strokesReceived(-2, holes);
  assert.deepEqual([plusTwo.get(16), plusTwo.get(17), plusTwo.get(18), sum(plusTwo)], [0, -1, -1, -2]);
});

test('stableford points, and a picked-up hole', () => {
  const results = holeResults(holes, [{ holeNumber: 1, strokes: 5 }, { holeNumber: 2, strokes: null }], 18);
  assert.deepEqual(total(results), { thru: 2, points: 2, net: null, toPar: null });
});

test('best ball takes the better score on each hole', () => {
  const one = holeResults(holes, [{ holeNumber: 1, strokes: 6 }, { holeNumber: 2, strokes: 3 }], null);
  const two = holeResults(holes, [{ holeNumber: 1, strokes: 4 }, { holeNumber: 2, strokes: null }], null);
  assert.deepEqual(total(bestBall([one, two])), { thru: 2, points: 5, net: 7, toPar: -1 });
});

test('ties share a position and unranked entries come last', () => {
  const ranked = rank([{ v: 1 }, { v: null }, { v: 3 }, { v: 3 }], (e) => (e.v === null ? null : [e.v]));
  assert.deepEqual(ranked.map((e) => e.position), [1, 1, 3, null]);
});

test('place points are split between tied players', () => {
  assert.deepEqual(placePoints([1, 2, 2, 4, null]), [4, 2.5, 2.5, 1, 0]);
});
