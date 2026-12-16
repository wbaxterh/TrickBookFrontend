import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SoftAskSheet } from '@/components/notifications/SoftAskSheet';
import { ENDPOINTS } from '@/constants/api';
import { track } from '@/lib/analytics';
import { apiClient } from '@/lib/api/client';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/authStore';

const sports = {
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
const goals = {
  tricks: 'Learn tricks',
  spots: 'Find spots',
  events: 'Find events',
  videos: 'Watch videos',
};
type Profile = { id: string; sports?: string[]; onboarding?: { status: string } };

export function RiderSetup({ notificationsReady }: { notificationsReady: boolean }) {
  const { theme, colors } = useThemeContext();
  const [view, setView] = useState<'loading' | 'invite' | 'form' | 'closed'>('loading');
  const [picks, setPicks] = useState<string[]>([]);
  const [goal, setGoal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const lock = useRef(false);
  useEffect(() => {
    active.current = true;
    let cancelled = false;
    apiClient
      .get<Profile>(ENDPOINTS.user.me, { timeout: 8000 })
      .then((profile) => {
        if (cancelled) return;
        if (
          !profile.id ||
          profile.sports?.length ||
          ['completed', 'skipped'].includes(profile.onboarding?.status ?? '')
        ) {
          setView('closed');
          return;
        }
        const pending = profile.onboarding?.status === 'pending';
        setView(pending ? 'form' : 'invite');
        track(pending ? 'onboarding_shown' : 'onboarding_invited').catch(() => {});
      })
      .catch(() => {
        if (!cancelled) setView('closed');
      });
    return () => {
      active.current = false;
      cancelled = true;
    };
  }, []);
  async function submit(skip: boolean) {
    if (lock.current || (!skip && !picks.length)) return;
    lock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await apiClient.put<Profile>(
        `${ENDPOINTS.user.me}/onboarding`,
        skip ? { skipped: true } : { sports: picks, goal },
        { timeout: 8000 },
      );
      if (!active.current) return;
      if (
        result.onboarding?.status !== (skip ? 'skipped' : 'completed') ||
        (!skip && !picks.every((id) => result.sports?.includes(id)))
      )
        throw new Error('Unconfirmed preferences');
    } catch (error) {
      if (!active.current) return;
      lock.current = false;
      setBusy(false);
      if (skip || (error as { status?: number }).status === 409) setView('closed');
      else setFailed(true);
      track('onboarding_save_failed').catch(() => {});
      return;
    }
    setView('closed');
    track(
      skip ? 'onboarding_skipped' : 'onboarding_saved',
      skip ? {} : { sport_count: picks.length, goal: goal ?? 'none' },
    ).catch(() => {});
    if (skip) return;
    useAuthStore.getState().updateUser({ sports: picks });
    const sport = picks[0];
    const pathname =
      goal === 'tricks'
        ? '/(tabs)/trickbook'
        : goal === 'events'
          ? '/(tabs)/events'
          : goal === 'videos'
            ? '/(tabs)/media'
            : '/(tabs)/spots';
    router.navigate({
      pathname,
      params: { sport, tab: goal === 'videos' ? 'couch' : 'trickipedia' },
    });
  }
  if (view === 'closed') return <SoftAskSheet ready={notificationsReady} />;
  if (view === 'loading') return null;
  if (view === 'invite')
    return (
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: theme.surface }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 }}>
          <Pressable
            disabled={busy}
            accessibilityRole="button"
            style={{ flex: 1, paddingVertical: 14 }}
            onPress={() => {
              setView('form');
              track('onboarding_shown').catch(() => {});
            }}
          >
            <Text style={{ fontWeight: '700', color: theme.text }}>
              Pick your sports for better recommendations
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            style={{ padding: 14 }}
            onPress={() => submit(true)}
          >
            <Text style={{ color: theme.text }}>Not now</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  function choice(id: string, label: string, selected: boolean, onPress: () => void) {
    return (
      <Pressable
        key={id}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        disabled={busy}
        onPress={onPress}
        style={{
          minHeight: 46,
          justifyContent: 'center',
          borderRadius: 12,
          borderWidth: 1,
          borderColor: theme.border,
          backgroundColor: selected ? colors.primary : theme.surface,
          paddingHorizontal: 14,
        }}
      >
        <Text style={{ color: selected ? '#111' : theme.text, fontWeight: '600' }}>
          {selected ? '✓ ' : ''}
          {label}
        </Text>
      </Pressable>
    );
  }
  return (
    <Modal visible animationType="slide" onRequestClose={() => submit(true)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
        <ScrollView contentContainerStyle={{ padding: 22, gap: 16 }}>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 30, fontWeight: '900', color: theme.text }}
          >
            What do you ride?
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 16 }}>
            Pick all that fit. We’ll start with your first pick.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {Object.entries(sports).map(([id, label]) =>
              choice(id, label, picks.includes(id), () =>
                setPicks((old) => (old.includes(id) ? old.filter((s) => s !== id) : [...old, id])),
              ),
            )}
          </View>
          <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>
            What are you here for? (Optional)
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {Object.entries(goals).map(([id, label]) =>
              choice(id, label, goal === id, () => setGoal(goal === id ? null : id)),
            )}
          </View>
        </ScrollView>
        {failed && (
          <Text accessibilityRole="alert" style={{ paddingHorizontal: 20, color: theme.text }}>
            Your choices didn’t save. Try again or skip for now.
          </Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, gap: 15 }}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => submit(true)}
            style={{ paddingVertical: 15 }}
          >
            <Text style={{ color: theme.text }}>Skip for now</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy || !picks.length}
            onPress={() => submit(false)}
            style={{
              flex: 1,
              backgroundColor: colors.primary,
              opacity: picks.length ? 1 : 0.5,
              borderRadius: 12,
              padding: 15,
            }}
          >
            <Text style={{ color: '#111', fontWeight: '800', textAlign: 'center' }}>
              {busy ? 'Saving…' : failed ? 'Try again' : 'Save & continue'}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
