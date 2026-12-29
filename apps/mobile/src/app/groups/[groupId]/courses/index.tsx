import { useLocalSearchParams, useRouter } from 'expo-router';

import { Button, ErrorText, List, Loading, Row, Screen, Txt } from '@/components/ui';
import { useLoad, type CourseSummary } from '@/lib/api';

export default function CoursesScreen() {
  const router = useRouter();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { data, error, reload } = useLoad<{ courses: CourseSummary[] }>(`/groups/${groupId}/courses`);

  return (
    <Screen>
      {!data ? (
        <Loading error={error} retry={reload} />
      ) : (
        <>
          <ErrorText>{error}</ErrorText>
          {data.courses.length > 0 ? (
            <List>
              {data.courses.map((course, i) => (
                <Row
                  key={course.id}
                  first={i === 0}
                  title={course.name}
                  detail={course.location ?? undefined}
                  href={{ pathname: '/groups/[groupId]/courses/[courseId]', params: { groupId, courseId: course.id } }}
                />
              ))}
            </List>
          ) : (
            <Txt color="textSecondary">Add the courses your group plays, then their tees and scorecards.</Txt>
          )}
          <Button
            title="Add a course"
            onPress={() => router.push({ pathname: '/groups/[groupId]/courses/new', params: { groupId } })}
          />
        </>
      )}
    </Screen>
  );
}
