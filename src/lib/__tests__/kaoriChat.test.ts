import { apiClient } from '@/lib/api/client';
import { loadLibrary, queuePrompt, sendTurn, takePrompt } from '../kaoriChat';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'opaque-id' }));
jest.mock('@/lib/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
test('Home sends one prompt only to its intended account and companion', () => {
  const id = queuePrompt('me', 'k', 'practice');
  expect(id).not.toContain('practice');
  expect(takePrompt('other', 'k', id)).toBeUndefined();
  expect(takePrompt('me', 'k', id)).toBeUndefined();
  queuePrompt('me', 'k', 'practice');
  expect(takePrompt('me', 'other', id)).toBeUndefined();
  queuePrompt('me', 'k', 'practice');
  const turn = takePrompt('me', 'k', id);
  expect(turn?.message).toBe('practice');
  expect(takePrompt('me', 'k', id)).toBeUndefined();
});
test('no fallback to a second generation after an API failure', async () => {
  jest.mocked(apiClient.get).mockRejectedValueOnce({ status: 503 });
  await expect(loadLibrary('k')).rejects.toMatchObject({ status: 503 });
  jest.mocked(apiClient.post).mockRejectedValueOnce({ status: 408 });
  await expect(sendTurn('k', { turnId: 'id', message: 'ollie' })).rejects.toMatchObject({
    status: 408,
  });
  expect(apiClient.post).toHaveBeenCalledTimes(1);
});
