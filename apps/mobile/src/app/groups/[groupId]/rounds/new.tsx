import type { Format } from '@foreboard/shared';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Calendar } from '@/components/calendar';
import { Button, ErrorText, List, Loading, OptionRow, Screen, Segments, Txt } from '@/components/ui';
import { useAction, useApi, useLoad, type Course, type CourseSummary, type Group } from '@/lib/api';
import { formatDate, today } from '@/lib/dates';
import { formatHandicap } from '@/lib/handicap';

export default function NewRoundScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const group = useLoad<Group>(`/groups/${groupId}`);
  const courses = useLoad<{ courses: CourseSummary[] }>(`/groups/${groupId}/courses`);
  if (!group.data || !courses.data) {
    const retry = () => {
      void group.reload();
      void courses.reload();
    };
    return (
      <Screen>
        <Loading error={group.error ?? courses.error} retry={retry} />
      </Screen>
    );
  }
  return <RoundForm group={group.data} courses={courses.data.courses} />;
}

function RoundForm({ group, courses }: { group: Group; courses: CourseSummary[] }) {
  const router = useRouter();
  const api = useApi();
  const { busy, error, run } = useAction();
  const groupId = group.id;
  const [id] = useState(() => randomUUID());
  const [playDate, setPlayDate] = useState(today);
  const [pickingDate, setPickingDate] = useState(false);
  const [courseId, setCourseId] = useState<string | null>(courses.length === 1 ? courses[0].id : null);
  const [teeId, setTeeId] = useState<string | null>(null);
  const [format, setFormat] = useState<Format>('stroke');
  const [scoring, setScoring] = useState<'gross' | 'net'>('gross');
  const [side, setSide] = useState<'solo' | 'pairs'>('solo');
  // In the order they were picked, which is what makes the pairs.
  const [playerIds, setPlayerIds] = useState(() => group.players.filter((p) => p.isYou).map((p) => p.id));

  const pairs = side === 'pairs';
  const nameOf = (playerId: string) => group.players.find((p) => p.id === playerId)?.displayName;
  const pairNames = Array.from({ length: Math.ceil(playerIds.length / 2) }, (_, i) =>
    playerIds.slice(i * 2, i * 2 + 2).map(nameOf),
  );
  const missing = !courseId
    ? 'Pick a course.'
    : !teeId
      ? 'Pick a tee.'
      : playerIds.length === 0
        ? 'Pick who is playing.'
        : pairs && playerIds.length % 2 === 1
          ? 'Pairs need an even number of players.'
          : undefined;

  const toggle = (playerId: string) =>
    setPlayerIds((old) => (old.includes(playerId) ? old.filter((p) => p !== playerId) : [...old, playerId]));

  const submit = () =>
    run(async () => {
      await api('POST', `/groups/${groupId}/rounds`, {
        id,
        teeId,
        playDate,
        format,
        useHandicap: scoring === 'net',
        bestBall: pairs,
        players: playerIds.map((playerId, i) => ({
          playerId,
          teamNumber: pairs ? Math.floor(i / 2) + 1 : undefined,
        })),
      });
      router.replace({ pathname: '/groups/[groupId]/rounds/[roundId]', params: { groupId, roundId: id } });
    });

  return (
    <Screen>
      <Txt type="heading">Date</Txt>
      <Button title={formatDate(playDate)} kind="secondary" onPress={() => setPickingDate(!pickingDate)} />
      {pickingDate && (
        <Calendar
          allowPast
          value={playDate}
          onChange={(date) => {
            if (date) setPlayDate(date);
            setPickingDate(false);
          }}
        />
      )}

      <Txt type="heading">Course</Txt>
      {courses.length > 0 ? (
        <List>
          {courses.map((course, i) => (
            <OptionRow
              key={course.id}
              first={i === 0}
              title={course.name}
              detail={course.location ?? undefined}
              selected={courseId === course.id}
              onPress={() => {
                if (courseId !== course.id) setTeeId(null);
                setCourseId(course.id);
              }}
            />
          ))}
        </List>
      ) : (
        <>
          <Txt color="textSecondary">A round needs a course with a tee.</Txt>
          <Button
            title="Add a course"
            kind="secondary"
            onPress={() => router.push({ pathname: '/groups/[groupId]/courses/new', params: { groupId } })}
          />
        </>
      )}
      {courseId && <Tees key={courseId} groupId={groupId} courseId={courseId} value={teeId} onChange={setTeeId} />}

      <Txt type="heading">Scoring</Txt>
      <Segments
        label="Format"
        options={[
          { value: 'stroke', label: 'Stroke play' },
          { value: 'stableford', label: 'Stableford' },
        ]}
        value={format}
        onChange={setFormat}
      />
      <Segments
        label="Handicaps"
        options={[
          { value: 'gross', label: 'No handicaps' },
          { value: 'net', label: 'Use handicaps' },
        ]}
        value={scoring}
        onChange={setScoring}
      />
      <Segments
        label="Teams"
        options={[
          { value: 'solo', label: 'Individual' },
          { value: 'pairs', label: 'Best ball pairs' },
        ]}
        value={side}
        onChange={setSide}
      />

      <Txt type="heading">Players</Txt>
      {pairs && <Txt color="textSecondary">Players are paired in the order you pick them.</Txt>}
      <List>
        {group.players.map((player, i) => (
          <OptionRow
            key={player.id}
            multiple
            first={i === 0}
            title={player.displayName}
            detail={
              scoring === 'net'
                ? player.handicapIndex === null
                  ? 'No handicap set'
                  : `Handicap ${formatHandicap(player.handicapIndex)}`
                : undefined
            }
            selected={playerIds.includes(player.id)}
            onPress={() => toggle(player.id)}
          />
        ))}
      </List>
      {pairs &&
        pairNames.map((names, i) => (
          <Txt key={i} type="small">
            Pair {i + 1}: {names.join(' and ')}
          </Txt>
        ))}

      <ErrorText>{error}</ErrorText>
      {missing && (
        <Txt type="small" color="textSecondary">
          {missing}
        </Txt>
      )}
      <Button title="Start round" onPress={submit} disabled={busy || !!missing} />
    </Screen>
  );
}

function Tees({
  groupId,
  courseId,
  value,
  onChange,
}: {
  groupId: string;
  courseId: string;
  value: string | null;
  onChange: (teeId: string) => void;
}) {
  const router = useRouter();
  const { data: course, error, reload } = useLoad<Course>(`/groups/${groupId}/courses/${courseId}`);
  if (!course) return <Loading error={error} retry={reload} />;
  return (
    <>
      <Txt type="heading">Tee</Txt>
      {course.tees.length > 0 ? (
        <List>
          {course.tees.map((tee, i) => (
            <OptionRow
              key={tee.id}
              first={i === 0}
              title={tee.name}
              detail={`${tee.holes.length} holes · Par ${tee.holes.reduce((sum, h) => sum + h.par, 0)}`}
              selected={value === tee.id}
              onPress={() => onChange(tee.id)}
            />
          ))}
        </List>
      ) : (
        <Button
          title="Add a tee"
          kind="secondary"
          onPress={() =>
            router.push({ pathname: '/groups/[groupId]/courses/[courseId]/new-tee', params: { groupId, courseId } })
          }
        />
      )}
    </>
  );
}
