import { createContext, use, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import * as cognito from './cognito';
import { stage, stageName } from './config';
import { cache } from './device';
import { storage } from './storage';

export interface Session {
  /** Which person this is. */
  id: string;
  /** Their email, or their name in the stand-in sign-in. */
  account: string;
}

const KEY = `foreboard.session.${stageName}`;
// Kept apart from the session because phones limit how much one entry can hold.
const REFRESH_KEY = `foreboard.refresh.${stageName}`;
const EARLY = 60_000; // renews a token this long before it expires

/** The stand-in for the local API: any name signs in as that person. */
const localToken = (name: string) => `local.${encodeURIComponent(name.toLowerCase())}`;

interface SessionValue {
  /** Undefined until the saved session has been read. */
  session: Session | null | undefined;
  /** Why someone was signed out without asking to be. */
  notice?: string;
  signInLocally: (name: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** A token for the API. `rejected` is one the API has just refused, to be replaced. */
  getToken: (rejected?: string) => Promise<string>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>();
  const [notice, setNotice] = useState<string>();
  // Access tokens are only held in memory, and renewed with the saved refresh token.
  const tokens = useRef<cognito.Tokens | null>(null);
  const renewing = useRef<Promise<string> | null>(null);
  // Goes up at each sign-in and sign-out, so a slow renewal can't touch the next person's session.
  const turn = useRef(0);

  useEffect(() => {
    storage
      .get(KEY)
      .then((saved) => setSession(saved ? JSON.parse(saved) : null))
      .catch(() => setSession(null));
  }, []);

  const start = async (next: Session) => {
    await storage.set(KEY, JSON.stringify(next));
    setNotice(undefined);
    setSession(next);
  };

  const end = async (reason?: string) => {
    turn.current++;
    tokens.current = null;
    renewing.current = null;
    await storage.remove(KEY);
    await storage.remove(REFRESH_KEY);
    if (session) await cache.clear(session.id);
    setNotice(reason);
    setSession(null);
  };

  const renew = async () => {
    const started = turn.current;
    try {
      const refreshToken = await storage.get(REFRESH_KEY);
      if (!refreshToken) throw new cognito.CognitoError('NotAuthorizedException', '');
      const fresh = await cognito.refresh(refreshToken);
      if (started !== turn.current) throw new Error('Signed out');
      tokens.current = fresh;
      return fresh.accessToken;
    } catch (error) {
      if (started !== turn.current) throw error;
      // Only when Cognito refuses. Without signal, people stay signed in.
      if (error instanceof cognito.CognitoError && error.code === 'NotAuthorizedException') {
        await end('Your sign-in has expired. Sign in again.');
        throw new Error('Your sign-in has expired. Sign in again.');
      }
      throw error;
    }
  };

  const value: SessionValue = {
    session,
    notice,
    signInLocally: (name) => start({ id: localToken(name), account: name }),
    signIn: async (email, password) => {
      const { refreshToken, ...fresh } = await cognito.signIn(email, password);
      turn.current++;
      renewing.current = null;
      tokens.current = fresh;
      await storage.set(REFRESH_KEY, refreshToken);
      await start({ id: cognito.userId(fresh.accessToken), account: email.trim().toLowerCase() });
    },
    signOut: async () => {
      const refreshToken = await storage.get(REFRESH_KEY);
      await end();
      // Stops the saved token working elsewhere. Signing out still works without signal.
      if (refreshToken) void cognito.revoke(refreshToken).catch(() => {});
    },
    getToken: async (rejected) => {
      if (!stage?.cognito) return session!.id;
      const current = tokens.current;
      if (current && current.accessToken !== rejected && current.expiresAt - EARLY > Date.now()) {
        return current.accessToken;
      }
      // Several requests can want a token at once. They share one renewal.
      const mine = (renewing.current ??= renew());
      try {
        return await mine;
      } finally {
        if (renewing.current === mine) renewing.current = null;
      }
    },
  };
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}

/** For screens, which only show once someone has signed in. */
export function useSignedIn() {
  const { session, getToken } = useSession();
  if (!session) throw new Error('Not signed in');
  // The stand-in sign-in uses a name, which is a good first guess at a display name.
  return { ...session, getToken, suggestedName: stage?.cognito ? '' : session.account };
}
