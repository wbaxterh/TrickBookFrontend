import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';
import { Button } from '@/components/ui';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import {
  type Billing,
  configured,
  current,
  monthly,
  storeName,
  sync,
  transact,
} from '@/lib/storeBilling';

export function PlusBilling({ account, premium }: { account: string; premium: boolean }) {
  const { theme } = useThemeContext();
  const fg = { color: theme.text };
  const muted = { color: theme.textSecondary, lineHeight: 20 };
  const [billing, setBilling] = useState<Billing>();
  const [offer, setOffer] = useState<PurchasesPackage | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!configured || !account || lock.current) return;
      let live = true;
      setBusy(true);
      setOffer(null);
      setMessage('');
      (async () => {
        try {
          const data = await sync(account);
          if (!live) return;
          setBilling(data);
          if (data.canBuy && data.appUserID) {
            const plan = await monthly(data);
            if (live) setOffer(plan);
          }
        } catch {
          if (live) setMessage('Couldn’t check your plan. Try again before subscribing.');
        } finally {
          if (live) setBusy(false);
        }
      })();
      return () => {
        live = false;
      };
    }, [account, retry]),
  );
  async function buy(restore: boolean) {
    if (lock.current || busy || !billing || (!restore && !offer)) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      const result = await transact(billing, restore ? null : offer);
      if (!current(account)) return;
      setBilling(result);
      if (!result.premium) {
        setOffer(null);
        setMessage(
          restore
            ? 'No active Plus subscription was restored. Check your store account.'
            : 'Waiting for store confirmation. Check your plan again before retrying.',
        );
      }
    } catch (e) {
      if (!(e as { userCancelled?: boolean }).userCancelled) {
        setOffer(null);
        setMessage(
          'Couldn’t confirm your subscription. Check your plan or restore purchases before trying again.',
        );
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function link(title: string, url: string) {
    return (
      <Pressable
        accessibilityRole="link"
        style={{ minHeight: 44, justifyContent: 'center' }}
        onPress={() => Linking.openURL(url).catch(() => setMessage('Couldn’t open this link.'))}
      >
        <Text style={[fg, { textDecorationLine: 'underline' }]}>{title}</Text>
      </Pressable>
    );
  }
  const active = billing?.premium ?? premium;
  return (
    <View style={{ gap: 10, padding: 16 }}>
      <Text style={[fg, { fontWeight: '800', fontSize: 21 }]}>TrickBook Plus</Text>
      <Text style={muted}>
        Unlimited saved spots and spot lists, 250 Kaori text replies a day and 200 voice replies a
        month.
      </Text>
      {active && (
        <Text style={[fg, { fontWeight: '700' }]}>
          {billing?.willRenew === false && billing.expiresAt
            ? `Access until ${new Date(billing.expiresAt).toLocaleDateString()}`
            : 'Plus active'}
        </Text>
      )}
      {billing?.provider === 'stripe' && (
        <Text style={muted}>Your plan is managed through your TrickBook web account.</Text>
      )}
      {billing?.provider === 'app_store' &&
        link('Manage App Store subscription', 'https://apps.apple.com/account/subscriptions')}
      {billing?.provider === 'play_store' &&
        link(
          'Manage Google Play subscription',
          'https://play.google.com/store/account/subscriptions?sku=trickbook_plus&package=com.thetrickbook.trickbook',
        )}
      {busy && (
        <Text accessibilityLiveRegion="polite" style={muted}>
          Checking with {storeName}…
        </Text>
      )}
      {!active && billing?.canBuy && offer && (
        <>
          <Text style={muted}>
            Auto-renews monthly at {offer.product.priceString} until canceled. Manage or cancel in
            your {storeName} subscriptions before renewal.
          </Text>
          <Button
            fullWidth
            variant="primary"
            disabled={busy}
            onPress={() => buy(false)}
          >{`Subscribe · ${offer.product.priceString}/month`}</Button>
        </>
      )}
      {!active && !busy && !offer && !message && !billing?.provider && (
        <Text style={muted}>In-app subscriptions are currently unavailable.</Text>
      )}
      {billing?.appUserID && billing.canBuy && (
        <Pressable
          disabled={busy}
          accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: 'center' }}
          onPress={() => buy(true)}
        >
          <Text style={fg}>Restore purchases</Text>
        </Pressable>
      )}
      {!!message && (
        <Text accessibilityRole="alert" style={fg}>
          {message}
        </Text>
      )}
      {configured && !busy && (!offer || message) && (
        <Pressable
          accessibilityRole="button"
          style={{ minHeight: 44, justifyContent: 'center' }}
          onPress={() => setRetry((n) => n + 1)}
        >
          <Text style={fg}>Refresh plan</Text>
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
        {link('Terms of use', 'https://thetrickbook.com/terms-conditions')}
        {link('Privacy policy', 'https://thetrickbook.com/privacy-policy')}
      </View>
    </View>
  );
}
