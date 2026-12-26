import type { Trick, TrickList } from '@/types/trickbook';
import { explorePicks, trickPlan } from '../exploreTricks';
import { pickEvent, venueMiles } from '../homePicks';

test('uses sport-specific progress, excludes saved tricks and favors landed prerequisites', () => {
  const lists = [
    {
      tricks: [
        {
          name: 'Ollie',
          trickipediaId: '1',
          checked: 'Complete',
          notes: 'From Trickipedia: Skateboarding - Beginner',
        },
        {
          name: 'Kickflip',
          checked: 'Learning',
          notes: 'From Trickipedia: Skateboarding - Intermediate',
        },
      ],
    },
  ] as TrickList[];
  const plan = trickPlan(['skateboarding', 'mtb'], {}, lists);
  expect(plan.plans).toEqual([
    { category: 'Skateboarding', difficulty: 'Intermediate' },
    { category: 'MTB', difficulty: 'Beginner' },
  ]);
  const entries = ['Kickflip', 'Flip', 'Air', 'Other name'].map((name, i) => ({
    _id: i === 3 ? '1' : String(i + 10),
    name,
    description: 'Tutorial',
    steps: [],
    category: 'Skateboarding',
    difficulty: 'Intermediate',
    progression: { prerequisites: i === 2 ? [{ trickId: '1' }] : [] },
  }));
  expect(explorePicks(entries as Trick[], plan, 0).map((t) => t.name)).toEqual(['Air', 'Flip']);
});
test('manual level overrides auto and generic recommendations start at beginner', () => {
  expect(trickPlan(['bmx'], { bmx: 'Advanced' }, []).plans[0].difficulty).toBe('Advanced');
  expect(trickPlan([], {}, []).plans[0].difficulty).toBe('Beginner');
});
test('prefer a local venue, ignore online coordinates, and preserve saved fallback when location is off', () => {
  const center = { latitude: 40, longitude: -105 };
  const now = Date.UTC(2026, 11, 26);
  const local = {
    _id: 'local',
    slug: 'local',
    title: 'Meetup',
    status: 'scheduled',
    startAt: '2026-12-28',
    sports: ['bmx'],
    venue: { lat: 40.1, lng: -105 },
  };
  const away = { ...local, _id: 'saved', venue: { lat: 42, lng: -105 } };
  const events = [away, { ...local, isOnline: true }, local];
  expect(pickEvent(events, ['saved'], ['bmx'], now, center)).toBe(local);
  expect(pickEvent(events, ['saved'], ['bmx'], now)).toBe(away);
  expect(venueMiles({ ...local, venue: { lat: 200, lng: 1 } }, center)).toBeUndefined();
});
