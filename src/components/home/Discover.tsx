import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiClient } from '@/lib/api/client';
import { type CouchVideo, getThumbnailUrl, getVideos } from '@/lib/api/couch';
import { getEvent, getEvents, type TrickEvent } from '@/lib/api/events';
import { formatEventDate, formatEventLocation } from '@/lib/eventFormat';
import { historyFor, logFilm } from '@/lib/filmHistory';
import { catalogSport, type History, pickEvent, recommend, venueMiles } from '@/lib/homePicks';
import type { Point } from '@/lib/nearby';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { goalRoute, sportLabel } from '@/lib/riderFocus';

export function Discover({
  onEventCover,
  onFilmCover,
  account,
  sports,
  position,
  refreshing,
}: {
  onEventCover: (uri?: string) => void;
  onFilmCover: (uri?: string) => void;
  account: string;
  sports?: string[];
  position?: Point;
  refreshing: boolean;
}) {
  const { theme } = useThemeContext();
  const sport = sports?.[0];
  const [library, setLibrary] = useState<CouchVideo[]>([]);
  const [history, setHistory] = useState<History>();
  const [problem, setProblem] = useState(false);
  const [bookmarks, setBookmarks] = useState<TrickEvent[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [events, setEvents] = useState<TrickEvent[]>([]);
  const primary = { color: theme.text };
  const muted = { color: theme.textSecondary };
  useEffect(() => {
    if (refreshing) return;
    let live = true;
    Promise.all([
      getVideos({ type: 'film', limit: 60 }),
      sport ? getVideos({ type: 'film', sport: catalogSport(sport), limit: 32 }) : [],
    ]).then((groups) => {
      if (live) setLibrary(groups.flat());
    });
    const filters = sports?.length
      ? [...new Set(sports)].slice(0, 3).map((sport) => ({ sport }))
      : [{}];
    Promise.all(
      filters.map((filter) =>
        getEvents(filter)
          .then((page) => page.events)
          .catch(() => []),
      ),
    ).then((groups) => {
      if (live) setEvents(groups.flat());
    });
    return () => {
      live = false;
    };
  }, [sport, sports, refreshing]);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      historyFor(account)
        .then((h) => {
          if (live) {
            setHistory(h);
            setProblem(false);
          }
        })
        .catch(() => {
          if (live) setProblem(true);
        });
      apiClient
        .get<{ eventIds: string[] }>('/events/saved')
        .then(async (data) => {
          if (!live) return;
          const ids = data.eventIds || [];
          setSaved(ids);
          setBookmarks([]);
          const details = await Promise.all(
            ids.slice(0, 3).map((id) => getEvent(id).catch(() => null)),
          );
          if (live) setBookmarks(details.filter((e): e is TrickEvent => !!e));
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [account, refreshing]),
  );
  const event = pickEvent([...bookmarks, ...events], saved, sports || [], Date.now(), position);
  const miles = event && venueMiles(event, position);
  const picks = history ? recommend(library, sports || [], history) : [];
  const eventImage = [event, ...events].find((item) => item?.image?.startsWith('https://'))?.image;
  const filmImage = picks.map(getThumbnailUrl).find((url) => url?.startsWith('https://'));
  useEffect(() => {
    onEventCover(eventImage);
    onFilmCover(filmImage);
  }, [eventImage, filmImage, onEventCover, onFilmCover]);
  const reset = () =>
    Alert.alert(
      'Reset film history?',
      'Clear opens, plays and watched films for your account on this device.',
      [
        { text: 'Cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: () =>
            logFilm(account)
              .then((h) => {
                setHistory(h);
                setProblem(false);
              })
              .catch(() => setProblem(true)),
        },
      ],
    );
  const films = (picks.length > 0 || problem) && (
    <View key="films" style={styles.block}>
      <View style={styles.row}>
        <Text style={[styles.heading, primary]}>From the Couch</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {(problem || !!Object.keys(history || {}).length) && (
            <Pressable
              accessibilityLabel="Reset film history on this device"
              accessibilityRole="button"
              style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              onPress={reset}
            >
              <Ionicons name="time-outline" size={20} color={theme.textSecondary} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            style={styles.tap}
            onPress={() => router.navigate(goalRoute('videos', sport))}
          >
            <Text style={primary}>All films →</Text>
          </Pressable>
        </View>
      </View>
      {picks.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
        >
          {picks.map((video) => (
            <Film
              key={video._id}
              video={video}
              mark={() =>
                logFilm(account, video, 'seen')
                  .then(setHistory)
                  .catch(() => setProblem(true))
              }
            />
          ))}
        </ScrollView>
      )}
      {problem && (
        <Text style={[muted, { marginHorizontal: 20 }]}>Couldn’t access viewing history.</Text>
      )}
    </View>
  );
  const calendar = !!event && (
    <View key="events" style={styles.block}>
      <View style={styles.row}>
        <Text style={[styles.heading, primary]}>Events coming up</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.tap}
          onPress={() => router.navigate(goalRoute('events', sport))}
        >
          <Text style={primary}>Browse events →</Text>
        </Pressable>
      </View>
      {event && (
        <Pressable
          style={[styles.event, { backgroundColor: theme.surface }]}
          accessibilityRole="button"
          onPress={() => router.push(`/(tabs)/events/${event.slug}`)}
        >
          {event.image?.startsWith('https://') && (
            <Image source={{ uri: event.image }} style={styles.poster} />
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.name, primary]} numberOfLines={2}>
              {event.title}
            </Text>
            <Text style={muted}>
              {[
                saved.includes(event._id) ? 'Saved' : null,
                formatEventDate(event),
                formatEventLocation(event),
                miles !== undefined
                  ? `${miles < 1 ? 'Under 1' : Math.round(miles).toLocaleString()} mi away`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </Pressable>
      )}
    </View>
  );
  return (
    <>
      {films}
      {calendar}
    </>
  );
}

function Film({ video, mark }: { video: CouchVideo; mark: () => void }) {
  const { theme } = useThemeContext();
  const [failed, setFailed] = useState(false);
  const uri = getThumbnailUrl(video);
  return (
    <View style={{ width: 218 }}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/(tabs)/media/video/${video._id}`)}
      >
        <View style={styles.cover}>
          {uri && !failed ? (
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              onError={() => setFailed(true)}
            />
          ) : (
            <Text style={{ color: 'white', fontWeight: '800' }}>{video.title}</Text>
          )}
        </View>
        <Text
          numberOfLines={1}
          style={[styles.name, { color: theme.text, marginTop: 7, marginRight: 44 }]}
        >
          {video.title}
        </Text>
        <Text style={{ color: theme.textSecondary, marginRight: 44 }}>
          {[
            sportLabel(video.sportTypes?.[0] === 'surf' ? 'surfing' : video.sportTypes?.[0]),
            `${Math.round((video.duration || 0) / 60)} min`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Mark ${video.title} watched`}
        style={styles.more}
        onPress={() =>
          Alert.alert(video.title, 'Hide this film from Home recommendations?', [
            { text: 'Cancel' },
            { text: 'Mark watched', onPress: mark },
          ])
        }
      >
        <Ionicons name="ellipsis-horizontal" size={18} color={theme.text} />
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  more: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: { marginBottom: 8 },
  row: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    minHeight: 44,
  },
  heading: { fontSize: 20, letterSpacing: -0.5, fontWeight: '800' },
  tap: { minHeight: 44, justifyContent: 'center' },
  rail: { paddingHorizontal: 20, gap: 12 },
  cover: {
    height: 123,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#19191a',
    justifyContent: 'center',
    padding: 12,
  },
  name: { fontWeight: '700', fontSize: 16 },
  event: {
    marginHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 10,
    gap: 12,
  },
  poster: { width: 76, height: 76, borderRadius: 9 },
});
