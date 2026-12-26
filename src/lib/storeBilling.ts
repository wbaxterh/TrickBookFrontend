import { Platform } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { apiClient } from '@/lib/api/client';
import { useAuthStore } from '@/lib/stores/authStore';

export type Billing = {
  account: string;
  appUserID: string | null;
  premium: boolean;
  provider: 'stripe' | 'app_store' | 'play_store' | null;
  canBuy: boolean;
  expiresAt?: string;
  willRenew?: boolean;
};
const ios = Platform.OS === 'ios';
const key = ios
  ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
  : Platform.OS === 'android'
    ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
    : undefined;
export const configured = !!key?.startsWith(ios ? 'appl_' : 'goog_');
export const storeName = ios ? 'App Store' : 'Google Play';
const sku = ios ? 'com.thetrickbook.trickbook.plus.monthly' : 'trickbook_plus:monthly';
export function current(id: string) {
  const u = useAuthStore.getState().user;
  return !!id && (u?.id || u?._id) === id;
}
export async function sync(id: string) {
  if (!current(id)) throw Error('Account changed');
  const data = await apiClient.post<Billing>('/mobile-billing/sync', {});
  if (!current(id) || data.account !== id || typeof data.premium !== 'boolean')
    throw Error('Account changed');
  useAuthStore
    .getState()
    .updateUser({
      subscription: {
        plan: data.premium ? 'premium' : 'free',
        status: data.willRenew === false ? 'canceled' : 'active',
      },
    });
  return data;
}
async function store(b: Billing) {
  if (!configured || !key || !b.appUserID || !current(b.account)) throw Error('Store unavailable');
  // Load the native module only for builds configured for store billing.
  const { default: sdk } = require('react-native-purchases') as typeof import('react-native-purchases');
  if (!(await sdk.isConfigured())) sdk.configure({ apiKey: key, appUserID: b.appUserID });
  else if ((await sdk.getAppUserID()) !== b.appUserID) await sdk.logIn(b.appUserID);
  if ((await sdk.getAppUserID()) !== b.appUserID || !current(b.account))
    throw Error('Account changed');
  return sdk;
}
export async function monthly(b: Billing) {
  const sdk = await store(b);
  const pack = (await sdk.getOfferings()).current?.monthly;
  return pack?.product.identifier === sku && pack.product.subscriptionPeriod === 'P1M'
    ? pack
    : null;
}
let processing = false;
export async function transact(b: Billing, offer: PurchasesPackage | null) {
  if (processing) throw Error('Already in progress');
  processing = true;
  try {
    const fresh = await sync(b.account);
    if (fresh.appUserID !== b.appUserID) throw Error('Account changed');
    if (!fresh.canBuy || fresh.premium) return fresh;
    const sdk = await store(fresh);
    if (offer) {
      if (offer.product.identifier !== sku || offer.product.subscriptionPeriod !== 'P1M')
        throw Error('Offer changed');
      if ((await sdk.getCustomerInfo()).entitlements.active.plus) return sync(b.account);
      if (!current(b.account) || (await sdk.getAppUserID()) !== fresh.appUserID)
        throw Error('Account changed');
      await sdk.purchasePackage(offer);
    } else await sdk.restorePurchases();
    return sync(b.account);
  } finally {
    processing = false;
  }
}
