import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { Scorecard } from '@/components/scorecard';
import { Button, ErrorText, Loading, Screen, Txt } from '@/components/ui';
import { useAction, useApi, useLoad, type Course, type Tee } from '@/lib/api';
import { confirm } from '@/lib/confirm';

export default function CourseScreen() {
  const router = useRouter();
  const { groupId, courseId } = useLocalSearchParams<{ groupId: string; courseId: string }>();
  const { data: course, error, reload } = useLoad<Course>(`/groups/${groupId}/courses/${courseId}`);
  const api = useApi();
  const removing = useAction();

  const remove = async (tee: Tee) => {
    const message = 'New rounds can’t use it. Rounds already played from it keep their scores.';
    if (!(await confirm(`Remove the ${tee.name} tee?`, message, 'Remove'))) return;
    await removing.run(async () => {
      await api('DELETE', `/groups/${groupId}/courses/${courseId}/tees/${tee.id}`);
      await reload();
    });
  };

  return (
    <Screen>
      {!course ? (
        <Loading error={error} retry={reload} />
      ) : (
        <>
          <Stack.Screen options={{ title: course.name }} />
          <ErrorText>{error}</ErrorText>
          {course.location && <Txt color="textSecondary">{course.location}</Txt>}
          {course.tees.length === 0 && (
            <Txt color="textSecondary">No tees yet. A round needs a tee, so its pars and yardages are known.</Txt>
          )}
          {course.tees.map((tee) => (
            <Scorecard key={tee.id} tee={tee} onRemove={() => remove(tee)} disabled={removing.busy} />
          ))}
          <ErrorText>{removing.error}</ErrorText>
          <Button
            title="Add a tee"
            onPress={() =>
              router.push({ pathname: '/groups/[groupId]/courses/[courseId]/new-tee', params: { groupId, courseId } })
            }
          />
        </>
      )}
    </Screen>
  );
}
