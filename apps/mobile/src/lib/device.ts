import AsyncStorage from '@react-native-async-storage/async-storage';

import { stageName } from './config';

/**
 * What is kept on this device to work without signal, apart for each person who signs in on it.
 * A person's ID never contains a colon, so one person's keys can't start with another's.
 */
const cacheKey = (personId: string, path: string) => `foreboard.cache.${stageName}:${personId}:${path}`;
const unsentKey = (personId: string) => `foreboard.unsent.${stageName}:${personId}`;

async function read<T>(key: string): Promise<T | undefined> {
  try {
    const text = await AsyncStorage.getItem(key);
    return text === null ? undefined : (JSON.parse(text) as T);
  } catch {
    return undefined;
  }
}

/** Copies of what the API last answered, by path. Losing one is harmless, so failures are ignored. */
export const cache = {
  read: <T>(personId: string, path: string) => read<T>(cacheKey(personId, path)),
  write: (personId: string, path: string, value: unknown) =>
    AsyncStorage.setItem(cacheKey(personId, path), JSON.stringify(value)).catch(() => {}),
  /** Removes `path` and everything under it, or all of a person's copies. */
  clear: async (personId: string, path = '') => {
    try {
      const start = cacheKey(personId, path);
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(keys.filter((key) => key === start || key.startsWith(path ? `${start}/` : start)));
    } catch {
      // Nothing more can be done.
    }
  },
};

let lastWrite: Promise<unknown> = Promise.resolve();

/** Scores waiting to be sent. They outlive signing out, and are sent when the same person returns. */
export const unsentStore = {
  read: <T>(personId: string) => read<T>(unsentKey(personId)),
  /** Answers whether it worked. Writes happen in the order they are asked for. */
  write: (personId: string, value: object): Promise<boolean> => {
    const save = () =>
      Object.keys(value).length
        ? AsyncStorage.setItem(unsentKey(personId), JSON.stringify(value))
        : AsyncStorage.removeItem(unsentKey(personId));
    const write = lastWrite.then(async () => {
      try {
        await save();
      } catch {
        // Most likely full. Scores matter more than copies.
        await cache.clear(personId);
        await save();
      }
    });
    lastWrite = write.catch(() => {});
    return write.then(
      () => true,
      () => false,
    );
  },
};
