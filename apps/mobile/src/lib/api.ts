import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { useSignedIn } from './session';

// An Android emulator reaches the computer it runs on at 10.0.2.2.
const LOCAL_URL = `http://${Platform.OS === 'android' ? '10.0.2.2' : 'localhost'}:8787`;
const BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? LOCAL_URL : '');

export interface Player {
  id: string;
  displayName: string;
  role: 'admin' | 'member';
  isGuest: boolean;
  isYou: boolean;
  handicapIndex: number | null;
}
export interface Group {
  id: string;
  name: string;
  players: Player[];
}
export interface GroupSummary {
  id: string;
  name: string;
  role: 'admin' | 'member';
}
export interface Invite {
  id: string;
  token: string;
  expiresAt: string;
}
export interface Me {
  displayName: string | null;
  handicapIndex: number | null;
}

export interface CourseSummary {
  id: string;
  name: string;
  location: string | null;
}
export interface Hole {
  number: number;
  par: number;
  strokeIndex: number | null;
  yards: number | null;
}
export interface Tee {
  id: string;
  name: string;
  courseRating: number | null;
  slopeRating: number | null;
  holes: Hole[];
}
export interface Course extends CourseSummary {
  tees: Tee[];
}
export type Vote = 'yes' | 'maybe' | 'no';
export interface Suggestion {
  id: string;
  courseId: string | null;
  /** YYYY-MM-DD */
  playDate: string | null;
  /** The names of who voted for each. */
  votes: Record<Vote, string[]>;
  myVote: Vote | null;
  canRemove: boolean;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

async function request<T>(token: string, method: Method, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE_URL + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach ForeBoard. Check your connection and try again.");
  }
  const text = await response.text();
  let value;
  try {
    value = text ? JSON.parse(text) : undefined;
  } catch {
    // Not from our API, such as a proxy's error page.
  }
  if (!response.ok) throw new Error(value?.message ?? 'Something went wrong. Try again.');
  return value as T;
}

/** Sends requests as the signed-in person. */
export function useApi() {
  const { token } = useSignedIn();
  return useCallback(
    <T = void,>(method: Method, path: string, body?: unknown) => request<T>(token, method, path, body),
    [token],
  );
}

/** Loads `path` each time the screen comes into view, keeping the old data while it refreshes. */
export function useLoad<T>(path: string) {
  const api = useApi();
  const [state, setState] = useState<{ data?: T; error?: string }>({});

  const reload = useCallback(async () => {
    try {
      const data = await api<T>('GET', path);
      setState({ data });
    } catch (error) {
      setState((old) => ({ data: old.data, error: (error as Error).message }));
    }
  }, [api, path]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return { ...state, reload };
}

/** Runs an action once at a time, holding its error for the screen to show. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return { busy, error, run };
}
