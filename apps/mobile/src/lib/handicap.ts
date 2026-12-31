/** Reads a typed handicap index: null for none, undefined if it isn't one. */
export function parseHandicap(text: string): number | null | undefined {
  const trimmed = text.trim().replace(',', '.');
  if (!trimmed) return null;
  // Better than scratch is written with a plus, and stored as a negative.
  if (!/^[+-]?\d{1,2}(\.\d)?$/.test(trimmed)) return undefined;
  const value = trimmed.startsWith('+') ? -Number(trimmed.slice(1)) : Number(trimmed);
  return value >= -10 && value <= 54 ? value + 0 : undefined;
}

export function formatHandicap(value: number | null) {
  if (value === null) return '';
  return value < 0 ? `+${-value}` : String(value);
}

export const HANDICAP_HELP = 'Enter a handicap from +10 to 54, such as 12.4, or leave it empty.';
