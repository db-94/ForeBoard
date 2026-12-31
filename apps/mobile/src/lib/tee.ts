import type { Tee } from './api';

/** A tee as typed, before it is checked. */
export interface TeeDraft {
  name: string;
  courseRating: string;
  slopeRating: string;
  holes: { par: string; yards: string; strokeIndex: string }[];
}

export const emptyHoles = (count: number): TeeDraft['holes'] =>
  Array.from({ length: count }, () => ({ par: '4', yards: '', strokeIndex: '' }));

/** Tees on a course nearly always share pars and stroke indexes, so start from the last one. */
export function draftFrom(tee: Tee | undefined): TeeDraft {
  return {
    name: '',
    courseRating: '',
    slopeRating: '',
    holes:
      tee?.holes.map((h) => ({ par: String(h.par), yards: '', strokeIndex: String(h.strokeIndex ?? '') })) ??
      emptyHoles(18),
  };
}

/** Checks a draft and returns the body the API takes. Throws a message for the person to read. */
export function parseTee(draft: TeeDraft) {
  const count = draft.holes.length;
  const whole = (text: string, min: number, max: number, message: string) => {
    const value = Number(text);
    if (!/^\d+$/.test(text) || value < min || value > max) throw new Error(message);
    return value;
  };

  const ratingText = draft.courseRating.trim().replace(',', '.');
  const slopeText = draft.slopeRating.trim();
  if (!ratingText !== !slopeText) throw new Error('Enter both the course rating and the slope, or neither.');
  const courseRating = Number(ratingText);
  if (ratingText && (!/^\d{2}(\.\d)?$/.test(ratingText) || courseRating < 20 || courseRating > 90)) {
    throw new Error('The course rating should be a number such as 71.2.');
  }

  const filled = draft.holes.filter((h) => h.strokeIndex).length;
  if (filled !== 0 && filled !== count) throw new Error('Enter a stroke index for every hole, or for none.');
  if (new Set(draft.holes.map((h) => Number(h.strokeIndex))).size !== count && filled) {
    throw new Error('Two holes have the same stroke index.');
  }

  return {
    name: draft.name.trim(),
    courseRating: ratingText ? courseRating : undefined,
    slopeRating: slopeText ? whole(slopeText, 55, 155, 'The slope should be from 55 to 155.') : undefined,
    holes: draft.holes.map((h, i) => ({
      number: i + 1,
      par: whole(h.par, 3, 6, `Hole ${i + 1}: par should be from 3 to 6.`),
      yards: h.yards ? whole(h.yards, 1, 1000, `Hole ${i + 1}: yards should be from 1 to 1000.`) : undefined,
      strokeIndex: h.strokeIndex
        ? whole(h.strokeIndex, 1, 18, `Hole ${i + 1}: the stroke index should be from 1 to 18.`)
        : undefined,
    })),
  };
}
