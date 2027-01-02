import { standings, type Total } from '@foreboard/shared';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { RoundCard } from '@/components/round-card';
import { RoundStatus } from '@/components/round-status';
import { Button, List, Loading, Row, Screen, Txt } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { useRound } from '@/lib/rounds';
import { describeFormat, formatProgress, formatResult } from '@/lib/score';

export default function RoundScreen() {
  const router = useRouter();
  const { groupId, roundId } = useLocalSearchParams<{ groupId: string; roundId: string }>();
  const { round, error, reload, status } = useRound(groupId, roundId);

  if (!round) {
    return (
      <Screen>
        {/* Unsent scores can outlast the round, such as after leaving its group. */}
        {status.unsent > 0 && <RoundStatus {...status} />}
        <Loading error={error?.message} retry={reload} />
      </Screen>
    );
  }

  const { players, teams } = standings(round);
  const score = (extra: { who?: 'me'; hole?: number } = {}) =>
    router.push({
      pathname: '/groups/[groupId]/rounds/[roundId]/score',
      params: { groupId, roundId, ...extra },
    });
  const place = (position: number | null, all: { position: number | null }[]) => {
    if (position === null) return '';
    return `${all.filter((p) => p.position === position).length > 1 ? 'T' : ''}${position}. `;
  };
  const row = (key: string | number, name: string, entry: Total & { position: number | null }, all: (typeof entry)[]) => (
    <Row
      key={key}
      first={entry === all[0]}
      title={place(entry.position, all) + name}
      detail={formatProgress(entry, round.holes.length)}
      trailing={<Txt type="heading">{formatResult(round.format, entry)}</Txt>}
    />
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: round.courseName }} />
      <Txt color="textSecondary">
        {formatDate(round.playDate)} · {round.teeName} · {describeFormat(round)}
      </Txt>
      <RoundStatus {...status} />
      {round.canScore && round.myPlayerId && round.players.length > 1 && (
        <Button title="Enter my scores" onPress={() => score({ who: 'me' })} />
      )}
      {round.canScore && (
        <Button
          title={round.players.length > 1 ? 'Score for everyone' : 'Enter scores'}
          kind={round.myPlayerId && round.players.length > 1 ? 'secondary' : 'primary'}
          onPress={() => score()}
        />
      )}
      <Txt type="heading">Leaderboard</Txt>
      {teams && <List>{teams.map((t) => row(t.teamNumber, t.players.join(' and '), t, teams))}</List>}
      {teams && <Txt type="heading">Players</Txt>}
      <List>{players.map((p) => row(p.playerId, p.displayName, p, players))}</List>
      <Txt type="heading">Scorecard</Txt>
      <RoundCard round={round} onPressHole={round.canScore ? (hole) => score({ hole }) : undefined} />
    </Screen>
  );
}
