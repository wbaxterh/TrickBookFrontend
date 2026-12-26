import { act, create } from 'react-test-renderer';
import { apiClient } from '@/lib/api/client';
import { queuePrompt } from '@/lib/kaoriChat';
import Kaori from '../../../../app/kaori';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ botId: 'aaaaaaaaaaaaaaaaaaaaaaaa', turn: 'request-id' }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'request-id' }));
jest.mock('@/lib/stores/authStore', () => {
  const state = { user: { id: 'test' } };
  return { useAuthStore: Object.assign((selector) => selector(state), { getState: () => state }) };
});
jest.mock('@/lib/providers/ThemeProvider', () => ({ useThemeContext: () => ({ theme: {} }) }));
jest.mock('@/components/chat/RichContentCards', () => ({}));
jest.mock('@/lib/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
let screen;
async function launch(count, remaining) {
  queuePrompt('test', 'aaaaaaaaaaaaaaaaaaaaaaaa', 'Try a boardslide');
  apiClient.get.mockResolvedValue({
    usage: {
      text: { remaining, limit: 20, resetsAt: new Date(Date.now() + 3600000).toISOString() },
    },
    limit: 5,
    threads: Array.from({ length: count }, (_, i) => ({
      _id: String(i),
      title: `Session ${i}`,
      updatedAt: new Date().toISOString(),
    })),
  });
  await act(async () => {
    screen = create(<Kaori />);
  });
}
afterEach(() => {
  act(() => screen.unmount());
  jest.clearAllMocks();
});
test('a Home submission creates one turn and shows the reply', async () => {
  apiClient.post.mockResolvedValue({
    threadId: 'first',
    userMessage: { _id: '1', type: 'user', message: 'Try a boardslide' },
    botMessage: { _id: '2', type: 'bot', message: 'Start on a low box.' },
  });
  await launch(2, 19);
  expect(apiClient.post).toHaveBeenCalledTimes(1);
  expect(screen.root.findByProps({ children: 'Start on a low box.' })).toBeTruthy();
});
test('full free library offers previous chats without generating a reply', async () => {
  await launch(5, 20);
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(JSON.stringify(screen.toJSON())).toContain('Session 4');
});
test('declining AI sharing preserves the draft and makes no submission', async () => {
  confirmUse.mockResolvedValueOnce(false);
  await launch(2, 19);
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(screen.root.findByProps({ accessibilityLabel: 'Message Kaori' }).props.value).toBe(
    'Try a boardslide',
  );
});
test('empty daily balance preserves the incoming draft without sending', async () => {
  await launch(0, 0);
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(screen.root.findByProps({ accessibilityLabel: 'Message Kaori' }).props.value).toBe(
    'Try a boardslide',
  );
});

import { confirmUse } from '@/lib/riderConsent';

jest.mock('@/lib/riderConsent', () => ({ confirmUse: jest.fn(async () => true) }));
