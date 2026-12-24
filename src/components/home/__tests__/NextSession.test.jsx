import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { act, create } from 'react-test-renderer';
import { NextSession } from '../NextSession';

jest.mock('@react-native-async-storage/async-storage', () => {
  const values = new Map();
  return {
    getItem: async (key) => values.get(key),
    setItem: jest.fn(async (key, value) => values.set(key, value)),
    removeItem: async (key) => values.delete(key),
  };
});
jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), push: jest.fn() } }));
jest.mock('@/lib/providers/ThemeProvider', () => ({
  useThemeContext: () => ({ theme: {}, colors: {} }),
}));
let screen;
async function launch(account) {
  await act(async () => {
    screen?.unmount();
    screen = create(
      <NextSession
        account={account}
        sport="bmx"
        onboarding={{ status: 'completed', goal: 'events' }}
        next={{ name: 'Manual', id: 't', listName: 'My park', listId: 'l' }}
      />,
    );
  });
}
async function tap(label) {
  let button = screen.root.findByProps({ children: label });
  while (!button.props.onPress) button = button.parent;
  await act(async () => {
    await button.props.onPress();
  });
}
afterEach(() => {
  act(() => screen.unmount());
  screen = null;
});
test('pin survives relaunch only for its rider, unpin restores setup', async () => {
  await launch('a');
  await tap('Browse events');
  expect(router.navigate).toHaveBeenCalledWith(
    expect.objectContaining({
      pathname: '/(tabs)/events',
      params: expect.objectContaining({ sport: 'bmx' }),
    }),
  );
  await tap('Change focus');
  await tap('Learn tricks');
  await tap('Resume trick');
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/(tabs)/trickbook/list/[listId]',
    params: { listId: 'l', focusTrick: 't' },
  });
  await tap('Pin focus on this device');
  await launch('b');
  await tap('Browse events');
  await launch('a');
  await tap('Resume trick');
  await tap('Change focus');
  await tap('Remove pinned focus');
  await launch('a');
  await tap('Browse events');
});
test('failed pin stays temporary and can be undone', async () => {
  await launch('c');
  await tap('Change focus');
  await tap('Watch videos');
  AsyncStorage.setItem.mockRejectedValueOnce(new Error('storage unavailable'));
  await tap('Pin focus on this device');
  expect(screen.root.findByProps({ accessibilityRole: 'alert' })).toBeTruthy();
  await tap('Undo');
  await tap('Browse events');
});
