import type { ScoredRound } from '@foreboard/shared';
import { useFocusEffect } from 'expo-router';
import { createContext, use, useCallback, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { useApi, type Hole } from './api';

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

interface RoundsValue {
  rounds: Record<string, Round>;
  /** Scores not yet known to be saved, by round path and then player and hole. */
  pending: Record<string, Record<string, Entry>>;
  /** Why the last save or load of a round failed, cleared by the next that works. */
  saveErrors: Record<string, string | undefined>;
  loadErrors: Record<string, string | undefined>;
  load: (path: string) => Promise<void>;
  record: (path: string, playerId: string, holeNumber: number, strokes: number | null) => void;
}
const RoundsContext = createContext<RoundsValue | null>(null);

/**
 * Holds rounds and the scores waiting to be sent. It sits above the screens, so leaving the score
 * screen doesn't lose what hasn't been sent. It is only in memory: closing the app does lose it.
 */
export function RoundsProvider({ children }: PropsWithChildren) {
  const api = useApi();
  const [rounds, setRounds] = useState<RoundsValue['rounds']>({});
  const [pending, setPending] = useState<RoundsValue['pending']>({});
  const [saveErrors, setSaveErrors] = useState<RoundsValue['saveErrors']>({});
  const [loadErrors, setLoadErrors] = useState<RoundsValue['loadErrors']>({});
  const requests = useRef({ started: 0, shown: {} as Record<string, number> });

  const load = useCallback(
    async (path: string) => {
      const request = ++requests.current.started;
      let round: Round;
      try {
        round = await api<Round>('GET', path);
      } catch (error) {
        setLoadErrors((old) => ({ ...old, [path]: (error as Error).message }));
        throw error;
      }
      // A slow answer must not replace a newer one.
      if (request < (requests.current.shown[path] ?? 0)) return;
      requests.current.shown[path] = request;
      setRounds((old) => ({ ...old, [path]: round }));
      setLoadErrors((old) => ({ ...old, [path]: undefined }));
    },
    [api],
  );

  const record: RoundsValue['record'] = (path, playerId, holeNumber, strokes) => {
    const entry = { playerId, holeNumber, strokes, recordedAt: new Date().toISOString() };
    setPending((old) => ({ ...old, [path]: { ...old[path], [keyOf(entry)]: entry } }));
  };

  useEffect(() => {
    const waiting = Object.entries(pending);
    if (waiting.length === 0) return;
    let timer: ReturnType<typeof setTimeout>;
    let replaced = false;

    // Sending an entry twice is harmless, so any failure just sends the round's entries again.
    const sendRound = async (path: string, entries: Record<string, Entry>) => {
      try {
        const scores = Object.values(entries);
        for (let i = 0; i < scores.length; i += BATCH) {
          await api('POST', `${path}/scores`, { scores: scores.slice(i, i + BATCH) });
        }
        await load(path);
      } catch (error) {
        setSaveErrors((old) => ({ ...old, [path]: (error as Error).message }));
        return false;
      }
      setSaveErrors((old) => ({ ...old, [path]: undefined }));
      setPending(({ [path]: current = {}, ...others }) => {
        // Keeps anything entered while this was being sent.
        const left = Object.entries(current).filter(([key, entry]) => entries[key] !== entry);
        return left.length ? { ...others, [path]: Object.fromEntries(left) } : others;
      });
      return true;
    };
    const send = async () => {
      const sent = await Promise.all(waiting.map(([path, entries]) => sendRound(path, entries)));
      if (sent.includes(false) && !replaced) timer = setTimeout(send, RETRY_DELAY);
    };

    timer = setTimeout(send, SAVE_DELAY);
    return () => {
      replaced = true;
      clearTimeout(timer);
    };
  }, [api, load, pending]);

  return <RoundsContext value={{ rounds, pending, saveErrors, loadErrors, load, record }}>{children}</RoundsContext>;
}

/** A round with this phone's unsent scores included, refreshed while the screen is in view. */
export function useRound(groupId: string, roundId: string) {
  const value = use(RoundsContext);
  if (!value) throw new Error('useRound needs a RoundsProvider');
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
    unsent: Object.keys(unsent).length,
    saveError: value.saveErrors[path],
    record: (playerId: string, holeNumber: number, strokes: number | null) =>
      value.record(path, playerId, holeNumber, strokes),
  };
}
