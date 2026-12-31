import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Button, Field, Screen } from '@/components/ui';

export default function JoinScreen() {
  const router = useRouter();
  const [link, setLink] = useState('');
  // Takes a whole link or just the code at the end of it.
  const token = /([\w-]{20,100})\/?$/.exec(link.trim())?.[1];
  const submit = () => token && router.replace({ pathname: '/invite/[token]', params: { token } });

  return (
    <Screen>
      <Field
        label="Invite link"
        help="Ask a group admin to send you one."
        value={link}
        onChangeText={setLink}
        onSubmitEditing={submit}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
      />
      <Button title="Continue" onPress={submit} disabled={!token} />
    </Screen>
  );
}
