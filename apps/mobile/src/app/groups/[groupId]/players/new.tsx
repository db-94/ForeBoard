import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { PlayerForm } from '@/components/player-form';
import { Screen, Txt } from '@/components/ui';
import { useApi } from '@/lib/api';

export default function NewGuestScreen() {
  const router = useRouter();
  const api = useApi();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  // Kept across retries, so sending again can't add the guest twice.
  const [id] = useState(() => randomUUID());

  return (
    <Screen>
      <Txt color="textSecondary">Guests can be scored without having an account.</Txt>
      <PlayerForm
        submitTitle="Add guest"
        onSubmit={async (details) => {
          await api('POST', `/groups/${groupId}/guests`, { id, ...details });
          router.dismissTo({ pathname: '/groups/[groupId]', params: { groupId } });
        }}
      />
    </Screen>
  );
}
