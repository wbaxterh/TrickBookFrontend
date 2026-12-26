import type { PurchasesPackage } from 'react-native-purchases';
import Purchases from 'react-native-purchases';
import { apiClient } from '@/lib/api/client';
import { useAuthStore } from '@/lib/stores/authStore';

jest.mock('@/lib/api/client', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('@/lib/stores/authStore', () => {
  const state = { user: { id: 'rider' }, updateUser: jest.fn() };
  return { useAuthStore: { getState: () => state } };
});
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    isConfigured: async () => true,
    getAppUserID: async () => 'alias',
    getCustomerInfo: async () => ({ entitlements: { active: {} } }),
    purchasePackage: jest.fn(),
    restorePurchases: jest.fn(),
  },
}));
const previous = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_fixture';
const { transact } = require('../storeBilling') as typeof import('../storeBilling');
if (previous === undefined) delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
else process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = previous;
const free = { account: 'rider', appUserID: 'alias', canBuy: true, premium: false, provider: null };
const paid = { ...free, canBuy: false, premium: true, provider: 'stripe' };
const offer = {
  product: { identifier: 'com.thetrickbook.trickbook.plus.monthly', subscriptionPeriod: 'P1M' },
} as PurchasesPackage;
const post = jest.mocked(apiClient.post);
beforeEach(() => jest.clearAllMocks());
test('a web upgrade before a store checkout stops the purchase', async () => {
  post.mockResolvedValueOnce(paid);
  expect(await transact(free, offer)).toEqual(paid);
  expect(Purchases.purchasePackage).not.toHaveBeenCalled();
});
test('only backend confirmation can grant Plus after checkout', async () => {
  post.mockResolvedValueOnce(free).mockResolvedValueOnce(free);
  expect(await transact(free, offer)).toEqual(free);
  expect(Purchases.purchasePackage).toHaveBeenCalledTimes(1);
  expect(useAuthStore.getState().updateUser).not.toHaveBeenCalledWith(
    expect.objectContaining({ subscription: expect.objectContaining({ plan: 'premium' }) }),
  );
});
test('restore refreshes the server without initiating a charge', async () => {
  post.mockResolvedValueOnce(free).mockResolvedValueOnce({ ...paid, provider: 'app_store' });
  expect((await transact(free, null)).premium).toBe(true);
  expect(Purchases.restorePurchases).toHaveBeenCalledTimes(1);
  expect(Purchases.purchasePackage).not.toHaveBeenCalled();
});
test('mismatched account cannot buy', async () => {
  post.mockResolvedValueOnce({ ...free, account: 'other' });
  await expect(transact(free, offer)).rejects.toThrow('Account changed');
  expect(Purchases.purchasePackage).not.toHaveBeenCalled();
});
