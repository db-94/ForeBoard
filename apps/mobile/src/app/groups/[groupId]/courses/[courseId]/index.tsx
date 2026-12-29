import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { Scorecard } from '@/components/scorecard';
import { Button, ErrorText, Loading, Screen, Txt } from '@/components/ui';
import { useLoad, type Course } from '@/lib/api';

export default function CourseScreen() {
  const router = useRouter();
  const { groupId, courseId } = useLocalSearchParams<{ groupId: string; courseId: string }>();
  const { data: course, error, reload } = useLoad<Course>(`/groups/${groupId}/courses/${courseId}`);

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
            <Scorecard key={tee.id} tee={tee} />
          ))}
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
