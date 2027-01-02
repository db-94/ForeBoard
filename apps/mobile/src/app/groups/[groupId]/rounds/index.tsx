import type { Format } from '@foreboard/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { Button, ErrorText, List, Loading, Row, Screen, Txt } from '@/components/ui';
import { useLoad } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { describeFormat } from '@/lib/score';

interface RoundSummary {
  id: string;
  courseName: string;
  playDate: string;
  format: Format;
  useHandicap: boolean;
  bestBall: boolean;
}

export default function RoundsScreen() {
  const router = useRouter();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { data, error, reload } = useLoad<{ rounds: RoundSummary[] }>(`/groups/${groupId}/rounds`, { offline: true });

  return (
    <Screen>
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : (
        <>
          <ErrorText>{error}</ErrorText>
          <Button
            title="New round"
            onPress={() => router.push({ pathname: '/groups/[groupId]/rounds/new', params: { groupId } })}
          />
          {data.rounds.length === 0 ? (
            <Txt color="textSecondary">No rounds yet. Start one to keep score.</Txt>
          ) : (
            <List>
              {data.rounds.map((round, i) => (
                <Row
                  key={round.id}
                  first={i === 0}
                  title={round.courseName}
                  detail={`${formatDate(round.playDate)} · ${describeFormat(round)}`}
                  href={{ pathname: '/groups/[groupId]/rounds/[roundId]', params: { groupId, roundId: round.id } }}
                />
              ))}
            </List>
          )}
        </>
      )}
    </Screen>
  );
}
