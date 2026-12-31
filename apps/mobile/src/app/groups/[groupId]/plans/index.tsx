import { useLocalSearchParams, useRouter } from 'expo-router';

import { Button, Card, ErrorText, Loading, Screen, Segments, Txt } from '@/components/ui';
import { useAction, useApi, useLoad, type CourseSummary, type Suggestion, type Vote } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { formatDate, today } from '@/lib/dates';

const VOTES: { value: Vote; name: string }[] = [
  { value: 'yes', name: 'Yes' },
  { value: 'maybe', name: 'Maybe' },
  { value: 'no', name: 'No' },
];

export default function PlansScreen() {
  const router = useRouter();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const plans = useLoad<{ suggestions: Suggestion[] }>(`/groups/${groupId}/suggestions`);
  const courses = useLoad<{ courses: CourseSummary[] }>(`/groups/${groupId}/courses`);
  const error = plans.error ?? courses.error;

  if (!plans.data || !courses.data) {
    const retry = () => {
      void plans.reload();
      void courses.reload();
    };
    return (
      <Screen>
        <Loading error={error} retry={retry} />
      </Screen>
    );
  }

  const courseName = (id: string | null) => courses.data!.courses.find((c) => c.id === id)?.name;
  // Soonest first, with undated ones at the end.
  const byDate = [...plans.data.suggestions].sort((a, b) => (a.playDate ?? '9999').localeCompare(b.playDate ?? '9999'));
  const isPast = (s: Suggestion) => s.playDate !== null && s.playDate < today();
  const past = byDate.filter(isPast).reverse();
  const card = (s: Suggestion) => (
    <SuggestionCard key={s.id} groupId={groupId} suggestion={s} course={courseName(s.courseId)} past={isPast(s)} reload={plans.reload} />
  );

  return (
    <Screen>
      <ErrorText>{error}</ErrorText>
      <Button
        title="Suggest a round"
        onPress={() => router.push({ pathname: '/groups/[groupId]/plans/new', params: { groupId } })}
      />
      {byDate.length === past.length && (
        <Txt color="textSecondary">Nothing planned. Suggest a date, a course or both, and the group can vote.</Txt>
      )}
      {byDate.filter((s) => !isPast(s)).map(card)}
      {past.length > 0 && <Txt type="heading">Past</Txt>}
      {past.map(card)}
    </Screen>
  );
}

function SuggestionCard({
  groupId,
  suggestion,
  course,
  past,
  reload,
}: {
  groupId: string;
  suggestion: Suggestion;
  course?: string;
  past: boolean;
  reload: () => Promise<void>;
}) {
  const api = useApi();
  const { busy, error, run } = useAction();
  const path = `/groups/${groupId}/suggestions/${suggestion.id}`;
  const date = suggestion.playDate && formatDate(suggestion.playDate);
  const title = date ?? course ?? 'Course';

  const vote = (response: Vote) =>
    run(async () => {
      await api('PUT', `${path}/vote`, { response });
      await reload();
    });
  const remove = async () => {
    if (!(await confirm(`Remove ${title}?`, 'The votes on it are deleted too.', 'Remove'))) return;
    await run(async () => {
      await api('DELETE', path);
      await reload();
    });
  };

  return (
    <Card>
      <Txt type="heading">{title}</Txt>
      <Txt color="textSecondary">{date ? (course ?? 'Course to be decided') : 'Date to be decided'}</Txt>
      {!past && (
        <Segments
          label={`Your vote on ${title}`}
          options={VOTES.map((v) => ({ value: v.value, label: `${v.name} ${suggestion.votes[v.value].length}` }))}
          value={suggestion.myVote}
          onChange={vote}
          disabled={busy}
        />
      )}
      {VOTES.filter((v) => suggestion.votes[v.value].length > 0).map((v) => (
        <Txt key={v.value} type="small">
          <Txt type="small" color="textSecondary">
            {v.name}:{' '}
          </Txt>
          {suggestion.votes[v.value].join(', ')}
        </Txt>
      ))}
      <ErrorText>{error}</ErrorText>
      {suggestion.canRemove && <Button title="Remove" kind="danger" onPress={remove} disabled={busy} />}
    </Card>
  );
}
