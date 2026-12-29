import { captureCampaign, clearCampaign, signupAttribution } from '../analytics/signup';
import { appleSignIn, googleSignIn, register, requestVerification } from '../api/auth';
import { apiClient } from '../api/client';

jest.mock('../analytics', () => ({ SESSION_ID: 'session-123' }));
jest.mock('../api/client', () => ({ apiClient: { post: jest.fn(), setToken: jest.fn() } }));
jest.mock('@/constants/api', () => ({
  ENDPOINTS: {
    auth: {
      register: '/users',
      requestVerification: '/users/request-verification',
      googleAuth: '/google',
      appleAuth: '/apple',
    },
  },
}));

const post = jest.mocked(apiClient.post);
const data = {
  name: 'Test',
  email: 'test@example.org',
  password: 'test-only',
  challengeId: 'a'.repeat(32),
  verificationCode: '01234567',
};
const expected = {
  sessionId: 'session-123',
  utm_source: 'park',
  utm_medium: 'social post',
  utm_campaign: 'Winter.1',
};
const link =
  'trickbook://welcome?utm_source=park&utm_medium=social+post&utm_campaign=Winter%2E1&email=private&sessionId=spoof#token';

beforeEach(() => {
  clearCampaign();
  post.mockReset();
});

test('only the first valid campaign survives, never the raw link or session override', () => {
  captureCampaign('https://thetrickbook.com.bad/?utm_medium=bad');
  captureCampaign(
    'trickbook://x?utm_source=%zz&utm_medium=name%40example.com&utm_campaign=' + 'a'.repeat(101),
  );
  captureCampaign(link);
  captureCampaign('https://thetrickbook.com/?utm_source=second');
  expect(signupAttribution('session-123')).toEqual(expected);
});

test('requesting a code sends only email and the challenge token', async () => {
  await requestVerification(data.email, 'token');
  expect(post).toHaveBeenCalledWith(
    '/users/request-verification',
    { email: data.email, turnstileToken: 'token' },
    { skipAuth: true },
  );
});

test('email sends the touch and leaves completion to the API', async () => {
  captureCampaign(link);
  post.mockResolvedValueOnce({});
  expect(await register(data)).toMatchObject({ serverTracksSignup: true });
  expect(post).toHaveBeenCalledWith(
    '/users',
    { ...data, signupAttribution: expected },
    { skipAuth: true },
  );
  expect(signupAttribution('new')).toEqual({ sessionId: 'new' });
});

test('only a legacy unknown-field rejection triggers unattributed retry and client completion', async () => {
  post
    .mockRejectedValueOnce({ status: 400, message: '"signupAttribution" is not allowed' })
    .mockResolvedValueOnce({});
  expect(await register(data)).toMatchObject({ serverTracksSignup: false });
  expect(post).toHaveBeenNthCalledWith(2, '/users', data, { skipAuth: true });
});

test.each([400, 500])('no retry on unrelated %i and preserve attribution', async (status) => {
  captureCampaign(link);
  post.mockRejectedValueOnce({ status, message: 'other' });
  await expect(register(data)).rejects.toMatchObject({ status });
  expect(post).toHaveBeenCalledTimes(1);
  expect(signupAttribution('session-123')).toEqual(expected);
});

test.each([
  'google',
  'apple',
])('%s sends attribution to the provider-specific route', async (method) => {
  captureCampaign(link);
  post.mockRejectedValueOnce(new Error('mock'));
  await expect(method === 'apple' ? appleSignIn('id') : googleSignIn('id')).rejects.toThrow('mock');
  expect(post).toHaveBeenCalledWith(
    '/' + method,
    expect.objectContaining({ signupAttribution: expected }),
    { skipAuth: true },
  );
});
