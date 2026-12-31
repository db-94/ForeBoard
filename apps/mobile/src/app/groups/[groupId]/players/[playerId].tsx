import { useLocalSearchParams, useRouter } from 'expo-router';

import { PlayerForm } from '@/components/player-form';
import { Button, ErrorText, Loading, Screen, Txt } from '@/components/ui';
import { useAction, useApi, useLoad, type Group } from '@/lib/api';
import { confirm } from '@/lib/confirm';

export default function EditGuestScreen() {
  const router = useRouter();
  const api = useApi();
  const { groupId, playerId } = useLocalSearchParams<{ groupId: string; playerId: string }>();
  const { data: group, error, reload } = useLoad<Group>(`/groups/${groupId}`);
  const removing = useAction();

  if (!group) {
    return (
      <Screen>
        <Loading error={error} retry={reload} />
      </Screen>
    );
  }
  const guest = group.players.find((p) => p.id === playerId && p.isGuest);
  if (!guest) {
    return (
      <Screen>
        <Txt>This guest is no longer in the group.</Txt>
      </Screen>
    );
  }

  const path = `/groups/${groupId}/guests/${playerId}`;
  const done = () => router.dismissTo({ pathname: '/groups/[groupId]', params: { groupId } });
  const remove = async () => {
    const sure = await confirm(`Remove ${guest.displayName}?`, 'Their scores in past rounds stay.', 'Remove');
    if (!sure) return;
    await removing.run(async () => {
      await api('DELETE', path);
      done();
    });
  };

  return (
    <Screen>
      <PlayerForm
        initial={guest}
        submitTitle="Save"
        onSubmit={async (details) => {
          await api('PATCH', path, details);
          done();
        }}
      />
      <ErrorText>{removing.error}</ErrorText>
      {group.players.some((p) => p.isYou && p.role === 'admin') && (
        <Button title="Remove guest" kind="danger" onPress={remove} disabled={removing.busy} />
      )}
    </Screen>
  );
}
