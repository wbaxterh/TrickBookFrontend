/**
 * Home Screen (Dashboard)
 * Action-oriented dashboard for quick access to core features
 *
 * Layout:
 * - Header: Avatar + "Yo, {name}!" + messages icon (badge) + settings icon
 * - Next session: editable rider focus
 * - Personalized films, events and nearby spots
 */

import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AskKaori } from '@/components/home/AskKaori';
import { Discover } from '@/components/home/Discover';
import { ExploreTricks } from '@/components/home/ExploreTricks';
import { NearbySpots } from '@/components/home/NearbySpots';
import { NextSession } from '@/components/home/NextSession';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import { Avatar, CountBadge, IconButton } from '@/components/ui';
import { colors as brandColors } from '@/constants/colors';
import { apiClient } from '@/lib/api/client';
import { type FeedPost, getUserPosts } from '@/lib/api/feed';
import { getUnreadCount } from '@/lib/api/messages';
import { loadUserTrickLists } from '@/lib/api/trickbook';
import { ownCover } from '@/lib/homePicks';
import type { Point } from '@/lib/nearby';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import type { Goal } from '@/lib/riderFocus';
import { unfinished } from '@/lib/riderFocus';
import { useAuthStore } from '@/lib/stores/authStore';
import type { TrickList } from '@/types/trickbook';

interface Bot {
  _id: string;
  name: string;
  bio?: string;
  imageUri?: string;
  botCharacter?: string;
}

