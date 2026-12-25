import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CouchVideo } from './api/couch';
import { type History, record, type Signal } from './homePicks';

const key = (account: string) => `couch:v1:${account}`;
let pending = Promise.resolve();
async function read(account: string): Promise<History> {
  const raw = await AsyncStorage.getItem(key(account));
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !Object.values(parsed).every(
      (v: any) =>
        v &&
        Array.isArray(v.sports) &&
        Number.isFinite(v.at) &&
        ['opened', 'played', 'finished', 'seen'].includes(v.signal),
    )
  )
    throw new Error('Invalid viewing history');
  return parsed;
}
export async function historyFor(account: string) {
  await pending;
  return read(account);
}
// Serialize player callbacks with explicit marks and resets, including rapid navigation.
export function logFilm(account: string, video?: CouchVideo, signal: Signal | 'undo' = 'opened') {
  const task = pending.then(async () => {
    if (!video) {
      await AsyncStorage.removeItem(key(account));
      return {};
    }
    const old = await read(account);
    const next = signal === 'undo' ? { ...old } : record(old, video, signal);
    if (signal === 'undo') delete next[video._id];
    if (next !== old) await AsyncStorage.setItem(key(account), JSON.stringify(next));
    return next;
  });
  pending = task.then(
    () => {},
    () => {},
  );
  return task;
}
