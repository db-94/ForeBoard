import type { Format, Total } from '@foreboard/shared';

export function describeFormat(round: { format: Format; useHandicap: boolean; bestBall: boolean }) {
  return [
    round.format === 'stroke' ? 'Stroke play' : 'Stableford',
    round.useHandicap && 'Net',
    round.bestBall && 'Best ball',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Such as "+3", "E" or "21 pts". */
export function formatResult(format: Format, result: Total) {
  if (result.thru === 0) return '–';
  if (format === 'stableford') return `${result.points} ${result.points === 1 ? 'pt' : 'pts'}`;
  if (result.toPar === null) return 'No score';
  if (result.toPar === 0) return 'E';
  return result.toPar > 0 ? `+${result.toPar}` : `−${-result.toPar}`;
}

export function formatProgress(result: Total, holes: number) {
  if (result.thru === 0) return 'Not started';
  return result.thru === holes ? 'Finished' : `${result.thru} of ${holes} holes`;
}

export const countScores = (count: number) => (count === 1 ? '1 score' : `${count} scores`);
