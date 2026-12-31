import { ErrorText } from './ui';

/** Says what is wrong with a round, if anything. Quiet while a save is just under way. */
export function RoundStatus({ unsent, saveError, error }: { unsent: number; saveError?: string; error?: string }) {
  if (!unsent || !saveError) return <ErrorText>{error}</ErrorText>;
  const scores = unsent === 1 ? '1 score isn’t saved yet.' : `${unsent} scores aren’t saved yet.`;
  return <ErrorText>{`${scores} Keep the app open and it will keep trying. Last try: ${saveError}`}</ErrorText>;
}
