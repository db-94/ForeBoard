import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Screen, Txt } from '@/components/ui';
import { useAction, useApi } from '@/lib/api';
import { useSignedIn } from '@/lib/session';

export default function InviteScreen() {
  const router = useRouter();
  const api = useApi();
  const session = useSignedIn();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { busy, error, run } = useAction();
  const [displayName, setDisplayName] = useState(session.suggestedName);

  const submit = () =>
    run(async () => {
      const { groupId } = await api<{ groupId: string }>('POST', '/invites/accept', {
        token,
        displayName: displayName.trim(),
      });
      router.replace({ pathname: '/groups/[groupId]', params: { groupId } });
    });

  return (
    <Screen>
      <Txt type="heading">You&apos;re invited to a golf group</Txt>
      <Field label="Your name in this group" value={displayName} onChangeText={setDisplayName} maxLength={50} />
      <ErrorText>{error}</ErrorText>
      <Button title="Join group" onPress={submit} disabled={busy || !displayName.trim()} />
    </Screen>
  );
}
