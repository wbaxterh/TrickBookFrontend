import type { TrickList } from '@/types/trickbook';

export const sports = {
  skateboarding: 'Skateboarding',
  snowboarding: 'Snowboarding',
  skiing: 'Skiing',
  bmx: 'BMX',
  mtb: 'Mountain biking',
  scooter: 'Scooter',
  rollerblading: 'Rollerblading',
  surfing: 'Surfing',
  wakeboarding: 'Wakeboarding',
};
export const goals = {
  tricks: 'Learn tricks',
  spots: 'Find spots',
  events: 'Find events',
  videos: 'Watch videos',
};
export type Goal = keyof typeof goals;
export type Onboarding = { status: string; goal?: string | null };
export function isGoal(value: unknown): value is Goal {
  return typeof value === 'string' && Object.hasOwn(goals, value);
}
export function sportLabel(sport?: string) {
  return sport && Object.hasOwn(sports, sport) ? sports[sport as keyof typeof sports] : undefined;
}

// A fresh request key lets a mounted tab honor the same destination after manual changes.
export function goalRoute(goal: Goal, sport?: string) {
  const pathname = (
    {
      tricks: '/(tabs)/trickbook',
      spots: '/(tabs)/spots',
      events: '/(tabs)/events',
      videos: '/(tabs)/media',
    } as const
  )[goal];
  return {
    pathname,
    params: {
      sport: sportLabel(sport) ? sport : '',
      focusRequest: String(Date.now()),
      ...(goal === 'videos' ? { tab: 'couch' } : goal === 'tricks' ? { tab: 'trickipedia' } : {}),
    },
  };
}

export function unfinished(lists: TrickList[]) {
  return lists
    .flatMap((list) =>
      (list.tricks || []).flatMap((item) => {
        if (
          !list._id ||
          !item._id ||
          !item.name?.trim() ||
          item.name === 'Unknown Trick' ||
          item.checked === 'Complete' ||
          item.checked === 'Completed' ||
          item.status === 'Mastered' ||
          item.status === 'Landed'
        )
          return [];
        return [
          {
            id: item._id,
            listId: list._id,
            listName: list.name,
            name: item.name,
            learning: item.checked === 'Learning' || item.status === 'Learning',
            time:
              Date.parse(
                item.updatedAt || item.createdAt || list.updatedAt || list.createdAt || '',
              ) || 0,
          },
        ];
      }),
    )
    .sort((a, b) => Number(b.learning) - Number(a.learning) || b.time - a.time);
}

export function focusFor(
  onboarding: Onboarding | null | undefined,
  hasTricks: boolean,
  override?: Goal | null,
) {
  if (override) return override;
  if (onboarding?.status === 'completed' && isGoal(onboarding.goal)) return onboarding.goal;
  return hasTricks ? 'tricks' : null;
}
