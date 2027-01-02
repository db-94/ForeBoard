import { ApiError, isRefusal } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { countScores } from '@/lib/score';

import { Button, ErrorText, Txt } from './ui';

/** Says what is wrong with a round, if anything. Quiet while a save is just under way. */
export function RoundStatus({
  unsent,
  saveError,
  error,
  stored,
  discard,
}: {
  unsent: number;
  saveError?: Error;
  error?: Error;
  stored: boolean;
  discard: () => void;
}) {
  const scores = countScores(unsent);
  const waiting = unsent > 0 && saveError;

  if (waiting && isRefusal(saveError)) {
    const ask = async () => {
      if (await confirm(`Discard ${scores}?`, 'They were never sent, and can’t be recovered.', 'Discard')) discard();
    };
    return (
      <>
        <ErrorText>{`${scores} couldn’t be saved: ${saveError.message}`}</ErrorText>
        <Button title={`Discard ${scores}`} kind="danger" onPress={ask} />
      </>
    );
  }
  if (unsent > 0 && !stored) {
    return <ErrorText>{`Keep the app open until ${scores} can be sent. This device has no room to keep them.`}</ErrorText>;
  }

  const problem = waiting ? saveError : error;
  if (!problem) return null;
  // The API answered, so it isn't the connection.
  if (problem instanceof ApiError && problem.status !== undefined) {
    return <ErrorText>{waiting ? `${scores} not sent yet. Still trying. ${problem.message}` : problem.message}</ErrorText>;
  }
  return (
    <Txt role="status" type="small" color="textSecondary">
      {waiting
        ? `No connection. ${scores} kept on this device, to send when you’re back online.`
        : 'No connection. Scores you enter are kept on this device until you’re back online.'}
    </Txt>
  );
}
