import { useRouter } from 'expo-router';

import { PlayerForm } from '@/components/player-form';
import { Button, Loading, Screen, Txt } from '@/components/ui';
import { useApi, useLoad, type Me } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { useUnsent } from '@/lib/rounds';
import { countScores } from '@/lib/score';
import { useSession } from '@/lib/session';

export default function ProfileScreen() {
  const router = useRouter();
  const api = useApi();
  const { session, signOut } = useSession();
  const { data, error, reload } = useLoad<Me>('/me');
  const unsent = useUnsent().reduce((sum, round) => sum + round.count, 0);

  return (
    <Screen>
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : data.displayName === null ? (
        <Txt color="textSecondary">Create or join a group to set your name and handicap.</Txt>
      ) : (
        <>
          <Txt color="textSecondary">Used in all your groups. Changing your handicap doesn&apos;t change past rounds.</Txt>
          <PlayerForm
            initial={{ displayName: data.displayName, handicapIndex: data.handicapIndex }}
            submitTitle="Save"
            onSubmit={async (details) => {
              await api('PATCH', '/me', details);
              router.dismissTo('/');
            }}
          />
        </>
      )}
      <Txt type="small" color="textSecondary">
        Signed in as {session?.account}
      </Txt>
      <Button
        title="Sign out"
        kind="secondary"
        onPress={async () => {
          const sure =
            unsent === 0 ||
            (await confirm(
              `Sign out with ${countScores(unsent)} not sent?`,
              'They stay on this device, and are sent when you next sign in here.',
              'Sign out',
            ));
          if (!sure) return;
          router.dismissTo('/');
          await signOut();
        }}
      />
    </Screen>
  );
}
