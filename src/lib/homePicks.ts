import type { CouchVideo } from './api/couch';
import type { TrickEvent } from './api/events';
import type { FeedPost } from './api/feed';
import { distanceMiles, type Point } from './nearby';

export function ownCover(posts: FeedPost[], account: string, sport?: string, trick?: string) {
  const mine = posts.filter(
    (p) =>
      p.userId === account && (!p.user?._id || p.user._id === account) && p.visibility === 'public',
  );
  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const target = normalize(trick || '');
  // A profile's default sport isn't evidence that a trick belongs to it.
  const ordered = trick
    ? mine.filter(
        (p) =>
          target.length >= 3 &&
          (p.tricks?.some((t) => typeof t === 'string' && normalize(t) === target) ||
            ` ${normalize(p.caption || '')} `.includes(` ${target} `)),
      )
    : mine.filter((p) => !sport || p.sportTypes?.includes(sport));
  return ordered
    .map((p) => p.signedThumbnailUrl || p.thumbnailUrl || p.imageUrls?.[0])
    .find((uri) => uri?.startsWith('https://'));
}
export function venueMiles(event: TrickEvent, center?: Point) {
  const { lat, lng } = event.venue ?? {};
  if (
    !center ||
    event.isOnline ||
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0)
  )
    return undefined;
  return distanceMiles(center, { latitude: lat, longitude: lng });
}
export function pickEvent(
  events: TrickEvent[],
  saved: string[],
  sports: string[],
  now = Date.now(),
  center?: Point,
) {
  const distance = (event: TrickEvent) => Math.min(101, venueMiles(event, center) ?? 101);
  const score = (e: TrickEvent) =>
    saved.includes(e._id) ? 2 : e.sports?.some((s) => sports.includes(s)) ? 1 : 0;
  return events
    .filter(
      (e) =>
        e.slug &&
        ['scheduled', 'upcoming', 'ongoing'].includes(e.status || '') &&
        Date.parse(e.startAt || '') <= now + 90 * 86400000 &&
        Date.parse(e.endAt || e.startAt || '') >= now &&
        (!sports.length || score(e) > 0),
    )
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        score(b) - score(a) ||
        Date.parse(a.startAt!) - Date.parse(b.startAt!),
    )[0];
}

export type Signal = 'opened' | 'played' | 'finished' | 'seen';
export type History = Record<
  string,
  { signal: Signal; sports: string[]; at: number; producer?: string }
>;
const weight = { opened: 1, played: 3, finished: 6, seen: 0 };
export const catalogSport = (s: string) => (s === 'surfing' ? 'surf' : s);
export function record(history: History, video: CouchVideo, signal: Signal): History {
  const prev = history[video._id];
  if (
    prev &&
    (prev.signal === 'seen' || (signal !== 'seen' && weight[prev.signal] >= weight[signal]))
  )
    return history;
  return {
    ...history,
    [video._id]: {
      signal,
      sports: (video.sportTypes || []).map(catalogSport),
      at: Date.now(),
      producer:
        typeof video.producedBy === 'string' ? video.producedBy.trim().toLowerCase() : undefined,
    },
  };
}
export function recommend(
  videos: CouchVideo[],
  sports: string[],
  history: History,
  now = Date.now(),
) {
  const affinity = new Map(sports.map((s, i) => [catalogSport(s), i === 0 ? 10 : 7]));
  const producers = new Map<string, number>();
  for (const row of Object.values(history)) {
    const decay = 2 ** (-Math.max(0, now - row.at) / (30 * 86400000));
    if (row.producer)
      producers.set(row.producer, (producers.get(row.producer) || 0) + weight[row.signal] * decay);
    for (const sport of row.sports)
      affinity.set(sport, (affinity.get(sport) || 0) + weight[row.signal] * decay);
  }
  const unique = new Map(videos.map((v) => [v._id, v]));
  const score = (v: CouchVideo) =>
    (typeof v.producedBy === 'string'
      ? Math.min(5, producers.get(v.producedBy.trim().toLowerCase()) || 0)
      : 0) +
    Math.max(0, ...(v.sportTypes || []).map((s) => affinity.get(catalogSport(s)) || 0)) -
    (history[v._id] ? 12 : 0);
  const ranked = [...unique.values()]
    .filter(
      (v) =>
        v.isPublished &&
        v.type === 'film' &&
        (v.duration || 0) >= 1200 &&
        (!v.availabilityStatus || v.availabilityStatus === 'available') &&
        (v.bunnyVideoId ||
          v.driveFileId ||
          v.youtubeUrl?.match(
            /(?:youtu\.be\/|youtube\.com\/(?:watch\?.*v=|embed\/|live\/))[\w-]{11}/,
          )) &&
        !['finished', 'seen'].includes(history[v._id]?.signal),
    )
    .sort((a, b) => score(b) - score(a));
  // Give another interest a turn before a long run of the same sport.
  const alt = ranked.findIndex(
    (v, i) => i >= 2 && v.sportTypes?.[0] !== ranked[0]?.sportTypes?.[0] && score(v) > 0,
  );
  if (alt > 2) ranked.splice(2, 0, ...ranked.splice(alt, 1));
  return ranked.slice(0, 8);
}
