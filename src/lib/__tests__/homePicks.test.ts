import type { CouchVideo } from '../api/couch';
import type { FeedPost } from '../api/feed';
import { historyFor, logFilm } from '../filmHistory';
import { ownCover, pickEvent, recommend, record } from '../homePicks';

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: async (k: string) => store.get(k),
    setItem: async (k: string, v: string) => store.set(k, v),
    removeItem: async (k: string) => store.delete(k),
  };
});
const film = (id: string, sport = 'bmx'): CouchVideo => ({
  _id: id,
  title: id,
  sportTypes: [sport],
  duration: 1500,
  isPublished: true,
  type: 'film',
  bunnyVideoId: id,
});
test('a session never borrows another rider’s footage, private posts or unrelated media', () => {
  const p = {
    userId: 'me',
    visibility: 'public',
    thumbnailUrl: 'https://example.org/post',
    caption: 'Backside 180!',
  } as FeedPost;
  expect(ownCover([p], 'me', 'bmx', 'Backside 180')).toBe(p.thumbnailUrl);
  expect(ownCover([p], 'me', 'bmx', 'Manual')).toBeUndefined();
  expect(
    ownCover(
      [
        { ...p, visibility: 'private' },
        { ...p, userId: 'other' },
      ],
      'me',
    ),
  ).toBeUndefined();
});
test('a saved event beats a closer match, but not when canceled or expired', () => {
  const event = {
    _id: 'a',
    title: 'Jam',
    slug: 'jam',
    sports: ['bmx'],
    status: 'scheduled',
    startAt: '2027-01-02',
  };
  const saved = { ...event, _id: 'b', startAt: '2027-01-03', sports: ['skiing'] };
  const select = (b: typeof event) =>
    pickEvent([event, b], ['b'], ['bmx'], Date.parse('2027-01-01'));
  expect(select(saved)).toBe(saved);
  expect(select({ ...saved, status: 'cancelled' })).toBe(event);
  expect(select({ ...saved, startAt: '2026-01-01' })).toBe(event);
});
test('a film open is not a finish; exclude edits, shorts, unplayable and previously seen titles', () => {
  const a = film('a'),
    b = film('b');
  const h = record({}, a, 'opened');
  expect(
    recommend(
      [
        a,
        b,
        a,
        { ...film('c'), type: 'edit' },
        { ...film('d'), duration: 42 },
        { ...film('e'), bunnyVideoId: undefined },
      ],
      [],
      h,
    ),
  ).toEqual([b, a]);
  expect(recommend([a, b], [], record(h, a, 'seen'))).toEqual([b]);
});
test('recent playback changes ranking and returning users retain account-specific completions', async () => {
  const a = film('watch', 'surf');
  const more = film('more', 'surf');
  const pool = [film('other'), more];
  expect(recommend(pool, ['surfing'], {})).toEqual([more, pool[0]]);
  await Promise.all([
    logFilm('me', a, 'played'),
    logFilm('me', a, 'finished'),
    logFilm('me', a, 'opened'),
  ]);
  expect(recommend([...pool, a], [], await historyFor('me'))).toEqual([more, pool[0]]);
  expect(await historyFor('other')).toEqual({});
  await logFilm('me');
  expect(await historyFor('me')).toEqual({});
});
