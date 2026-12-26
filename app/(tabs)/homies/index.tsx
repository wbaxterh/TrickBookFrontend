/**
 * Homies Screen
 * My Homies list, Find Riders, Pending Requests
 *
 * Features:
 * - Tab toggle: My Homies / Find / Requests
 * - Search homies
 * - Message button on each homie
 * - Accept/Decline requests
 */

import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { track } from '@/lib/analytics';
import { apiClient } from '@/lib/api/client';
import {
  acceptHomieRequest,
  getMyHomies,
  getPendingRequests,
  type Homie,
  type HomieRequest,
  rejectHomieRequest,
  searchDiscoverableUsers,
  sendHomieRequest,
} from '@/lib/api/homies';
import { getOrCreateConversation } from '@/lib/api/messages';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { RidersDirectory } from '../riders';

const YELLOW = '#FCF150';
const DARK = '#1a1a1a';

type TabType = 'homies' | 'find' | 'riders' | 'requests';

// Sport emojis mapping
const SPORT_EMOJIS: Record<string, string> = {
  skateboarding: '🛹',
  snowboarding: '🏂',
  skiing: '⛷️',
  bmx: '🚲',
  mtb: '🚵',
  scooter: '🛴',
  rollerblading: '🛼',
  surfing: '🏄',
  wakeboarding: '🏄',
};

