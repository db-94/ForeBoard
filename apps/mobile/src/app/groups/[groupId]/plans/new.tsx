import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Calendar } from '@/components/calendar';
import { Button, ErrorText, List, Loading, OptionRow, Screen, Txt } from '@/components/ui';
import { useAction, useApi, useLoad, type CourseSummary } from '@/lib/api';
import { formatDate } from '@/lib/dates';

export default function NewSuggestionScreen() {
  const router = useRouter();
  const api = useApi();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { data, error: loadError, reload } = useLoad<{ courses: CourseSummary[] }>(`/groups/${groupId}/courses`);
  const { busy, error, run } = useAction();
  const [id] = useState(() => randomUUID());
  const [playDate, setPlayDate] = useState<string | null>(null);
  const [courseId, setCourseId] = useState<string | null>(null);

  const submit = () =>
    run(async () => {
      await api('POST', `/groups/${groupId}/suggestions`, {
        id,
        playDate: playDate ?? undefined,
        courseId: courseId ?? undefined,
      });
      router.dismissTo({ pathname: '/groups/[groupId]/plans', params: { groupId } });
    });

  return (
    <Screen>
      <Txt color="textSecondary">Pick a date, a course or both.</Txt>
      <Txt type="heading">{playDate ? formatDate(playDate) : 'Date'}</Txt>
      <Calendar value={playDate} onChange={setPlayDate} />
      <Txt type="heading">Course</Txt>
      {!data ? (
        <Loading error={loadError} retry={reload} />
      ) : (
        <List>
          <OptionRow first title="Decide later" selected={courseId === null} onPress={() => setCourseId(null)} />
          {data.courses.map((course) => (
            <OptionRow
              key={course.id}
              title={course.name}
              detail={course.location ?? undefined}
              selected={courseId === course.id}
              onPress={() => setCourseId(course.id)}
            />
          ))}
        </List>
      )}
      <Button
        title="Add a course"
        kind="secondary"
        onPress={() => router.push({ pathname: '/groups/[groupId]/courses/new', params: { groupId } })}
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Suggest" onPress={submit} disabled={busy || (!playDate && !courseId)} />
    </Screen>
  );
}
