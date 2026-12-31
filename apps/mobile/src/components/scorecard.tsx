import { StyleSheet, View } from 'react-native';

import { Button, Card, Txt } from '@/components/ui';
import { useTheme } from '@/constants/theme';
import type { Tee } from '@/lib/api';

export function Scorecard({ tee, onRemove, disabled }: { tee: Tee; onRemove: () => void; disabled: boolean }) {
  const theme = useTheme();
  const { holes } = tee;
  const hasYards = holes.some((h) => h.yards !== null);
  const hasIndex = holes.some((h) => h.strokeIndex !== null);
  const sum = (part: typeof holes, key: 'par' | 'yards') => part.reduce((total, h) => total + (h[key] ?? 0), 0);

  const line = (key: string, cells: (string | number | null)[], total = false) => {
    const [hole, par, yards, strokeIndex] = cells;
    const shown = [hole, par, ...(hasYards ? [yards] : []), ...(hasIndex ? [strokeIndex] : [])];
    return (
      <View key={key} style={[styles.line, { borderColor: theme.border }]}>
        {shown.map((cell, i) => (
          <Txt key={i} type="small" style={[styles.cell, total && styles.total]}>
            {cell ?? '–'}
          </Txt>
        ))}
      </View>
    );
  };
  const totals = (label: string, part: typeof holes) =>
    line(label, [label, sum(part, 'par'), sum(part, 'yards').toLocaleString(), ''], true);

  const ratings = [
    tee.courseRating !== null && `Rating ${tee.courseRating.toFixed(1)}`,
    tee.slopeRating !== null && `Slope ${tee.slopeRating}`,
  ].filter(Boolean);
  const front = holes.slice(0, 9);
  const back = holes.slice(9);

  return (
    <Card>
      <View>
        <Txt type="heading">{tee.name}</Txt>
        {ratings.length > 0 && (
          <Txt type="small" color="textSecondary">
            {ratings.join(' · ')}
          </Txt>
        )}
      </View>
      <View>
        {line('header', ['Hole', 'Par', 'Yards', 'Index'], true)}
        {front.map((h) => line(String(h.number), [h.number, h.par, h.yards, h.strokeIndex]))}
        {back.length > 0 && totals('Out', front)}
        {back.map((h) => line(String(h.number), [h.number, h.par, h.yards, h.strokeIndex]))}
        {back.length > 0 && totals('In', back)}
        {totals('Total', holes)}
      </View>
      <Button title={`Remove ${tee.name}`} kind="danger" onPress={onRemove} disabled={disabled} />
    </Card>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  cell: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  total: { fontWeight: '700' },
});
