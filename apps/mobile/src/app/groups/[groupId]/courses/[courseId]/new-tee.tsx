import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, ErrorText, Field, Loading, Screen, Segments, Txt } from '@/components/ui';
import { Spacing, useTheme } from '@/constants/theme';
import { useAction, useApi, useLoad, type Course } from '@/lib/api';
import { draftFrom, emptyHoles, parseTee, type TeeDraft } from '@/lib/tee';

export default function NewTeeScreen() {
  const { groupId, courseId } = useLocalSearchParams<{ groupId: string; courseId: string }>();
  const { data: course, error, reload } = useLoad<Course>(`/groups/${groupId}/courses/${courseId}`);
  return (
    <Screen>
      {course ? (
        <TeeForm groupId={groupId} course={course} />
      ) : (
        <Loading error={error} retry={reload} />
      )}
    </Screen>
  );
}

type Hole = TeeDraft['holes'][number];

const COLUMNS: { key: keyof Hole; label: string; max: number }[] = [
  { key: 'par', label: 'Par', max: 1 },
  { key: 'yards', label: 'Yards', max: 4 },
  { key: 'strokeIndex', label: 'Index', max: 2 },
];

function TeeForm({ groupId, course }: { groupId: string; course: Course }) {
  const theme = useTheme();
  const router = useRouter();
  const api = useApi();
  const { busy, error, run } = useAction();
  const [id] = useState(() => randomUUID());
  const source = course.tees.at(-1);
  const [draft, setDraft] = useState(() => draftFrom(source));
  const { holes } = draft;

  const set = (change: Partial<TeeDraft>) => setDraft((old) => ({ ...old, ...change }));
  const setHole = (index: number, change: Partial<Hole>) =>
    setDraft((old) => ({ ...old, holes: old.holes.map((h, i) => (i === index ? { ...h, ...change } : h)) }));
  const setCount = (count: number) =>
    setDraft((old) => ({ ...old, holes: [...old.holes, ...emptyHoles(18)].slice(0, count) }));
  const sum = (key: 'par' | 'yards') => holes.reduce((total, h) => total + (Number(h[key]) || 0), 0);

  const submit = () =>
    run(async () => {
      await api('POST', `/groups/${groupId}/courses/${course.id}/tees`, { id, ...parseTee(draft) });
      router.dismissTo({ pathname: '/groups/[groupId]/courses/[courseId]', params: { groupId, courseId: course.id } });
    });

  return (
    <>
      <Field
        label="Tee name"
        placeholder="For example, White"
        value={draft.name}
        onChangeText={(name) => set({ name })}
        maxLength={50}
      />
      <Segments
        label="Number of holes"
        options={[
          { value: 18, label: '18 holes' },
          { value: 9, label: '9 holes' },
        ]}
        value={holes.length}
        onChange={setCount}
      />
      <View style={styles.pair}>
        <View style={styles.half}>
          <Field
            label="Course rating"
            value={draft.courseRating}
            onChangeText={(courseRating) => set({ courseRating })}
            inputMode="decimal"
            maxLength={4}
          />
        </View>
        <View style={styles.half}>
          <Field
            label="Slope"
            value={draft.slopeRating}
            onChangeText={(slopeRating) => set({ slopeRating })}
            inputMode="numeric"
            maxLength={3}
          />
        </View>
      </View>
      <Txt type="small" color="textSecondary">
        Rating, slope and stroke index are on the scorecard. They&apos;re only needed to play with handicaps.
        {source && ` Pars and indexes are copied from ${source.name}.`}
      </Txt>

      <View style={styles.table}>
        <View style={styles.line}>
          <Txt type="small" color="textSecondary" style={styles.number}>
            Hole
          </Txt>
          {COLUMNS.map((c) => (
            <Txt key={c.key} type="small" color="textSecondary" style={styles.label}>
              {c.label}
            </Txt>
          ))}
        </View>
        {holes.map((hole, i) => (
          <View key={i} style={styles.line}>
            <Txt style={styles.number}>{i + 1}</Txt>
            {COLUMNS.map((c) => (
              <TextInput
                key={c.key}
                aria-label={`Hole ${i + 1} ${c.label.toLowerCase()}`}
                value={hole[c.key]}
                onChangeText={(text) => setHole(i, { [c.key]: text.replace(/\D/g, '') })}
                inputMode="numeric"
                maxLength={c.max}
                selectTextOnFocus
                style={[styles.input, { color: theme.text, backgroundColor: theme.card, borderColor: theme.border }]}
              />
            ))}
          </View>
        ))}
        <View style={styles.line}>
          <Txt style={[styles.number, styles.bold]}>Total</Txt>
          <Txt style={[styles.label, styles.bold]}>{sum('par')}</Txt>
          <Txt style={[styles.label, styles.bold]}>{sum('yards') ? sum('yards').toLocaleString() : ''}</Txt>
          <Txt style={styles.label} />
        </View>
      </View>
      <Txt type="small" color="textSecondary">
        Check these against the scorecard. A tee can&apos;t be changed later, only removed and added again.
      </Txt>
      <ErrorText>{error}</ErrorText>
      <Button title="Add tee" onPress={submit} disabled={busy || !draft.name.trim()} />
    </>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: Spacing.three },
  half: { flex: 1, minWidth: 0 },
  table: { gap: Spacing.two },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  number: { width: 44, textAlign: 'center' },
  label: { flex: 1, textAlign: 'center' },
  bold: { fontWeight: '700' },
  input: { flex: 1, minWidth: 0, height: 44, borderWidth: 1, borderRadius: 8, textAlign: 'center', fontSize: 16 },
});
