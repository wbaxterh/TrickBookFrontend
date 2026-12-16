/**
 * Root Layout
 * Sets up providers, fonts, and navigation structure
 */

import * as Sentry from '@sentry/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack, useRootNavigationState, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RiderSetup } from '@/components/RiderSetup';
import { VersionUpdateGate } from '@/components/system/VersionUpdateGate';
import { colors } from '@/constants/colors';
import { flushAnalytics, track, trackScreen } from '@/lib/analytics';
import { captureCampaign, clearCampaign } from '@/lib/analytics/signup';
import {
  bootstrapNotifications,
  handleColdStartTap,
  registerThisDeviceToken,
  syncLocalReminders,
} from '@/lib/notifications';
import { ThemeProvider } from '@/lib/providers/ThemeProvider';
import { closeSocket, ensureSocket } from '@/lib/realtime/socket';
import { useAuthStore } from '@/lib/stores/authStore';
import { useLanguageStore } from '@/lib/stores/languageStore';
// Initialize i18n before first render (detects device locale, falls back to en)
import '@/lib/i18n';
import '../global.css';

// Crash reporting is opt-in per build: with no DSN nothing initialises and the
// layout exports unwrapped. The native layer links through prebuild, so a new
// EAS build is needed before native crashes are captured.
const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN;
if (SENTRY_DSN) {
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT || 'production',
    tracesSampleRate: 0,
    enableNative: true,
  });
}

// React Query client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: 2,
    },
  },
});

function AuthGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();
  const segments = useSegments();
  const navigationState = useRootNavigationState();
  useEffect(() => {
    let active = true;
    const receive = (url: string | null) => {
      if (active && !useAuthStore.getState().isAuthenticated) captureCampaign(url);
    };
    const subscription = Linking.addEventListener('url', ({ url }) => receive(url));
    Linking.getInitialURL()
      .then(receive)
      .catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (isAuthenticated) clearCampaign();
  }, [isAuthenticated]);

  const [hasCheckedAuth, setHasCheckedAuth] = useState(false);
  const [notificationsReady, setNotificationsReady] = useState(false);
  const appState = useRef(AppState.currentState);
  // Cold-start deep-link must be applied at most once per app session.
  // getLastNotificationResponseAsync() keeps returning the same tapped
  // notification, so calling it on every navigation re-pushes its URL.
  const coldStartHandledRef = useRef(false);
  const routePath = segments.join('/');
  const safeToPrompt =
    !routePath.includes('companion-stage') && !routePath.includes('media/upload');

  useEffect(() => {
    track('app_opened');
    flushAnalytics();
  }, []);

  useEffect(() => {
    if (routePath) trackScreen(routePath);
  }, [routePath]);

  // Bootstrap notifications once the user reaches an authenticated tab.
  // Soft-ask is gated on `notificationsReady` so the sheet only appears once
  // the user has actually landed inside the app.
  useEffect(() => {
    if (!isAuthenticated) return;
    const inTabs = segments[0] === '(tabs)';
    if (!inTabs) return;
    let cancelled = false;
    (async () => {
      await bootstrapNotifications();
      // Apply the cold-start deep-link only once — not on every navigation.
      if (!coldStartHandledRef.current) {
        coldStartHandledRef.current = true;
        await handleColdStartTap();
      }
      if (!cancelled) setNotificationsReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, segments]);

  // Refresh the token on foreground (in case it rotated or the user reinstalled).
  useEffect(() => {
    if (!isAuthenticated) return;
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && notificationsReady) {
        registerThisDeviceToken().catch(() => {});
        // Re-sync the next 14d of reminders on each foreground so any
        // server-side cadence changes flow to the device.
        syncLocalReminders().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [isAuthenticated, notificationsReady]);

  // Load stored auth on mount (once only)
  useEffect(() => {
    useAuthStore
      .getState()
      .loadStoredAuth()
      .finally(() => setHasCheckedAuth(true));
  }, []);

  // Keep the realtime messaging socket alive while authenticated; close on logout.
  const authToken = useAuthStore((s) => s.token);
  useEffect(() => {
    if (authToken) {
      ensureSocket(authToken);
    } else {
      closeSocket();
    }
  }, [authToken]);

  // Re-validate auth when app returns to foreground (iOS kills JS context on memory pressure)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        const { isAuthenticated: authed } = useAuthStore.getState();
        if (!authed) {
          useAuthStore.getState().loadStoredAuth();
        }
      }
      appState.current = nextAppState;
    });
    return () => sub.remove();
  }, []);

  // Handle navigation based on auth state
  useEffect(() => {
    if (!navigationState?.key || !hasCheckedAuth || isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';

    // Use setTimeout to ensure navigation happens after render cycle
    const timer = setTimeout(() => {
      if (!isAuthenticated && !inAuthGroup) {
        // Not logged in, redirect to welcome screen
        router.replace('/(auth)/welcome');
      } else if (isAuthenticated && inAuthGroup) {
        // Logged in but on auth screen, redirect to home
        router.replace('/(tabs)');
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [isAuthenticated, segments, navigationState?.key, hasCheckedAuth, isLoading]);

  // Show loading screen while checking auth
  if (isLoading || !hasCheckedAuth) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.dark.background,
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <>
      {children}
      {isAuthenticated && authToken && segments[0] !== '(auth)' && (
        <RiderSetup key={authToken} notificationsReady={notificationsReady} />
      )}
      <VersionUpdateGate safeToPrompt={safeToPrompt} />
    </>
  );
}

function RootLayout() {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  // Re-apply the user's persisted language choice over the device-locale default
  useEffect(() => {
    useLanguageStore.getState().loadStoredPreference();
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthGate>
            <View
              style={{
                flex: 1,
                backgroundColor: isDark ? colors.dark.background : colors.light.background,
              }}
            >
              <StatusBar style={isDark ? 'light' : 'dark'} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: {
                    backgroundColor: isDark ? colors.dark.background : colors.light.background,
                  },
                  animation: 'slide_from_right',
                }}
              >
                <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="profile" options={{ headerShown: false }} />
                <Stack.Screen
                  name="notifications"
                  options={{
                    presentation: 'modal',
                    animation: 'slide_from_bottom',
                  }}
                />
                {/* Kaori's 3D stage is its own full-screen view (not part of the
                    Homies tab stack) so it can't trap the tab, and X-ing out
                    returns to wherever it was opened from. */}
                <Stack.Screen
                  name="companion-stage/[botId]"
                  options={{
                    presentation: 'fullScreenModal',
                    headerShown: false,
                    contentStyle: { backgroundColor: '#0b0e17' },
                  }}
                />
              </Stack>
            </View>
          </AuthGate>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

export default SENTRY_DSN ? Sentry.wrap(RootLayout) : RootLayout;
