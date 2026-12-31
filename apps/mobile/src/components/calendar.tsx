import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Txt } from '@/components/ui';
import { useTheme } from '@/constants/theme';
import { fromIso, toIso, today } from '@/lib/dates';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Picks one day, from today on unless `allowPast`. Tapping the chosen day clears it. */
export function Calendar({
  value,
  onChange,
  allowPast,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  allowPast?: boolean;
}) {
  const theme = useTheme();
  const start = fromIso(value ?? today());
  const [month, setMonth] = useState(new Date(start.getFullYear(), start.getMonth(), 1));
  const year = month.getFullYear();
  const index = month.getMonth();
  const days = new Date(year, index + 1, 0).getDate();
  const cells = [...Array<null>(month.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const isFirstMonth = !allowPast && toIso(year, index, 1) <= today();

  const arrow = (label: string, text: string, step: number, disabled = false) => (
    <Pressable
      role="button"
      aria-label={label}
      disabled={disabled}
      onPress={() => setMonth(new Date(year, index + step, 1))}
      style={[styles.arrow, disabled && styles.off]}>
      <Txt type="heading">{text}</Txt>
    </Pressable>
  );

  return (
    <Card>
      <View style={styles.header}>
        {arrow('Previous month', '‹', -1, isFirstMonth)}
        <Txt type="heading">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Txt>
        {arrow('Next month', '›', 1)}
      </View>
      <View style={styles.grid}>
        {WEEKDAYS.map((day) => (
          <View key={day} style={styles.cell}>
            <Txt type="small" color="textSecondary">
              {day}
            </Txt>
          </View>
        ))}
        {cells.map((day, i) => {
          if (!day) return <View key={`blank-${i}`} style={styles.cell} />;
          const iso = toIso(year, index, day);
          const selected = iso === value;
          const past = !allowPast && iso < today();
          return (
            <Pressable
              key={iso}
              role="button"
              aria-label={fromIso(iso).toLocaleDateString(undefined, { dateStyle: 'full' })}
              aria-selected={selected}
              disabled={past}
              onPress={() => onChange(selected ? null : iso)}
              style={[styles.cell, past && styles.off]}>
              <View
                style={[
                  styles.day,
                  { borderColor: iso === today() ? theme.accent : 'transparent' },
                  selected && { backgroundColor: theme.accent },
                ]}>
                <Txt color={selected ? 'onAccent' : 'text'}>{day}</Txt>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.35 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
