import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import { useTheme } from '@/constants/theme';
import type { Round } from '@/lib/rounds';

/** Everyone's strokes, hole by hole. */
export function RoundCard({ round, onPressHole }: { round: Round; onPressHole?: (hole: number) => void }) {
  const theme = useTheme();
  const { holes, players } = round;
  const strokes = new Map(round.scores.map((s) => [`${s.playerId}:${s.holeNumber}`, s.strokes]));
  const cell = (playerId: string, hole: number) => {
    const value = strokes.get(`${playerId}:${hole}`);
    return value === undefined ? '–' : value === null ? 'X' : String(value);
  };
  const totals = (label: string, part: typeof holes) => {
    const sum = (playerId: string) => {
      const played = part.map((h) => strokes.get(`${playerId}:${h.number}`)).filter((v) => v !== undefined);
      if (played.length === 0) return '–';
      return played.includes(null) ? 'X' : String(played.reduce<number>((total, v) => total + v!, 0));
    };
    return line(label, [label, String(part.reduce((total, h) => total + h.par, 0)), ...players.map((p) => sum(p.playerId))], true);
  };
  const line = (key: string, cells: string[], bold = false) => (
    <View key={key} style={[styles.line, { borderColor: theme.border }]}>
      {cells.map((text, i) => (
        <Txt
          key={i}
          type="small"
          numberOfLines={1}
          color={i === 1 ? 'textSecondary' : 'text'}
          style={[i < 2 ? styles.narrow : styles.player, bold && styles.bold]}>
          {text}
        </Txt>
      ))}
    </View>
  );
  const holeLine = (h: (typeof holes)[number]) => {
    const content = line(String(h.number), [String(h.number), String(h.par), ...players.map((p) => cell(p.playerId, h.number))]);
    if (!onPressHole) return content;
    return (
      <Pressable key={h.number} role="button" aria-label={`Score hole ${h.number}`} onPress={() => onPressHole(h.number)}>
        {content}
      </Pressable>
    );
  };
  const front = holes.slice(0, 9);
  const back = holes.slice(9);
  const pickedUp = round.scores.some((s) => s.strokes === null);

  return (
    <Card>
      <ScrollView horizontal contentContainerStyle={styles.table}>
        <View style={styles.table}>
          {line('header', ['Hole', 'Par', ...players.map((p) => p.displayName)], true)}
          {front.map(holeLine)}
          {back.length > 0 && totals('Out', front)}
          {back.map(holeLine)}
          {back.length > 0 && totals('In', back)}
          {totals('Total', holes)}
        </View>
      </ScrollView>
      {(onPressHole || pickedUp) && (
        <Txt type="small" color="textSecondary">
          {[onPressHole && 'Tap a hole to change its scores.', pickedUp && 'X means picked up.'].filter(Boolean).join(' ')}
        </Txt>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  table: { flexGrow: 1 },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 40, borderBottomWidth: StyleSheet.hairlineWidth },
  narrow: { width: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  player: { flex: 1, minWidth: 54, paddingHorizontal: 2, textAlign: 'center', fontVariant: ['tabular-nums'] },
  bold: { fontWeight: '700' },
});
