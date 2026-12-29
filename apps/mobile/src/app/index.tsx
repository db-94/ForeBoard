import { Link, Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { Button, ErrorText, List, Loading, Row, Screen, Txt } from '@/components/ui';
import { useLoad, type GroupSummary } from '@/lib/api';

export default function GroupsScreen() {
  const router = useRouter();
  const { data, error, reload } = useLoad<{ groups: GroupSummary[] }>('/groups');

  // Opened behind a link, this screen is given the link's parameters. Drop them, or an invite's
  // token would show in this page's address.
  const { token, groupId, playerId } = useLocalSearchParams();
  const hasParams = Boolean(token || groupId || playerId);
  useFocusEffect(
    useCallback(() => {
      if (hasParams) router.setParams({ token: undefined, groupId: undefined, playerId: undefined });
    }, [hasParams, router]),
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
