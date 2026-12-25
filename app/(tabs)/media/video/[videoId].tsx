/**
 * Video Detail Screen
 * Full video player and details for The Couch content
 * Supports HLS (Bunny.net) via expo-video and Google Drive via WebView
 */

import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import {
  type CouchVideo,
  formatDuration,
  getStreamUrl,
  getThumbnailUrl,
  getVideo,
  type StreamUrlResponse,
} from '@/lib/api/couch';
import { historyFor, logFilm } from '@/lib/filmHistory';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/authStore';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const YELLOW = '#FCF150';
const DARK = '#1a1a1a';

// Separate component for HLS video player
type Playback = (signal: 'played' | 'finished') => void;
function HLSVideoPlayer({ url, onSignal }: { url: string; onSignal: Playback }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
  });

  useEffect(() => {
    const started = player.addListener('playingChange', ({ isPlaying }) => {
      if (isPlaying) onSignal('played');
    });
    const ended = player.addListener('playToEnd', () => onSignal('finished'));
    player.play();
    return () => {
      started.remove();
      ended.remove();
    };
  }, [player, onSignal]);

  // Lock to landscape when entering fullscreen (Couch videos are always horizontal)
  const handleFullscreenEnter = async () => {
    StatusBar.setHidden(true);
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
  };

  // Unlock orientation when exiting fullscreen
  const handleFullscreenExit = async () => {
    StatusBar.setHidden(false);
    await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  };

  // Cleanup: ensure orientation is reset when component unmounts
  useEffect(() => {
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      StatusBar.setHidden(false);
    };
  }, []);

  return (
    <VideoView
      player={player}
      style={styles.videoPlayer}
      contentFit="contain"
      nativeControls={true}
      onFullscreenEnter={handleFullscreenEnter}
      onFullscreenExit={handleFullscreenExit}
    />
  );
}

// Separate component for Google Drive video (WebView embed)
function DriveVideoPlayer({ embedUrl }: { embedUrl: string }) {
  return (
    <WebView
      source={{ uri: embedUrl }}
      style={styles.videoPlayer}
      allowsFullscreenVideo={true}
      allowsInlineMediaPlayback={true}
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled={true}
    />
  );
}

/** Pull the 11-char video id out of any common YouTube URL shape. */
function getYouTubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|v\/|live\/)|youtu\.be\/)([\w-]{11})/,
  );
  if (m) return m[1];
  if (/^[\w-]{11}$/.test(url.trim())) return url.trim();
  return null;
}

