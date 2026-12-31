import { createContext, use, useEffect, useState, type PropsWithChildren } from 'react';

import { storage } from './storage';

export interface Session {
  name: string;
  token: string;
}

const KEY = 'foreboard.session';

/** The stand-in sign-in for the local API. Cognito replaces it; release builds don't offer it. */
export const canSignInLocally = __DEV__;

const localSession = (name: string): Session => ({
  name,
  token: `local.${encodeURIComponent(name.toLowerCase())}`,
});

interface SessionValue {
  /** Undefined until the saved session has been read. */
  session: Session | null | undefined;
  signIn: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>();

  useEffect(() => {
    storage
      .get(KEY)
      .then((saved) => setSession(saved ? JSON.parse(saved) : null))
      .catch(() => setSession(null));
  }, []);

  const value: SessionValue = {
    session,
    signIn: async (name) => {
      const next = localSession(name);
      await storage.set(KEY, JSON.stringify(next));
      setSession(next);
    },
    signOut: async () => {
      await storage.remove(KEY);
      setSession(null);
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
  const { session } = useSession();
  if (!session) throw new Error('Not signed in');
  return session;
}
