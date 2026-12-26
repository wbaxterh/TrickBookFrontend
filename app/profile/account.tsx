/**
 * Account Settings Screen
 * Profile info, subscription, and account management
 *
 * Aligns with Website settings Profile/Billing tabs
 */

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PlusBilling } from '@/components/PlusBilling';
import { Avatar, Button, SettingsDivider, SettingsGroup, SettingsItem } from '@/components/ui';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/authStore';

export default function AccountScreen() {
  const { theme } = useThemeContext();
  const { user } = useAuthStore();

  const isPremium = user?.subscription?.plan === 'premium';

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This action cannot be undone. All your data will be permanently deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: () => {
            // TODO: Implement account deletion
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backButton} onPress={() => router.back()} hitSlop={8}>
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
            label="Download My Data"
            onPress={() => {
              Alert.alert('Coming Soon', 'Data export will be available soon.');
            }}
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