// YouTube playback via an iframe in a WebView. The bulk of the Couch catalog is
// YouTube-sourced (no Bunny/Drive stream), so this is the primary player. Using
// an HTML wrapper with baseUrl set makes inline autoplay reliable on iOS.
function YouTubeVideoPlayer({ videoId, onSignal }: { videoId: string; onSignal: Playback }) {
  const html = `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}
.wrap{position:absolute;top:0;left:0;right:0;bottom:0}
iframe{width:100%;height:100%;border:0}</style></head>
<body><div class="wrap">
<iframe id="film" src="https://www.youtube.com/embed/${videoId}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&autoplay=1&fs=1"
  allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
</div><script>
function onYouTubeIframeAPIReady(){new YT.Player('film',{events:{onStateChange:function(e){
 if(e.data===1||e.data===0)window.ReactNativeWebView.postMessage(e.data===1?'played':'finished');
}}})}
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;

  return (
    <WebView
      source={{ html, baseUrl: 'https://www.youtube.com' }}
      onMessage={({ nativeEvent: { data } }) => {
        if (data === 'played' || data === 'finished') onSignal(data);
      }}
      style={styles.videoPlayer}
      allowsFullscreenVideo
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      domStorageEnabled
      originWhitelist={['*']}
    />
  );
}

export default function VideoDetailScreen() {
  const { videoId } = useLocalSearchParams<{ videoId: string }>();
  const { theme, colors } = useThemeContext();

  const [video, setVideo] = useState<CouchVideo | null>(null);
  const [streamData, setStreamData] = useState<StreamUrlResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const account = useAuthStore((s) => s.user?.id || s.user?._id);
  const [seen, setSeen] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  useEffect(() => {
    if (!account || !video || video._id !== videoId) return;
    let active = true;
    logFilm(account, video, 'opened')
      .then(() => historyFor(account))
      .then((h) => {
        if (active) setSeen(['finished', 'seen'].includes(h[videoId]?.signal));
      })
      .catch(() => {
        if (active) setHistoryError(true);
      });
    return () => {
      active = false;
    };
  }, [account, video, videoId]);
  const signal = useCallback(
    (action: 'played' | 'finished' | 'seen' | 'undo') => {
      if (!account || !video || video._id !== videoId) return;
      logFilm(account, video, action)
        .then((h) => {
          setHistoryError(false);
          setSeen(['finished', 'seen'].includes(h[videoId]?.signal));
        })
        .catch(() => setHistoryError(true));
    },
    [account, video, videoId],
  );

  const fetchData = useCallback(async () => {
    if (!videoId) return;

    try {
      const [videoData, streamResponse] = await Promise.all([
        getVideo(videoId),
        getStreamUrl(videoId),
      ]);
      setVideo(videoData);
      setStreamData(streamResponse);
    } catch (_error) {
    } finally {
      setLoading(false);
    }
  }, [videoId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handlePlay = () => {
    setIsPlaying(true);
  };

  // Determine which player to use. HLS (Bunny) and Drive come from the stream
  // endpoint; YouTube (the bulk of the catalog) comes straight off the video doc
  // since the stream endpoint doesn't handle it.
  const hasHLS = streamData?.type === 'hls' && streamData?.hlsUrl;
  const hasDriveEmbed = streamData?.type === 'drive' && streamData?.embedUrl;
  const youTubeId = getYouTubeId(video?.youtubeUrl);
  const hasYouTube = !!youTubeId;
  const canPlay = hasHLS || hasDriveEmbed || hasYouTube;

  if (loading) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
        edges={['top']}
      >
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={YELLOW} />
        </View>
      </SafeAreaView>
    );
  }

  if (!video) {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: theme.background }]}
        edges={['top']}
      >
        <View style={styles.header}>
          <Pressable
            style={[styles.backButton, { backgroundColor: theme.surface }]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </Pressable>
        </View>
        <View style={styles.errorContainer}>
          <Ionicons name="film-outline" size={64} color={theme.textSecondary} />
          <Text style={[styles.errorText, { color: theme.text }]}>Video not found</Text>
        </View>
      </SafeAreaView>
    );
  }

  const thumbnailUrl = getThumbnailUrl(video);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            style={[styles.backButton, { backgroundColor: theme.surface }]}
            onPress={() => router.back()}
          >
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </Pressable>
          <Pressable style={[styles.backButton, { backgroundColor: theme.surface }]}>
            <Ionicons name="share-outline" size={22} color={theme.text} />
          </Pressable>
        </View>

        {/* Video Player / Thumbnail */}
        <View style={styles.videoContainer}>
          {isPlaying && hasHLS ? (
            <HLSVideoPlayer url={streamData.hlsUrl!} onSignal={signal} />
          ) : isPlaying && hasYouTube ? (
            <YouTubeVideoPlayer videoId={youTubeId!} onSignal={signal} />
          ) : isPlaying && hasDriveEmbed ? (
            <DriveVideoPlayer embedUrl={streamData.embedUrl!} />
          ) : (
            <Pressable style={styles.thumbnailContainer} onPress={canPlay ? handlePlay : undefined}>
              {thumbnailUrl ? (
                <Image
                  source={{ uri: thumbnailUrl }}
                  style={styles.videoThumbnail}
                  resizeMode="cover"
                />
              ) : (
                <View style={[styles.videoPlaceholder, { backgroundColor: theme.surface }]}>
                  <Ionicons name="film-outline" size={64} color={theme.textSecondary} />
                </View>
              )}
              {canPlay && (
                <View style={styles.playOverlay}>
                  <View style={[styles.playButton, { backgroundColor: colors.primary }]}>
                    <Ionicons name="play" size={32} color={DARK} />
                  </View>
                </View>
              )}
              {!canPlay && (
                <View style={styles.noVideoOverlay}>
                  <Text style={styles.noVideoText}>Video not available</Text>
                </View>
              )}
              {video.duration && (
                <View style={styles.durationBadge}>
                  <Text style={styles.durationText}>{formatDuration(video.duration)}</Text>
                </View>
              )}
            </Pressable>
          )}
        </View>

        {/* Info Section */}
        <View style={styles.infoSection}>
          <Text style={[styles.title, { color: theme.text }]}>{video.title}</Text>

          <View style={styles.metaRow}>
            {video.releaseYear && (
              <Text style={[styles.metaText, { color: theme.textSecondary }]}>
                {video.releaseYear}
              </Text>
            )}
            {video.sportTypes?.[0] && (
              <View style={[styles.typeBadge, { backgroundColor: theme.surface }]}>
                <Text style={[styles.typeBadgeText, { color: theme.text }]}>
                  {video.sportTypes[0]}
                </Text>
              </View>
            )}
            {video.viewCount !== undefined && video.viewCount > 0 && (
              <View style={styles.viewsDisplay}>
                <Ionicons name="eye-outline" size={14} color={theme.textSecondary} />
                <Text style={[styles.viewsText, { color: theme.textSecondary }]}>
                  {video.viewCount.toLocaleString()} views
                </Text>
              </View>
            )}
          </View>

          {account && (
            <Pressable
              accessibilityRole="button"
              style={{ minHeight: 44, justifyContent: 'center' }}
              onPress={() => signal(seen ? 'undo' : 'seen')}
            >
              <Text style={{ color: theme.text, fontWeight: '600' }}>
                {seen ? 'Watched · Undo' : 'Mark as watched'}
              </Text>
              {historyError && (
                <Text accessibilityRole="alert" style={{ color: theme.textSecondary }}>
                  Couldn’t update viewing history on this device.
                </Text>
              )}
            </Pressable>
          )}
          {/* Description */}
          {video.description && (
            <Text style={[styles.description, { color: theme.textSecondary }]}>
              {video.description}
            </Text>
          )}

          {/* Sports Tags */}
          {video.sportTypes && video.sportTypes.length > 0 && (
            <View style={styles.tagsRow}>
              {video.sportTypes.map((sport) => (
                <View key={sport} style={[styles.tag, { backgroundColor: theme.surface }]}>
                  <Text style={[styles.tagText, { color: theme.text }]}>{sport}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Tags */}
          {video.tags && video.tags.length > 0 && (
            <View style={styles.tagsRow}>
              {video.tags.map((tag) => (
                <View key={tag} style={[styles.tag, { backgroundColor: theme.surface }]}>
                  <Text style={[styles.tagText, { color: theme.text }]}>#{tag}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Production Info */}
          {video.producedBy && (
            <View style={styles.creditsSection}>
              <Text style={[styles.creditsSectionTitle, { color: theme.textSecondary }]}>
                Produced By
              </Text>
              <Text style={[styles.creditText, { color: theme.text }]}>{video.producedBy}</Text>
            </View>
          )}

          {/* Riders */}
          {video.riders && video.riders.length > 0 && (
            <View style={styles.creditsSection}>
              <Text style={[styles.creditsSectionTitle, { color: theme.textSecondary }]}>
                Riders
              </Text>
              <Text style={[styles.creditText, { color: theme.text }]}>
                {video.riders.join(', ')}
              </Text>
            </View>
          )}

          {/* Sponsors */}
          {video.sponsors && video.sponsors.length > 0 && (
            <View style={styles.creditsSection}>
              <Text style={[styles.creditsSectionTitle, { color: theme.textSecondary }]}>
                Sponsors
              </Text>
              <Text style={[styles.creditText, { color: theme.text }]}>
                {video.sponsors.join(', ')}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.bottomSpacer} />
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 18,
    fontWeight: '600',
    marginTop: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoContainer: {
    width: SCREEN_WIDTH,
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
  },
  videoPlayer: {
    width: '100%',
    height: '100%',
  },
  thumbnailContainer: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  videoThumbnail: {
    width: '100%',
    height: '100%',
  },
  videoPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  noVideoOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  noVideoText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  playButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  durationText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  infoSection: {
    padding: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
    flexWrap: 'wrap',
  },
  metaText: {
    fontSize: 14,
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  viewsDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewsText: {
    fontSize: 13,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 16,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  tag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  tagText: {
    fontSize: 13,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  creditsSection: {
    marginBottom: 16,
  },
  creditsSectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  creditText: {
    fontSize: 14,
  },
  bottomSpacer: {
    height: 40,
  },
});
