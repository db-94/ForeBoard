import { Link, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { Button, ErrorText, List, Loading, Row, Screen, Txt } from '@/components/ui';
import { useLoad, type GroupSummary } from '@/lib/api';
import { useUnsent } from '@/lib/rounds';
import { countScores } from '@/lib/score';

export default function GroupsScreen() {
  const router = useRouter();
  const { data, error, reload } = useLoad<{ groups: GroupSummary[] }>('/groups', { offline: true });
  const unsent = useUnsent().filter((round) => round.failed);

  // Opened behind a link, this screen is given the link's parameters. Drop them, or an invite's
  // token would show in this page's address.
  const inherited = Object.keys(useLocalSearchParams()).join();
  useFocusEffect(
    useCallback(() => {
      if (inherited) router.setParams(Object.fromEntries(inherited.split(',').map((key) => [key, undefined])));
    }, [inherited, router]),
  );

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/profile" style={{ padding: 12 }}>
              <Txt color="accent">Profile</Txt>
            </Link>
          ),
        }}
      />
      {unsent.length > 0 && (
        <>
          <Txt type="heading">Not sent yet</Txt>
          <List>
            {unsent.map(({ groupId, roundId, courseName, count }, i) => (
              <Row
                key={roundId}
                first={i === 0}
                title={courseName ?? 'Round'}
                detail={countScores(count)}
                href={{ pathname: '/groups/[groupId]/rounds/[roundId]', params: { groupId, roundId } }}
              />
            ))}
          </List>
          <Txt type="heading">Groups</Txt>
        </>
      )}
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : (
        <>
          <ErrorText>{error}</ErrorText>
          {data.groups.length > 0 ? (
            <List>
              {data.groups.map((group, i) => (
                <Row
                  key={group.id}
                  first={i === 0}
                  title={group.name}
                  detail={group.role === 'admin' ? 'Admin' : undefined}
                  href={{ pathname: '/groups/[groupId]', params: { groupId: group.id } }}
                />
              ))}
            </List>
          ) : (
            <>
              <Txt type="heading">No groups yet</Txt>
              <Txt color="textSecondary">Start a group and invite your golf friends, or join one with an invite link.</Txt>
            </>
          )}
          <Button title="Create a group" onPress={() => router.push('/groups/new')} />
          <Button title="Join with a link" kind="secondary" onPress={() => router.push('/join')} />
        </>
      )}
    </Screen>
  );
}
