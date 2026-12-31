import { standings, strokesReceived } from '@foreboard/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { RoundStatus } from '@/components/round-status';
import { Button, Card, Loading, Screen, Txt } from '@/components/ui';
import { Spacing, useTheme } from '@/constants/theme';
import { useRound, type Round } from '@/lib/rounds';
import { formatProgress, formatResult } from '@/lib/score';

const MAX_STROKES = 30; // the API's limit

type Params = { groupId: string; roundId: string; who?: 'me'; hole?: string };

export default function ScoreScreen() {
  const { groupId, roundId, who, hole } = useLocalSearchParams<Params>();
  const { round, error, reload, unsent, saveError, record } = useRound(groupId, roundId);

  if (!round) {
    return (
      <Screen>
        <Loading error={error} retry={reload} />
      </Screen>
    );
  }
  if (!round.canScore) {
    return (
      <Screen>
        <Txt>Only people in this round can enter its scores.</Txt>
      </Screen>
    );
  }
  const players = round.players.filter((p) => who !== 'me' || p.playerId === round.myPlayerId);
  return (
    <Screen>
      <ScoreForm groupId={groupId} round={round} players={players} startAt={Number(hole)} record={record}>
        <RoundStatus unsent={unsent} saveError={saveError} error={error} />
      </ScoreForm>
    </Screen>
  );
}

function ScoreForm({
  groupId,
  round,
  players,
  startAt,
  record,
  children,
}: PropsWithChildren<{
  groupId: string;
  round: Round;
  players: Round['players'];
  startAt: number;
  record: (playerId: string, holeNumber: number, strokes: number | null) => void;
}>) {
  const router = useRouter();
  const { holes } = round;
  const scoreOf = (playerId: string, hole: number) =>
    round.scores.find((s) => s.playerId === playerId && s.holeNumber === hole);
  const [index, setIndex] = useState(() => {
    const asked = holes.findIndex((h) => h.number === startAt);
    if (asked !== -1) return asked;
    return Math.max(0, holes.findIndex((h) => players.some((p) => !scoreOf(p.playerId, h.number))));
  });
  const hole = holes[index];
  const last = index === holes.length - 1;
  const totals = standings(round).players;
  const details = [
    `Par ${hole.par}`,
    hole.yards !== null && `${hole.yards} yards`,
    hole.strokeIndex !== null && `Index ${hole.strokeIndex}`,
  ];

  return (
    <>
      <View>
        <Txt type="title">Hole {hole.number}</Txt>
        <Txt color="textSecondary">{details.filter(Boolean).join(' · ')}</Txt>
      </View>
      {children}
      {players.map((player) => {
        const result = totals.find((t) => t.playerId === player.playerId)!;
        const received =
          player.courseHandicap === null ? 0 : strokesReceived(player.courseHandicap, holes).get(hole.number)!;
        return (
          <PlayerScore
            key={player.playerId}
            name={player.displayName}
            detail={`${formatResult(round.format, result)} · ${formatProgress(result, holes.length)}`}
            received={received}
            par={hole.par}
            strokes={scoreOf(player.playerId, hole.number)?.strokes}
            onChange={(strokes) => record(player.playerId, hole.number, strokes)}
          />
        );
      })}
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title="Previous" kind="secondary" disabled={index === 0} onPress={() => setIndex(index - 1)} />
        </View>
        <View style={styles.button}>
          <Button
            title={last ? 'Done' : 'Next hole'}
            onPress={() =>
              last
                ? router.dismissTo({ pathname: '/groups/[groupId]/rounds/[roundId]', params: { groupId, roundId: round.id } })
                : setIndex(index + 1)
            }
          />
        </View>
      </View>
    </>
  );
}

function PlayerScore({
  name,
  detail,
  received,
  par,
  strokes,
  onChange,
}: {
  name: string;
  detail: string;
  /** Handicap strokes on this hole. Negative for a plus handicap. */
  received: number;
  par: number;
  /** Undefined until entered, null when picked up. */
  strokes: number | null | undefined;
  onChange: (strokes: number | null) => void;
}) {
  const theme = useTheme();
  const entered = strokes !== undefined;
  const from = strokes ?? par;
  const handicap =
    received === 0
      ? undefined
      : `${received > 0 ? 'Gets' : 'Gives back'} ${Math.abs(received)} ${Math.abs(received) === 1 ? 'stroke' : 'strokes'} here`;
  const step = (label: string, text: string, value: number) => (
    <Pressable
      role="button"
      aria-label={`${label} for ${name}`}
      disabled={value < 1 || value > MAX_STROKES}
      onPress={() => onChange(value)}
      style={({ pressed }) => [styles.step, { borderColor: theme.border }, pressed && styles.pressed]}>
      <Txt type="title">{text}</Txt>
    </Pressable>
  );

  return (
    <Card>
      <View>
        <Txt type="heading">{name}</Txt>
        <Txt type="small" color="textSecondary">
          {[detail, handicap].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      <View style={styles.stepper}>
        {step('One fewer', '−', from - 1)}
        <Pressable
          role="button"
          aria-label={entered ? `${name}: ${strokes ?? 'picked up'}` : `Par for ${name}`}
          onPress={() => {
            if (typeof strokes !== 'number') onChange(par);
          }}
          style={styles.value}>
          <Txt style={styles.number} color={entered ? 'text' : 'textSecondary'}>
            {strokes === null ? 'X' : from}
          </Txt>
          <Txt type="small" color="textSecondary">
            {strokes === null ? 'Picked up' : entered ? 'strokes' : 'Tap for par'}
          </Txt>
        </Pressable>
        {step('One more', '+', from + 1)}
      </View>
      {strokes !== null && <Button title="Picked up" kind="secondary" onPress={() => onChange(null)} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: Spacing.two },
  button: { flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  value: { flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 40, lineHeight: 46, fontWeight: '700' },
});
