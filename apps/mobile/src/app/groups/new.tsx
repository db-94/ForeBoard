import { randomUUID } from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Screen } from '@/components/ui';
import { useAction, useApi } from '@/lib/api';
import { useSignedIn } from '@/lib/session';

export default function NewGroupScreen() {
  const router = useRouter();
  const api = useApi();
  const session = useSignedIn();
  const { busy, error, run } = useAction();
  // Kept across retries, so sending again can't make a second group.
  const [id] = useState(() => randomUUID());
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState(session.suggestedName);

  const submit = () =>
    run(async () => {
      await api('POST', '/groups', { id, name: name.trim(), displayName: displayName.trim() });
      router.replace({ pathname: '/groups/[groupId]', params: { groupId: id } });
    });

  return (
    <Screen>
      <Field label="Group name" value={name} onChangeText={setName} placeholder="For example, Saturday crew" maxLength={80} autoFocus />
      <Field label="Your name in this group" value={displayName} onChangeText={setDisplayName} maxLength={50} />
      <ErrorText>{error}</ErrorText>
      <Button title="Create group" onPress={submit} disabled={busy || !name.trim() || !displayName.trim()} />
    </Screen>
  );
}
