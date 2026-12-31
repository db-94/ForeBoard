import { useState } from 'react';

import { Button, ErrorText, Field } from '@/components/ui';
import { useAction } from '@/lib/api';
import { formatHandicap, HANDICAP_HELP, parseHandicap } from '@/lib/handicap';

export interface PlayerDetails {
  displayName: string;
  handicapIndex: number | null;
}

/** A name and an optional handicap, for a guest or for yourself. */
export function PlayerForm({
  initial,
  submitTitle,
  onSubmit,
}: {
  initial?: PlayerDetails;
  submitTitle: string;
  onSubmit: (details: PlayerDetails) => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState(initial?.displayName ?? '');
  const [handicap, setHandicap] = useState(formatHandicap(initial?.handicapIndex ?? null));

  const submit = () =>
    run(async () => {
      const handicapIndex = parseHandicap(handicap);
      if (handicapIndex === undefined) throw new Error(HANDICAP_HELP);
      await onSubmit({ displayName: name.trim(), handicapIndex });
    });

  return (
    <>
      <Field label="Name" value={name} onChangeText={setName} maxLength={50} autoComplete="off" />
      <Field
        label="Handicap index (optional)"
        value={handicap}
        onChangeText={setHandicap}
        inputMode="text"
        placeholder="For example, 12.4"
        maxLength={5}
      />
      <ErrorText>{error}</ErrorText>
      <Button title={submitTitle} onPress={submit} disabled={busy || !name.trim()} />
    </>
  );
}
