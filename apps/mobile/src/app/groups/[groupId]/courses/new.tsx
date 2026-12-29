import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, ErrorText, Field, Screen } from '@/components/ui';
import { useAction, useApi } from '@/lib/api';

export default function NewCourseScreen() {
  const router = useRouter();
  const api = useApi();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { busy, error, run } = useAction();
  const [id] = useState(() => randomUUID());
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');

  const submit = () =>
    run(async () => {
      await api('POST', `/groups/${groupId}/courses`, {
        id,
        name: name.trim(),
        location: location.trim() || undefined,
      });
      router.replace({ pathname: '/groups/[groupId]/courses/[courseId]', params: { groupId, courseId: id } });
    });

  return (
    <Screen>
      <Field label="Course name" value={name} onChangeText={setName} maxLength={100} autoFocus />
      <Field label="Location (optional)" value={location} onChangeText={setLocation} maxLength={200} />
      <ErrorText>{error}</ErrorText>
      <Button title="Add course" onPress={submit} disabled={busy || !name.trim()} />
    </Screen>
  );
}
