import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { getTrickPage } from '@/lib/api/trickbook';
import { explorePicks, trickPlan } from '@/lib/exploreTricks';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { goalRoute } from '@/lib/riderFocus';
import type { Trick, TrickList } from '@/types/trickbook';

export function ExploreTricks({
  sports,
  levels,
  lists,
  refreshing,
}: {
  sports?: string[];
  levels?: Record<string, string>;
  lists: TrickList[];
  refreshing: boolean;
}) {
  const { theme } = useThemeContext();
  const plan = useMemo(() => trickPlan(sports || [], levels || {}, lists), [sports, levels, lists]);
  const [catalog, setCatalog] = useState<Trick[]>([]);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const query = JSON.stringify(plan.plans);
  useEffect(() => {
    if (refreshing) return;
    const controller = new AbortController();
    const filters: typeof plan.plans = JSON.parse(query);
    setFailed(false);
    Promise.allSettled(filters.map((filter) => getTrickPage(filter, 0, controller.signal))).then(
      (results) => {
        if (controller.signal.aborted) return;
        setCatalog(
          results.flatMap((r) =>
            r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : [],
          ),
        );
        setFailed(results.every((r) => r.status === 'rejected'));
      },
    );
    return () => controller.abort();
  }, [query, refreshing, retry]);
  const picks = explorePicks(catalog, plan);
  if (!picks.length && !failed) return null;
  return (
    <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            flex: 1,
            color: theme.text,
            fontWeight: '800',
            fontSize: 20,
            letterSpacing: -0.5,
          }}
        >
          Explore tricks
        </Text>
        <Pressable
          accessibilityRole="button"
          style={{ minHeight: 48, justifyContent: 'center' }}
          onPress={() => router.navigate(goalRoute('tricks', sports?.[0]))}
        >
          <Text style={{ color: theme.text }}>Trickipedia →</Text>
        </Pressable>
      </View>
      {failed && (
        <Pressable
          accessibilityRole="button"
          style={{ minHeight: 48 }}
          onPress={() => setRetry((n) => n + 1)}
        >
          <Text style={{ color: theme.text }}>Couldn’t load tricks. Tap to retry.</Text>
        </Pressable>
      )}
      {picks.map((t) => (
        <Pressable
          key={t._id}
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: '/(tabs)/trickbook/[trickId]', params: { trickId: t._id } })
          }
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 10,
            borderBottomWidth: 1,
            borderColor: theme.border,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <View
            style={{
              width: 84,
              height: 58,
              backgroundColor: theme.surface,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            <Ionicons name="book-outline" color={theme.textSecondary} size={22} />
            {typeof t.images?.[0] === 'string' && t.images[0].startsWith('https://') && (
              <Image
                source={{ uri: t.images[0] }}
                style={{ width: 84, height: 58, position: 'absolute' }}
              />
            )}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }}>{t.name}</Text>
            <Text style={{ fontSize: 14, color: theme.textSecondary }}>
              {t.category} · {t.difficulty}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
        </Pressable>
      ))}
    </View>
  );
}
