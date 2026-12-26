/**
 * Account Settings Screen
 * Profile info, subscription, and account management
 *
 * Aligns with Website settings Profile/Billing tabs
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlusBilling } from '@/components/PlusBilling';
import { Avatar, Button, SettingsDivider, SettingsGroup, SettingsItem } from '@/components/ui';
import { apiClient } from '@/lib/api/client';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/authStore';

export default function AccountScreen() {
  const { theme } = useThemeContext();
  const { user } = useAuthStore();

  const isPremium = user?.subscription?.plan === 'premium';

  const sending = useRef(false);
  async function request(kind: 'deletion' | 'export') {
    if (sending.current) return;
    sending.current = true;
    try {
      const result = await apiClient.post<{ received: boolean }>('/safety/requests', { kind });
      if (result?.received !== true) throw new Error();
      Alert.alert(
        'Request received',
        `Your ${kind} request is pending review. For help, contact ${SUPPORT_EMAIL}. Your account is still active.`,
      );
    } catch {
      Alert.alert('Request not confirmed', `Please try again or contact ${SUPPORT_EMAIL}.`);
    } finally {
      sending.current = false;
    }
  }
  const handleDeleteAccount = () => {
    Alert.alert(
      'Request account deletion?',
      'After verification, your account and associated data will be permanently deleted, except records required by law. Cancel any subscription separately with your billing provider to avoid renewal.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Request deletion',
          style: 'destructive',
          onPress: () => request('deletion'),
        },
      ],
    );
  };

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
        <Text style={[styles.headerTitle, { color: theme.text }]}>Account</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Profile Section */}
        <View style={styles.profileSection}>
          <Avatar
            size="xl"
            imageUri={user?.imageUri}
            name={user?.name}
            emoji="🛹"
            isVerified={isPremium}
          />
          <Text style={[styles.userName, { color: theme.text }]}>{user?.name || 'Rider'}</Text>
          <Text style={[styles.userEmail, { color: theme.textSecondary }]}>
            {user?.email || 'email@example.com'}
          </Text>
          <Button
            variant="outline"
            size="sm"
            icon="pencil"
            onPress={() => router.push('/profile/edit')}
          >
            Edit Profile
          </Button>
        </View>

        {/* Subscription Section */}
        <SettingsGroup title="Subscription">
          <PlusBilling
            key={user?.id || user?._id}
            account={user?.id || user?._id || ''}
            premium={isPremium}
          />
        </SettingsGroup>

        {/* Account Actions */}
        <SettingsGroup title="Account">
          <SettingsItem
            variant="navigation"
            icon="key-outline"
            label="Change Password"
            onPress={() => router.push('/profile/change-password')}
          />
          <SettingsDivider />
          <SettingsItem
            variant="navigation"
            icon="download-outline"
            label="Request My Data"
            onPress={() => request('export')}
          />
        </SettingsGroup>

        {/* Danger Zone */}
        <SettingsGroup title="Danger Zone">
          <SettingsItem
            variant="destructive"
            icon="trash-outline"
            label="Delete Account"
            onPress={handleDeleteAccount}
          />
        </SettingsGroup>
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
  profileSection: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 20,
  },
  userName: {
    fontSize: 24,
    fontWeight: '700',
    marginTop: 16,
  },
  userEmail: {
    fontSize: 15,
    marginTop: 4,
    marginBottom: 16,
  },
});

import { SUPPORT_EMAIL } from '@/constants/support';
