/**
 * Privacy Settings Screen
 * Profile visibility and discoverability settings
 *
 * Aligns with Website settings Preferences tab (network toggle)
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { setBlocked } from '@/components/SafetyAction';
import { SettingsDivider, SettingsGroup, SettingsItem } from '@/components/ui';
import { apiClient } from '@/lib/api/client';
import { useThemeContext } from '@/lib/providers/ThemeProvider';

export default function PrivacyScreen() {
  const { theme } = useThemeContext();

  type Privacy = {
    discoverable: boolean;
    showActivity: boolean;
    blocked: { id: string; name: string }[];
  };
  const [prefs, setPrefs] = useState<Privacy>();
  const [status, setStatus] = useState('Loading privacy settings…');
  const lock = useRef(false);
  const load = useCallback(async () => {
    setStatus('Loading privacy settings…');
    try {
      const state = await apiClient.get<Privacy>('/safety/privacy');
      if (
        typeof state?.discoverable !== 'boolean' ||
        typeof state.showActivity !== 'boolean' ||
        !Array.isArray(state.blocked)
      )
        throw new Error();
      setPrefs(state);
      setStatus('');
    } catch {
      setPrefs(undefined);
      setStatus('Couldn’t load privacy settings. Tap to retry.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function change(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setStatus('Saving…');
    try {
      await fn();
    } catch {
      Alert.alert('Change not confirmed', 'Check your connection and your current settings.');
    } finally {
      await load();
      lock.current = false;
    }
  }
  const save = (key: 'discoverable' | 'showActivity', value: boolean) =>
    change(async () => {
      const result = await apiClient.put<{ key: string; value: boolean }>('/safety/privacy', {
        key,
        value,
      });
      if (result?.key !== key || result.value !== value) throw new Error();
    });

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backButton}
          onPress={() => router.back()}
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Privacy</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {!!status && (
          <Pressable
            accessibilityRole="button"
            disabled={!!prefs || status.startsWith('Loading')}
            onPress={load}
            style={{ minHeight: 48 }}
          >
            <Text style={{ color: theme.text }}>{status}</Text>
          </Pressable>
        )}
        {prefs && (
          <View pointerEvents={status ? 'none' : 'auto'}>
            <SettingsGroup title="Profile Visibility">
              <SettingsItem
                variant="toggle"
                icon="search-outline"
                label="Discoverable"
                description="Appear in Find Riders. Shared profile links still work."
                value={prefs.discoverable}
                onValueChange={(value) => save('discoverable', value)}
              />
              <SettingsDivider />
              <SettingsItem
                variant="toggle"
                icon="pulse-outline"
                label="Show Activity"
                description="Show your recent activity on your profile. Public posts stay visible."
                value={prefs.showActivity}
                onValueChange={(value) => save('showActivity', value)}
              />
            </SettingsGroup>

            <SettingsGroup title="Blocked riders">
              {prefs.blocked.length === 0 ? (
                <Text style={{ color: theme.textSecondary, padding: 16 }}>No blocked riders.</Text>
              ) : (
                prefs.blocked.map((rider) => (
                  <SettingsItem
                    key={rider.id}
                    variant="navigation"
                    icon="ban-outline"
                    label={rider.name}
                    description="Unblock rider"
                    onPress={() =>
                      Alert.alert(`Unblock ${rider.name}?`, 'They can contact you again.', [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Unblock',
                          onPress: () => change(() => setBlocked(rider.id, false)),
                        },
                      ])
                    }
                  />
                ))
              )}
            </SettingsGroup>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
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
    paddingVertical: 12,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  headerSpacer: {
    width: 32,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 40,
  },
});
