import { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, ErrorText, Field, Screen, Txt } from '@/components/ui';
import { useTheme } from '@/constants/theme';
import { useAction } from '@/lib/api';
import { canSignInLocally, useSession } from '@/lib/session';

export function SignIn() {
  const theme = useTheme();
  const { signIn } = useSession();
  const { busy, error, run } = useAction();
  const [name, setName] = useState('');
  const submit = () => name.trim() && run(() => signIn(name.trim()));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Screen>
        <Txt type="title">ForeBoard</Txt>
        <Txt color="textSecondary">Plan rounds and keep score with your golf group.</Txt>
        {canSignInLocally ? (
          <>
            <Field
              label="Your name"
              help="Test sign-in for local development. Each name is a separate person."
              value={name}
              onChangeText={setName}
              onSubmitEditing={submit}
              maxLength={50}
              autoFocus
            />
            <ErrorText>{error}</ErrorText>
            <Button title="Sign in" onPress={submit} disabled={busy || !name.trim()} />
          </>
        ) : (
          <Txt>Sign-in isn&apos;t available yet.</Txt>
        )}
      </Screen>
    </SafeAreaView>
  );
}