export default function HomiesScreen() {
  const { theme } = useThemeContext();

  // Tab state — honor a `?tab=` deep-link (e.g. from a homie-request notification tap)
  const params = useLocalSearchParams<{ tab?: string }>();
  const VALID_TABS: TabType[] = ['homies', 'find', 'riders', 'requests'];
  const initialTab: TabType = VALID_TABS.includes(params.tab as TabType)
    ? (params.tab as TabType)
    : 'homies';
  const [activeTab, setActiveTab] = useState<TabType>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');

  // If the screen is already mounted when the deep-link fires, switch tabs.
  useEffect(() => {
    if (VALID_TABS.includes(params.tab as TabType)) {
      setActiveTab(params.tab as TabType);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.tab]);

  // Data state
  const [companions, setCompanions] = useState<
    Array<{ _id: string; name: string; bio?: string; imageUri?: string; botCharacter?: string }>
  >([]);
  const [homies, setHomies] = useState<Homie[]>([]);
  const [discoverableUsers, setDiscoverableUsers] = useState<Homie[]>([]);
  const [receivedRequests, setReceivedRequests] = useState<HomieRequest[]>([]);
  const [requestsError, setRequestsError] = useState(false);
  const [homiesError, setHomiesError] = useState(false);
  const [acting, setActing] = useState(false);
  const [sentRequests, setSentRequests] = useState<string[]>([]);

  // Find tab pagination state
  const [findPage, setFindPage] = useState(1);
  const [findHasMore, setFindHasMore] = useState(true);
  const [findLoadingMore, setFindLoadingMore] = useState(false);

  // UI state
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Fetch discoverable users with pagination
  const fetchDiscoverable = useCallback(async (query: string, page: number, append: boolean) => {
    try {
      if (page === 1) setLoading(true);
      else setFindLoadingMore(true);

      const data = await searchDiscoverableUsers(query, page, 20);
      const users = data?.users || [];
      setDiscoverableUsers((prev) => (append ? [...prev, ...users] : users));
      setFindHasMore(data?.pagination?.hasMore ?? false);
      setFindPage(page);
    } catch (_error) {
    } finally {
      setLoading(false);
      setFindLoadingMore(false);
    }
  }, []);

  // Fetch data based on active tab
  const fetchData = useCallback(async () => {
    try {
      if (activeTab === 'homies') {
        const [data, bots] = await Promise.all([
          getMyHomies(true),
          apiClient
            .get<
              Array<{
                _id: string;
                name: string;
                bio?: string;
                botCharacter?: string;
                imageUri?: string;
              }>
            >('/bot-chat/bots')
            .catch(() => []),
        ]);
        setHomiesError(false);
        setHomies(data);
        setCompanions(Array.isArray(bots) ? bots : []);
      } else if (activeTab === 'find') {
        await fetchDiscoverable(searchQuery, 1, false);
        return; // loading state handled by fetchDiscoverable
      } else if (activeTab === 'requests') {
        const data = await getPendingRequests();
        setRequestsError(false);
        setReceivedRequests(data.received || []);
        setSentRequests(
          (data.sent || []).map((user) => (typeof user === 'string' ? user : user._id)),
        );
      }
    } catch (_error) {
      if (activeTab === 'requests') setRequestsError(true);
      if (activeTab === 'homies') setHomiesError(true);
    } finally {
      setLoading(false);
    }
  }, [activeTab, fetchDiscoverable, searchQuery]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [fetchData]);

  // Debounced search for Find tab
  useEffect(() => {
    if (activeTab !== 'find') return;
    const timeout = setTimeout(() => {
      fetchDiscoverable(searchQuery, 1, false);
    }, 300);
    return () => clearTimeout(timeout);
  }, [searchQuery, activeTab, fetchDiscoverable]);

  // Load more for Find tab
  const loadMoreDiscoverable = useCallback(() => {
    if (!findLoadingMore && findHasMore) {
      fetchDiscoverable(searchQuery, findPage + 1, true);
    }
  }, [findLoadingMore, findHasMore, searchQuery, findPage, fetchDiscoverable]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    if (activeTab === 'find') {
      await fetchDiscoverable(searchQuery, 1, false);
    } else {
      await fetchData();
    }
    setRefreshing(false);
  }, [fetchData, fetchDiscoverable, activeTab, searchQuery]);

  // Handle message button
  const handleMessage = async (homie: Homie) => {
    try {
      const conversation = await getOrCreateConversation(homie._id);
      if (conversation) {
        router.push(`/(tabs)/homies/chat/${conversation._id}`);
      } else {
        Alert.alert('Error', 'Could not start conversation');
      }
    } catch (_error) {
      Alert.alert('Error', 'Could not start conversation');
    }
  };

  // Handle send request
  const handleSendRequest = async (targetUser: Homie) => {
    const success = await sendHomieRequest(targetUser._id);
    if (success) {
      Alert.alert('Request Sent', `Homie request sent to ${targetUser.name}`);
      setSentRequests((prev) => [...prev, targetUser._id]);
    } else {
      Alert.alert('Error', 'Could not send homie request');
    }
  };

  // Handle accept request
  const handleAccept = async (request: HomieRequest) => {
    if (acting) return;
    setActing(true);
    const success = await acceptHomieRequest(request.from);
    setActing(false);
    if (success) {
      track('homie_connected', { homie_id: request.from }).catch(() => {});
      setReceivedRequests((prev) => prev.filter((r) => r.from !== request.from));
      // Refresh homies list
      const newHomies = await getMyHomies();
      setHomies(newHomies);
    } else {
      Alert.alert('Error', 'Could not accept request');
    }
  };

  // Handle reject request
  const handleReject = async (request: HomieRequest) => {
    if (acting) return;
    setActing(true);
    const success = await rejectHomieRequest(request.from);
    setActing(false);
    if (success) {
      setReceivedRequests((prev) => prev.filter((r) => r.from !== request.from));
    } else {
      Alert.alert('Error', 'Could not decline request');
    }
  };

  // Filter by search
  const filteredHomies = homies.filter(
    (h) =>
      h.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      h.email?.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  // Client-side filter for discoverable users (fallback if backend doesn't support ?q=)
  const filteredDiscoverable = searchQuery
    ? discoverableUsers.filter(
        (u) =>
          u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          u.bio?.toLowerCase().includes(searchQuery.toLowerCase()),
      )
    : discoverableUsers;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Riders</Text>
        <View style={styles.headerActions}>
          <Pressable
            style={[styles.messageButton, { backgroundColor: theme.surface }]}
            onPress={() => router.push('/(tabs)/homies/new-chat')}
          >
            <Ionicons name="create-outline" size={22} color={theme.text} />
          </Pressable>
          <Pressable
            style={[styles.messageButton, { backgroundColor: theme.surface }]}
            onPress={() => router.push('/(tabs)/homies/conversations')}
          >
            <Ionicons name="chatbubble-outline" size={22} color={theme.text} />
          </Pressable>
        </View>
      </View>

      {/* Search — pinned to the top. The Riders segment brings its own search. */}
      {activeTab !== 'riders' && (
        <View style={styles.searchContainer}>
          <View style={[styles.searchBar, { backgroundColor: theme.surface }]}>
            <Ionicons name="search" size={20} color={theme.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: theme.text }]}
              placeholder={
                activeTab === 'find' ? 'Search riders...' : 'Search homies & companions...'
              }
              placeholderTextColor={theme.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={20} color={theme.textSecondary} />
              </Pressable>
            )}
          </View>
        </View>
      )}

      {/* Tab Toggle */}
      <View style={[styles.tabContainer, { backgroundColor: theme.surface }]}>
        <Pressable
          style={[styles.tab, activeTab === 'homies' && { backgroundColor: YELLOW }]}
          onPress={() => setActiveTab('homies')}
        >
          <Text
            style={[styles.tabText, { color: activeTab === 'homies' ? DARK : theme.textSecondary }]}
          >
            Homies
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tab, activeTab === 'find' && { backgroundColor: YELLOW }]}
          onPress={() => setActiveTab('find')}
        >
          <Text
            style={[styles.tabText, { color: activeTab === 'find' ? DARK : theme.textSecondary }]}
          >
            Find
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tab, activeTab === 'riders' && { backgroundColor: YELLOW }]}
          onPress={() => setActiveTab('riders')}
        >
          <Text
            style={[styles.tabText, { color: activeTab === 'riders' ? DARK : theme.textSecondary }]}
          >
            Pros
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tab, activeTab === 'requests' && { backgroundColor: YELLOW }]}
          onPress={() => setActiveTab('requests')}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === 'requests' ? DARK : theme.textSecondary },
            ]}
          >
            Requests{receivedRequests.length > 0 ? ` (${receivedRequests.length})` : ''}
          </Text>
        </Pressable>
      </View>

      {/* Content — Riders self-manages its own loading/data, so it sits
          outside the homies-data loading gate. */}
      {activeTab === 'riders' ? (
        <RidersDirectory embedded />
      ) : loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={YELLOW} />
        </View>
      ) : activeTab === 'homies' ? (
        <FlatList
          data={filteredHomies}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={YELLOW} />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListHeaderComponent={
            companions.length > 0 ? (
              <View style={styles.companionsSection}>
                <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
                  COMPANIONS
                </Text>
                {companions
                  .filter(
                    (c) =>
                      !searchQuery || c.name?.toLowerCase().includes(searchQuery.toLowerCase()),
                  )
                  .map((bot) => (
                    <Pressable
                      key={bot._id}
                      style={[styles.card, { backgroundColor: theme.surface }]}
                      onPress={() =>
                        bot.botCharacter === 'kaori'
                          ? router.push({
                              pathname: '/kaori',
                              params: { botId: bot._id, history: '1' },
                            })
                          : router.push(`/(tabs)/homies/bot-chat/${bot._id}`)
                      }
                    >
                      <View style={styles.avatarContainer}>
                        {bot.imageUri ? (
                          <Image source={{ uri: bot.imageUri }} style={styles.avatar} />
                        ) : (
                          <View
                            style={[styles.avatarPlaceholder, { backgroundColor: `${YELLOW}30` }]}
                          >
                            <Text style={styles.avatarEmoji}>🤖</Text>
                          </View>
                        )}
                        <View style={[styles.botIndicator, { borderColor: theme.surface }]}>
                          <Ionicons name="hardware-chip-outline" size={8} color={DARK} />
                        </View>
                      </View>
                      <View style={styles.cardInfo}>
                        <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
                          {bot.name}
                        </Text>
                        {bot.bio ? (
                          <Text
                            style={[styles.cardBio, { color: theme.textSecondary }]}
                            numberOfLines={1}
                          >
                            {bot.bio}
                          </Text>
                        ) : null}
                      </View>
                      <Pressable
                        style={[styles.messageActionButton, { backgroundColor: YELLOW }]}
                        onPress={() =>
                          bot.botCharacter === 'kaori'
                            ? router.push({
                                pathname: '/kaori',
                                params: { botId: bot._id, history: '1' },
                              })
                            : router.push(`/(tabs)/homies/bot-chat/${bot._id}`)
                        }
                      >
                        <Ionicons name="chatbubble" size={18} color={DARK} />
                      </Pressable>
                    </Pressable>
                  ))}
                <View style={[styles.sectionDivider, { borderBottomColor: theme.border }]} />
                {filteredHomies.length > 0 && (
                  <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>HOMIES</Text>
                )}
              </View>
            ) : null
          }
          ListEmptyComponent={
            homiesError || companions.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="people-outline" size={48} color={theme.textSecondary} />
                <Text
                  style={[styles.emptyTitle, { color: theme.text }]}
                  onPress={homiesError ? fetchData : undefined}
                >
                  {homiesError ? 'Couldn’t load homies. Tap to retry.' : 'No homies yet'}
                </Text>
                <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                  {homiesError
                    ? 'Check your connection and try again.'
                    : 'Find riders to add as homies'}
                </Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <HomieCard
              homie={item}
              theme={theme}
              onPress={() => router.push(`/(tabs)/homies/${item._id}`)}
              onMessage={() => handleMessage(item)}
            />
          )}
        />
      ) : activeTab === 'find' ? (
        <FlatList
          data={filteredDiscoverable}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onEndReached={loadMoreDiscoverable}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={YELLOW} />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListFooterComponent={
            findLoadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={YELLOW} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            !loading ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="search-outline" size={48} color={theme.textSecondary} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>No riders found</Text>
                <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                  {searchQuery
                    ? `No one found for '${searchQuery}'. Try a different name.`
                    : 'No discoverable users available'}
                </Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <DiscoverCard
              user={item}
              theme={theme}
              isPending={sentRequests.includes(item._id)}
              onPress={() => router.push(`/(tabs)/homies/${item._id}`)}
              onSendRequest={() => handleSendRequest(item)}
            />
          )}
        />
      ) : requestsError ? (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Could not load requests</Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.acceptButton, { backgroundColor: YELLOW }]}
            onPress={onRefresh}
            disabled={refreshing}
          >
            <Text style={styles.acceptButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={receivedRequests}
          keyExtractor={(item) => item.from}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={YELLOW} />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="mail-outline" size={48} color={theme.textSecondary} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No pending requests</Text>
              <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                When someone sends you a homie request, it will appear here
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <RequestCard
              disabled={acting}
              request={item}
              theme={theme}
              onAccept={() => handleAccept(item)}
              onReject={() => handleReject(item)}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

// Homie Card Component
interface HomieCardProps {
  homie: Homie;
  theme: any;
  onPress: () => void;
  onMessage: () => void;
}

function HomieCard({ homie, theme, onPress, onMessage }: HomieCardProps) {
  const sportEmoji = homie.sports?.[0] ? SPORT_EMOJIS[homie.sports[0]] || '🏆' : '👤';

  return (
    <Pressable style={[styles.card, { backgroundColor: theme.surface }]} onPress={onPress}>
      {/* Avatar */}
      <View style={styles.avatarContainer}>
        {homie.imageUri ? (
          <Image source={{ uri: homie.imageUri }} style={styles.avatar} />
        ) : (
          <View
            style={[
              styles.avatarPlaceholder,
              { backgroundColor: theme.surfaceElevated || theme.border },
            ]}
          >
            <Text style={styles.avatarEmoji}>{sportEmoji}</Text>
          </View>
        )}
        {homie.isOnline && (
          <View style={[styles.onlineIndicator, { borderColor: theme.surface }]} />
        )}
      </View>

      {/* Info */}
      <View style={styles.cardInfo}>
        <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
          {homie.name}
        </Text>
        <Text style={[styles.cardUsername, { color: theme.textSecondary }]} numberOfLines={1}>
          {homie.email}
        </Text>
      </View>

      {/* Message Button */}
      <Pressable
        style={[styles.messageActionButton, { backgroundColor: YELLOW }]}
        onPress={onMessage}
      >
        <Ionicons name="chatbubble" size={18} color={DARK} />
      </Pressable>
    </Pressable>
  );
}

// Discover Card Component (for Find tab)
interface DiscoverCardProps {
  user: Homie;
  theme: any;
  isPending: boolean;
  onPress: () => void;
  onSendRequest: () => void;
}

function DiscoverCard({ user, theme, isPending, onPress, onSendRequest }: DiscoverCardProps) {
  const sportEmoji = user.sports?.[0] ? SPORT_EMOJIS[user.sports[0]] || '🏆' : '👤';

  return (
    <Pressable style={[styles.card, { backgroundColor: theme.surface }]} onPress={onPress}>
      {/* Avatar */}
      <View style={styles.avatarContainer}>
        {user.imageUri ? (
          <Image source={{ uri: user.imageUri }} style={styles.avatar} />
        ) : (
          <View
            style={[
              styles.avatarPlaceholder,
              { backgroundColor: theme.surfaceElevated || theme.border },
            ]}
          >
            <Text style={styles.avatarEmoji}>{sportEmoji}</Text>
          </View>
        )}
      </View>

      {/* Info */}
      <View style={styles.cardInfo}>
        <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
          {user.name}
        </Text>
        {user.bio ? (
          <Text style={[styles.cardBio, { color: theme.textSecondary }]} numberOfLines={1}>
            {user.bio}
          </Text>
        ) : null}
        {user.sports && user.sports.length > 0 && (
          <View style={styles.sportBadges}>
            {user.sports.slice(0, 3).map((sport) => (
              <View key={sport} style={[styles.sportBadge, { backgroundColor: `${YELLOW}20` }]}>
                <Text style={styles.sportBadgeText}>
                  {SPORT_EMOJIS[sport] || '🏆'} {sport}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Add Button */}
      <Pressable
        style={[styles.addButton, { backgroundColor: isPending ? theme.border : YELLOW }]}
        onPress={onSendRequest}
        disabled={isPending}
      >
        {isPending ? (
          <Text style={[styles.pendingText, { color: theme.textSecondary }]}>Pending</Text>
        ) : (
          <Ionicons name="person-add" size={18} color={DARK} />
        )}
      </Pressable>
    </Pressable>
  );
}

// Request Card Component
interface RequestCardProps {
  disabled: boolean;
  request: HomieRequest;
  theme: any;
  onAccept: () => void;
  onReject: () => void;
}

function RequestCard({ request, theme, onAccept, onReject, disabled }: RequestCardProps) {
  const user = request.user;
  const sportEmoji = user?.sports?.[0] ? SPORT_EMOJIS[user.sports[0]] || '🏆' : '👤';

  return (
    <View style={[styles.requestCard, { backgroundColor: theme.surface }]}>
      <View style={styles.requestCardTop}>
        {/* Avatar */}
        <View style={styles.avatarContainer}>
          {user?.imageUri ? (
            <Image source={{ uri: user.imageUri }} style={styles.avatar} />
          ) : (
            <View
              style={[
                styles.avatarPlaceholder,
                { backgroundColor: theme.surfaceElevated || theme.border },
              ]}
            >
              <Text style={styles.avatarEmoji}>{sportEmoji}</Text>
            </View>
          )}
        </View>

        {/* Info */}
        <View style={styles.cardInfo}>
          <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>
            {user?.name || 'Unknown User'}
          </Text>
          <Text style={[styles.cardUsername, { color: theme.textSecondary }]} numberOfLines={1}>
            Wants to be your homie
          </Text>
        </View>
      </View>

      {/* Action Buttons */}
      <View style={styles.requestActions}>
        <Pressable
          disabled={disabled}
          style={[styles.acceptButton, { backgroundColor: YELLOW }]}
          onPress={onAccept}
        >
          <Text style={styles.acceptButtonText}>Accept</Text>
        </Pressable>
        <Pressable
          disabled={disabled}
          style={[styles.declineButton, { borderColor: theme.border }]}
          onPress={onReject}
        >
          <Text style={[styles.declineButtonText, { color: theme.text }]}>Decline</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  messageButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 16,
    padding: 4,
    borderRadius: 12,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 10,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
  },
  searchContainer: {
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 12,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  separator: {
    height: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 14,
    marginTop: 4,
    textAlign: 'center',
  },

  // Card styles
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 12,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarEmoji: {
    fontSize: 24,
  },
  onlineIndicator: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#22c55e',
    borderWidth: 2,
  },
  cardInfo: {
    flex: 1,
  },
  cardName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  cardUsername: {
    fontSize: 14,
  },
  messageActionButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    minWidth: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  pendingText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardBio: {
    fontSize: 13,
    marginTop: 1,
  },
  sportBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  sportBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  sportBadgeText: {
    fontSize: 11,
    color: '#FCF150',
    fontWeight: '500',
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  companionsSection: {
    marginBottom: 4,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4,
  },
  sectionDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginVertical: 8,
  },
  botIndicator: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FCF150',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Request card
  requestCard: {
    padding: 16,
    borderRadius: 14,
  },
  requestCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  requestActions: {
    flexDirection: 'row',
    gap: 12,
  },
  acceptButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  acceptButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: DARK,
  },
  declineButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  declineButtonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
