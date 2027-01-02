import type { ScoredRound } from '@foreboard/shared';
import { useFocusEffect } from 'expo-router';
import { createContext, use, useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { View } from 'react-native';

import { useTheme } from '@/constants/theme';

import { isRefusal, useApi, type Hole } from './api';
import { cache, unsentStore } from './device';
import { useSignedIn } from './session';

export interface Round extends ScoredRound {
  id: string;
  courseName: string;
  teeName: string;
  /** YYYY-MM-DD */
  playDate: string;
  useHandicap: boolean;
  holes: Hole[];
  /** Null when you aren't playing in it. */
  myPlayerId: string | null;
  canScore: boolean;
}

interface Entry {
  playerId: string;
  holeNumber: number;
  /** Null means picked up. */
  strokes: number | null;
  recordedAt: string;
}

const SAVE_DELAY = 500; // gathers quick taps into one request
const RETRY_DELAY = 10_000;
const REFRESH_DELAY = 30_000;
const BATCH = 200; // the most the API takes at once

const keyOf = (entry: { playerId: string; holeNumber: number }) => `${entry.playerId}:${entry.holeNumber}`;

/** By round path, and then player and hole. */
type Pending = Record<string, Record<string, Entry>>;

interface RoundsValue {
  rounds: Record<string, Round>;
  /** Scores the API isn't yet known to have. */
  pending: Pending;
  /** Whether the pending scores are safely on this device. */
  stored: boolean;
  /** Why the last save or load of a round failed, cleared by the next that works. */
  saveErrors: Record<string, Error | undefined>;
  loadErrors: Record<string, Error | undefined>;
  load: (path: string) => Promise<void>;
  record: (path: string, playerId: string, holeNumber: number, strokes: number | null) => void;
  /** Gives up on a round's unsent scores. */
  discard: (path: string) => void;
}
const RoundsContext = createContext<RoundsValue | null>(null);

/**
 * Holds rounds and the scores waiting to be sent. Both are also kept on the device, so a round that
 * was opened before can be scored without signal, and closing the app loses nothing. Scores are sent
 * while the app is open.
 */
export function RoundsProvider({ children }: PropsWithChildren) {
  const api = useApi();
  const theme = useTheme();
  const { id: personId } = useSignedIn();
  const [rounds, setRounds] = useState<RoundsValue['rounds']>({});
  // Undefined until read from the device, as anything entered before then would replace it.
  const [pending, setPending] = useState<Pending>();
  const [stored, setStored] = useState(true);
  const [saveErrors, setSaveErrors] = useState<RoundsValue['saveErrors']>({});
  const [loadErrors, setLoadErrors] = useState<RoundsValue['loadErrors']>({});
  const requests = useRef({ started: 0, shown: {} as Record<string, number> });

  const showSaved = useCallback(
    async (path: string) => {
      const saved = await cache.read<Round>(personId, path);
      if (saved) setRounds((old) => (old[path] ? old : { ...old, [path]: saved }));
    },
    [personId],
  );

  useEffect(() => {
    void unsentStore.read<Pending>(personId).then((saved = {}) => {
      setPending(saved);
      Object.keys(saved).forEach((path) => void showSaved(path));
    });
  }, [personId, showSaved]);

  useEffect(() => {
    if (pending) void unsentStore.write(personId, pending).then(setStored);
  }, [pending, personId]);

  const load = useCallback(
    async (path: string) => {
      const request = ++requests.current.started;
      if (!(path in requests.current.shown)) void showSaved(path);
      let round: Round;
      try {
        round = await api<Round>('GET', path);
      } catch (error) {
        if (isRefusal(error)) void cache.clear(personId, path);
        setLoadErrors((old) => ({ ...old, [path]: error as Error }));
        throw error;
      }
      // A slow answer must not replace a newer one.
      if (request < (requests.current.shown[path] ?? 0)) return;
      requests.current.shown[path] = request;
      setRounds((old) => ({ ...old, [path]: round }));
      setLoadErrors((old) => ({ ...old, [path]: undefined }));
      void cache.write(personId, path, round);
    },
    [api, personId, showSaved],
  );

  const record: RoundsValue['record'] = (path, playerId, holeNumber, strokes) => {
    const entry = { playerId, holeNumber, strokes, recordedAt: new Date().toISOString() };
    setPending((old) => ({ ...old, [path]: { ...old?.[path], [keyOf(entry)]: entry } }));
  };

  const discard = (path: string) => {
    setPending(({ [path]: _, ...others } = {}) => others);
    setSaveErrors((old) => ({ ...old, [path]: undefined }));
  };

  useEffect(() => {
    let waiting = Object.entries(pending ?? {});
    if (waiting.length === 0) return;
    let timer: ReturnType<typeof setTimeout>;
    let replaced = false;

    // Answers false to try again. Sending an entry twice is harmless, so that sends them all. What the
    // API refuses is kept, but not sent again until the app restarts or another score is entered.
    const sendRound = async (path: string, entries: Record<string, Entry>) => {
      try {
        const scores = Object.values(entries);
        for (let i = 0; i < scores.length; i += BATCH) {
          await api('POST', `${path}/scores`, { scores: scores.slice(i, i + BATCH) });
        }
        await load(path);
      } catch (error) {
        setSaveErrors((old) => ({ ...old, [path]: error as Error }));
        return isRefusal(error);
      }
      setSaveErrors((old) => ({ ...old, [path]: undefined }));
      setPending(({ [path]: current = {}, ...others } = {}) => {
        // Keeps anything entered while this was being sent.
        const left = Object.entries(current).filter(([key, entry]) => entries[key] !== entry);
        return left.length ? { ...others, [path]: Object.fromEntries(left) } : others;
      });
      return true;
    };
    const send = async () => {
      const done = await Promise.all(waiting.map(([path, entries]) => sendRound(path, entries)));
      waiting = waiting.filter((_, i) => !done[i]);
      if (waiting.length && !replaced) timer = setTimeout(send, RETRY_DELAY);
    };

    timer = setTimeout(send, SAVE_DELAY);
    return () => {
      replaced = true;
      clearTimeout(timer);
    };
  }, [api, load, pending]);

  if (!pending) return <View style={{ flex: 1, backgroundColor: theme.background }} />;
  return (
    <RoundsContext value={{ rounds, pending, stored, saveErrors, loadErrors, load, record, discard }}>
      {children}
    </RoundsContext>
  );
}

function useRounds() {
  const value = use(RoundsContext);
  if (!value) throw new Error('This needs a RoundsProvider');
  return value;
}

/** Every round with scores that haven't been sent. */
export function useUnsent() {
  const { pending, rounds, saveErrors } = useRounds();
  return Object.entries(pending).map(([path, entries]) => {
    const [, , groupId, , roundId] = path.split('/');
    return {
      groupId,
      roundId,
      courseName: rounds[path]?.courseName,
      count: Object.keys(entries).length,
      /** False while the first try is still under way. */
      failed: !!saveErrors[path],
    };
  });
}

/** A round with this device's unsent scores included, refreshed while the screen is in view. */
export function useRound(groupId: string, roundId: string) {
  const value = useRounds();
  const { load } = value;
  const path = `/groups/${groupId}/rounds/${roundId}`;
  // A failure is kept in loadErrors.
  const reload = useCallback(() => load(path).catch(() => {}), [load, path]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      const timer = setInterval(() => void reload(), REFRESH_DELAY);
      return () => clearInterval(timer);
    }, [reload]),
  );

  const saved = value.rounds[path];
  const unsent = value.pending[path] ?? {};
  const round: Round | undefined = saved && {
    ...saved,
    scores: [...saved.scores.filter((s) => !(keyOf(s) in unsent)), ...Object.values(unsent)],
  };
  return {
    round,
    error: value.loadErrors[path],
    reload,
    /** For RoundStatus. */
    status: {
      error: value.loadErrors[path],
      unsent: Object.keys(unsent).length,
      saveError: value.saveErrors[path],
      stored: value.stored,
      discard: () => value.discard(path),
    },
    record: (playerId: string, holeNumber: number, strokes: number | null) =>
      value.record(path, playerId, holeNumber, strokes),
  };
}