export default function HomeScreen() {
  const id = useAuthStore((state) => state.user?.id || state.user?._id);
  return id ? <RiderHome key={id} account={id} /> : null;
}
function RiderHome({ account }: { account: string }) {
  const { theme, colors, isDark } = useThemeContext();
  const { user, token } = useAuthStore();

  const [trickLists, setTrickLists] = useState<TrickList[]>([]);
  const [listError, setListError] = useState(false);
  const request = useRef(0);
  const refreshLists = useCallback(async () => {
    if (!token) return;
    const id = ++request.current;
    try {
      const data = await loadUserTrickLists(account, token);
      if (id === request.current) {
        setTrickLists(data);
        setListError(false);
      }
    } catch {
      if (id === request.current) setListError(true);
    }
  }, [account, token]);
  useFocusEffect(
    useCallback(() => {
      refreshLists();
      return () => {
        request.current++;
      };
    }, [refreshLists]),
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [companion, setCompanion] = useState<Bot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [focus, setFocus] = useState<Goal | null>(null);
  const [spotCover, setSpotCover] = useState<string>();
  const [position, setPosition] = useState<Point>();
  const [eventCover, setEventCover] = useState<string>();
  const [filmCover, setFilmCover] = useState<string>();
  const [uploads, setUploads] = useState<FeedPost[]>([]);
  const sport = user?.sports?.[0];
  useFocusEffect(
    useCallback(() => {
      let live = true;
      if (!refreshing)
        getUserPosts(account, { limit: 12 }).then(({ posts }) => {
          if (live) setUploads(posts || []);
        });
      return () => {
        live = false;
      };
    }, [account, refreshing]),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const kaori = companion?.botCharacter === 'kaori' ? companion : null;
  const searching = searchQuery.trim().length > 0;

  // Fetch data on mount
  const fetchData = useCallback(async () => {
    if (!token) return;

    try {
      const [unreadData, botsData] = await Promise.all([
        getUnreadCount().catch(() => 0),
        apiClient.get<Bot[]>('/bot-chat/bots').catch(() => []),
      ]);

      setUnreadCount(unreadData);
      setLoading(false);

      const bots = Array.isArray(botsData) ? botsData : [];
      setCompanion(
        bots.find((bot) => /kaori/i.test(bot.botCharacter ?? bot.name)) || bots[0] || null,
      );
    } catch (_error) {
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchData(), refreshLists()]);
    setRefreshing(false);
  }, [fetchData, refreshLists]);

  // Extract current goals from trick lists
  const next = listError ? undefined : unfinished(trickLists)[0];
  const trickCover =
    ownCover(uploads, account, sport, next?.name) ?? ownCover(uploads, account, sport);

  // Get user display name and avatar
  const displayName = user?.name || 'Rider';
  const avatarEmoji = user?.riderProfile?.avatarIcon?.emoji || '🛹';
  const isPremium = user?.subscription?.plan === 'premium';

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
        edges={['top']}
      >
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            style={styles.headerLeft}
            onPress={() =>
              router.push({
                pathname: '/(tabs)/profile/[userId]',
                params: { userId: user?.id || user?._id || '', from: 'home' },
              })
            }
          >
            <Avatar
              size="lg"
              imageUri={user?.imageUri}
              name={displayName}
              emoji={avatarEmoji}
              isVerified={isPremium}
            />
            <Text style={[styles.greeting, { color: theme.text }]}>
              Yo,{' '}
              <Text style={{ color: isDark ? brandColors.primary : brandColors.primaryText }}>
                {displayName.split(' ')[0]}
              </Text>
              !
            </Text>
          </Pressable>

          <View style={styles.headerRight}>
            <IconButton
              icon={showSearch ? 'close' : 'search-outline'}
              variant="secondary"
              onPress={() => {
                setShowSearch(!showSearch);
                setSearchQuery('');
              }}
            />
            <View style={styles.iconWithBadge}>
              <IconButton
                icon="chatbubble-outline"
                variant="secondary"
                onPress={() => router.push('/(tabs)/homies/conversations')}
              />
              {unreadCount > 0 && (
                <View style={styles.badgePosition}>
                  <CountBadge count={unreadCount} />
                </View>
              )}
            </View>
            <IconButton
              icon="settings-outline"
              variant="secondary"
              onPress={() => router.push('/profile/settings')}
            />
          </View>
        </View>

        {kaori && !showSearch ? (
          <AskKaori bot={kaori} account={account} />
        ) : (
          <View style={styles.searchBar}>
            <Ionicons name="search" size={20} color={theme.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: theme.text }]}
              placeholder="Search TrickBook"
              autoFocus={showSearch}
              placeholderTextColor={theme.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
              </Pressable>
            )}
          </View>
        )}

        {searching ? (
          <GlobalSearch query={searchQuery} />
        ) : (
          <>
            <View style={styles.sectionPadded}>
              <NextSession
                covers={{
                  tricks: trickCover,
                  events: eventCover,
                  videos: filmCover,
                  spots: spotCover,
                }}
                onFocus={setFocus}
                account={account}
                sport={user?.sports?.[0]}
                onboarding={user?.onboarding}
                next={next}
              />
              {listError && focus === 'tricks' && (
                <Pressable accessibilityRole="button" onPress={refreshLists}>
                  <Text style={{ color: theme.text, paddingVertical: 14 }}>
                    Couldn’t load your lists. Tap to retry.
                  </Text>
                </Pressable>
              )}
            </View>

            <NearbySpots
              onPosition={setPosition}
              key={sport || 'all'}
              sports={user?.sports}
              refreshing={refreshing}
              onCover={setSpotCover}
              featured={focus === 'spots'}
            />
            <Discover
              onEventCover={setEventCover}
              onFilmCover={setFilmCover}
              account={account}
              sports={user?.sports}
              position={position}
              refreshing={refreshing}
            />
            <ExploreTricks
              sports={user?.sports}
              levels={user?.riderProfile?.trickLevels}
              lists={trickLists}
              refreshing={refreshing}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconWithBadge: {
    position: 'relative',
  },
  badgePosition: {
    position: 'absolute',
    top: -2,
    right: -2,
    zIndex: 1,
  },
  greeting: {
    fontSize: 24,
    fontWeight: '700',
  },
  searchBar: {
    marginHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(127,127,127,0.12)',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 20,
  },
  searchInput: { flex: 1, fontSize: 16 },
  sectionPadded: {
    paddingHorizontal: 20,
    marginBottom: 16,
  },
});
