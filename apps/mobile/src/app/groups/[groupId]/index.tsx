import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { Button, ErrorText, List, Loading, Row, Screen, Txt } from '@/components/ui';
import { useAction, useApi, useLoad, type Group, type Player } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { cache } from '@/lib/device';
import { formatHandicap } from '@/lib/handicap';
import { useSignedIn } from '@/lib/session';

function describe(player: Player) {
  const parts = [
    player.isYou && 'You',
    player.role === 'admin' && 'Admin',
    player.isGuest && 'Guest',
    player.handicapIndex !== null && `Handicap ${formatHandicap(player.handicapIndex)}`,
  ];
  return parts.filter(Boolean).join(' · ') || undefined;
}

export default function GroupScreen() {
  const router = useRouter();
  const api = useApi();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { data: group, error, reload } = useLoad<Group>(`/groups/${groupId}`, { offline: true });
  const { id: personId } = useSignedIn();
  const leaving = useAction();

  if (!group) {
    return (
      <Screen>
        <Loading error={error} retry={reload} />
      </Screen>
    );
  }

  const isAdmin = group.players.some((p) => p.isYou && p.role === 'admin');
  const leave = async () => {
    const sure = await confirm(
      `Leave ${group.name}?`,
      'Rounds you played alone are erased. Scores from shared rounds stay under a random name. This can’t be undone.',
      'Leave',
    );
    if (!sure) return;
    await leaving.run(async () => {
      await api('DELETE', `/groups/${groupId}/membership`);
      await cache.clear(personId, `/groups/${groupId}`);
      router.dismissTo('/');
    });
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <ErrorText>{error}</ErrorText>
      <List>
        <Row
          first
          title="Rounds"
          detail="Scores and leaderboards"
          href={{ pathname: '/groups/[groupId]/rounds', params: { groupId } }}
        />
        <Row
          title="Plans"
          detail="Suggest dates and courses, and vote"
          href={{ pathname: '/groups/[groupId]/plans', params: { groupId } }}
        />
        <Row
          title="Courses"
          detail="Tees and scorecards"
          href={{ pathname: '/groups/[groupId]/courses', params: { groupId } }}
        />
      </List>
      <Txt type="heading">Players</Txt>
      <List>
        {group.players.map((player, i) => (
          <Row
            key={player.id}
            first={i === 0}
            title={player.displayName}
            detail={describe(player)}
            href={
              player.isGuest
                ? { pathname: '/groups/[groupId]/players/[playerId]', params: { groupId, playerId: player.id } }
                : undefined
            }
          />
        ))}
      </List>
      {isAdmin && (
        <Button
          title="Invite people"
          onPress={() => router.push({ pathname: '/groups/[groupId]/invite', params: { groupId } })}
        />
      )}
      <Button
        title="Add a guest"
        kind="secondary"
        onPress={() => router.push({ pathname: '/groups/[groupId]/players/new', params: { groupId } })}
      />
      <ErrorText>{leaving.error}</ErrorText>
      <Button title="Leave group" kind="danger" onPress={leave} disabled={leaving.busy} />
    </Screen>
  );
}
