import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getSpots, loadMapPins } from '@/lib/api/spots';
import { nearbyBounds, nearbyPicks, type Point, radiusMiles } from '@/lib/nearby';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { goalRoute } from '@/lib/riderFocus';

type Status = 'checking' | 'permission' | 'settings' | 'unavailable' | 'error' | 'ready';
const hints = {
  checking: 'Finding parks and spots…',
  permission: 'Find spots and events close to you.',
  settings: 'Allow location in Settings to see nearby spots.',
  unavailable: 'Couldn’t get your location. Check Location Services.',
  error: 'Couldn’t load nearby spots.',
  ready: `No spot photos within ${radiusMiles} miles. Explore the map for more.`,
};

export function NearbySpots({
  sports,
  refreshing,
  onCover,
  onPosition,
  featured,
}: {
  sports?: string[];
  refreshing: boolean;
  onCover: (uri?: string) => void;
  onPosition: (position?: Point) => void;
  featured: boolean;
}) {
  const { theme } = useThemeContext();
  const [status, setStatus] = useState<Status>('checking');
  const [spots, setSpots] = useState<ReturnType<typeof nearbyPicks>>([]);
  const [fallback, setFallback] = useState<string>();
  const request = useRef(0);
  const permissionOpen = useRef(false);
  const sport = sports?.[0];
  const load = useCallback(
    async (ask = false) => {
      if (permissionOpen.current) return;
      const id = ++request.current;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let failure: Status = 'unavailable';
      const clear = (reason: Status) => {
        if (request.current === id) {
          if (reason !== 'error') onPosition(undefined);
          setSpots([]);
          setStatus(reason);
        }
      };
      try {
        if (ask) {
          permissionOpen.current = true;
          setStatus('checking');
        }
        const permission = await (ask
          ? Location.requestForegroundPermissionsAsync()
          : Location.getForegroundPermissionsAsync());
        if (request.current !== id) return;
        if (!permission.granted) return clear(permission.canAskAgain ? 'permission' : 'settings');
        setStatus('checking');
        const cached = await Location.getLastKnownPositionAsync({
          maxAge: 120000,
          requiredAccuracy: 1500,
        });
        const position =
          cached ??
          (await Promise.race([
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error('Location timeout')), 10000);
            }),
          ]));
        if (request.current !== id) return;
        failure = 'error';
        onPosition({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        const pins = await loadMapPins(nearbyBounds(position.coords));
        if (request.current === id) {
          setSpots(nearbyPicks(pins, position.coords, sports || []));
          setStatus('ready');
        }
      } catch {
        clear(failure);
      } finally {
        if (timer) clearTimeout(timer);
        if (ask) permissionOpen.current = false;
      }
    },
    [sports, onPosition],
  );
  useFocusEffect(
    useCallback(() => {
      if (refreshing) return;
      void load();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        request.current++;
        sub.remove();
      };
    }, [load, refreshing]),
  );
  const first = spots[0]?.imageURL;
  useEffect(() => {
    if (!featured || first || status === 'checking') return;
    let live = true;
    getSpots({ category: 'park', sportType: sport, sort: 'rating', order: 'desc', limit: 8 }).then(
      ({ spots: parks }) => {
        if (live)
          setFallback(parks.find((p) => p.imageURL?.startsWith('https://'))?.imageURL ?? undefined);
      },
    );
    return () => {
      live = false;
    };
  }, [featured, first, status, sport]);
  useEffect(() => {
    onCover(first ?? fallback);
  }, [onCover, first, fallback]);
  const browse = () => router.navigate(goalRoute('spots', sport));
  return (
    <View style={{ marginBottom: 12 }}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Spots near you
        </Text>
        <Pressable accessibilityRole="button" style={styles.tap} onPress={browse}>
          <Text style={{ color: theme.text }}>Open map →</Text>
        </Pressable>
      </View>
      {spots.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        >
          {spots.slice(0, 6).map((spot) => (
            <Pressable
              key={spot._id}
              style={{ width: 232 }}
              accessibilityRole="button"
              onPress={() => router.push(`/(tabs)/spots/${spot._id}`)}
            >
              <View style={styles.frame}>
                <Image
                  style={StyleSheet.absoluteFill}
                  source={{ uri: spot.imageURL }}
                  onError={() => setSpots((old) => old.filter((s) => s.imageURL !== spot.imageURL))}
                />
                <View style={styles.badge}>
                  <Ionicons name="location" color="#ffef48" size={15} />
                  <Text style={styles.distance}>
                    {spot.miles < 0.1 ? '<0.1' : spot.miles.toFixed(1)} mi
                  </Text>
                </View>
              </View>
              <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>
                {spot.name}
              </Text>
              <Text style={{ color: theme.textSecondary }} numberOfLines={1}>
                {[spot.city, spot.state].filter(Boolean).join(', ')}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={[styles.empty, { backgroundColor: theme.surface }]}>
          <Text style={{ color: theme.textSecondary, lineHeight: 20 }}>{hints[status]}</Text>
          {status !== 'checking' && status !== 'ready' && (
            <Pressable
              accessibilityRole="button"
              style={styles.tap}
              onPress={() =>
                status === 'settings' ? Linking.openSettings() : load(status === 'permission')
              }
            >
              <Text style={{ color: theme.text, fontWeight: '700' }}>
                {status === 'settings'
                  ? 'Open Settings'
                  : status === 'permission'
                    ? 'Use my location'
                    : 'Try again'}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  title: { fontWeight: '800', letterSpacing: -0.5, fontSize: 20 },
  tap: { minHeight: 44, justifyContent: 'center' },
  rail: { gap: 12, paddingHorizontal: 20 },
  frame: { height: 142, borderRadius: 15, overflow: 'hidden', backgroundColor: '#202124' },
  badge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    backgroundColor: '#101114e6',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  distance: { color: '#fff', fontWeight: '700', fontSize: 13 },
  name: { fontSize: 16, fontWeight: '700', marginTop: 7, marginBottom: 3 },
  empty: { marginHorizontal: 20, borderRadius: 14, padding: 15 },
});
