import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { stage } from './config';
import { cache } from './device';
import { useSignedIn } from './session';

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

const RETRY_DELAY = 10_000;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export class ApiError extends Error {
  /** `status` is undefined when the API couldn't be reached. */
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Whether the API understood and said no, so that asking again would get the same answer. */
export const isRefusal = (error: unknown) =>
  error instanceof ApiError && [400, 403, 404, 409, 422].includes(error.status!);

type GetToken = (rejected?: string) => Promise<string>;

async function request<T>(getToken: GetToken, method: Method, path: string, body?: unknown): Promise<T> {
  const token = await getToken();
  let response = await send(token, method, path, body);
  // A token can be refused early, such as when this device's clock is wrong. Try once with a new one.
  if (response.status === 401) response = await send(await getToken(token), method, path, body);
  const text = await response.text();
  let value;
  try {
    value = text ? JSON.parse(text) : undefined;
  } catch {
    // Not from our API, such as a proxy's error page.
  }
  if (!response.ok) throw new ApiError(value?.message ?? 'Something went wrong. Try again.', response.status);
  return value as T;
}

async function send(token: string, method: Method, path: string, body?: unknown) {
  try {
    return await fetch(stage!.apiUrl + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach ForeBoard. Check your connection and try again.");
  }
}

/** Sends requests as the signed-in person. */
export function useApi() {
  const { id, getToken } = useSignedIn();
  // Always the latest getToken, without giving screens a new function to reload for.
  const latest = useRef(getToken);
  useEffect(() => {
    latest.current = getToken;
  });
  return useCallback(
    <T = void,>(method: Method, path: string, body?: unknown) =>
      request<T>((rejected) => latest.current(rejected), method, path, body),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- another person needs a fresh start
    [id],
  );
}

/**
 * Loads `path` each time the screen comes into view, keeping the old data while it refreshes.
 * With `offline`, starts from the copy kept on this device. Don't use that to fill in a form, which
 * could then save old values over newer ones.
 */
export function useLoad<T>(path: string, { offline = false } = {}) {
  const api = useApi();
  const { id } = useSignedIn();
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const failed = useRef(false);

  const reload = useCallback(async () => {
    try {
      const data = await api<T>('GET', path);
      failed.current = false;
      setState({ data });
      if (offline) void cache.write(id, path, data);
    } catch (error) {
      failed.current = true;
      const gone = offline && isRefusal(error); // such as a group they are no longer in
      if (gone) void cache.clear(id, path);
      setState((old) => ({ data: gone ? undefined : old.data, error: (error as Error).message }));
    }
  }, [api, id, offline, path]);

  useEffect(() => {
    if (!offline) return;
    void cache.read<T>(id, path).then((data) => {
      if (data) setState((old) => (old.data ? old : { ...old, data }));
    });
  }, [id, offline, path]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      if (!offline) return;
      // Notices when the signal comes back.
      const timer = setInterval(() => failed.current && void reload(), RETRY_DELAY);
      return () => clearInterval(timer);
    }, [offline, reload]),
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
  return { busy, error, run, clear: () => setError(undefined) };
}
