import { focusFor, goalRoute, unfinished } from '../riderFocus';

test('learning comes first, most recent first within a status, completed tricks are excluded', () => {
  const open = unfinished([
    {
      _id: 'list',
      name: 'Park',
      tricks: [
        { _id: '1', name: 'Ollie', checked: 'Completed' },
        { _id: '2', name: 'Switch', checked: 'Complete' },
        { _id: '3', name: 'Manual', checked: 'To Do', status: 'Mastered' },
        { _id: '4', name: 'Flip', checked: 'Learning', createdAt: '2025-01-01' },
        { _id: '5', name: 'Grind', checked: 'To Do', createdAt: '2026-01-01' },
        { _id: '6', name: 'Slide', checked: 'Learning', updatedAt: '2025-06-01' },
        { _id: '7', name: 'Grab', checked: 'To Do', status: 'Landed' },
      ],
    },
  ]);
  expect(open.map((x) => x.name)).toEqual(['Slide', 'Flip', 'Grind']);
});
test('no map assumption, stale goals do not revive and direct choices win', () => {
  expect(focusFor({ status: 'skipped', goal: 'spots' }, false)).toBeNull();
  expect(focusFor({ status: 'completed', goal: null }, false)).toBeNull();
  expect(focusFor({ status: 'completed', goal: 'constructor' }, true)).toBe('tricks');
  expect(focusFor({ status: 'completed', goal: 'events' }, true)).toBe('events');
  expect(focusFor({ status: 'completed', goal: 'events' }, true, 'videos')).toBe('videos');
  expect(goalRoute('videos', 'bmx')).toMatchObject({
    pathname: '/(tabs)/media',
    params: { sport: 'bmx', tab: 'couch' },
  });
  expect(goalRoute('tricks', 'invalid')).toMatchObject({
    params: { sport: '', tab: 'trickipedia' },
  });
});
