import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/authStore';

export default function Profile() {
  const user = useAuthStore((s) => s.user);
  const { theme, colors } = useThemeContext();
  const text = { color: theme.text };
  const icon = { padding: 12, minWidth: 48, minHeight: 48 };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 8,
        }}
      >
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={icon}
        >
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[text, { fontSize: 18, fontWeight: '700' }]}>
          Profile
        </Text>
        <Pressable
          accessibilityLabel="Settings"
          accessibilityRole="button"
          onPress={() => router.push('/profile/settings')}
          style={icon}
        >
          <Ionicons name="settings-outline" size={24} color={theme.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 24, alignItems: 'center', gap: 18 }}>
        <View
          style={{
            width: 104,
            height: 104,
            borderRadius: 52,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primary,
          }}
        >
          {user?.imageUri ? (
            <Image source={{ uri: user.imageUri }} style={{ width: 104, height: 104 }} />
          ) : (
            <Text style={{ fontSize: 46 }}>{user?.riderProfile?.avatarIcon?.emoji || '🛹'}</Text>
          )}
        </View>
        <Text style={[text, { fontWeight: '800', fontSize: 26, textAlign: 'center' }]}>
          {user?.name || 'Rider'}
        </Text>
        {user?.subscription?.plan === 'premium' && <Text style={text}>TrickBook Plus</Text>}
        {!!user?.riderProfile?.bio && (
          <Text style={[text, { textAlign: 'center', fontSize: 16 }]}>{user.riderProfile.bio}</Text>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/profile/edit')}
          style={{
            backgroundColor: colors.primary,
            paddingHorizontal: 26,
            paddingVertical: 15,
            borderRadius: 16,
          }}
        >
          <Text style={{ color: '#171717', fontWeight: '700' }}>Edit profile</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          {user?.sports?.map((sport) => (
            <Text
              key={sport}
              style={[
                text,
                {
                  backgroundColor: theme.surface,
                  padding: 12,
                  borderRadius: 12,
                  textTransform: 'capitalize',
                },
              ]}
            >
              {sport}
            </Text>
          ))}
        </View>
        {!!user?.id && (
          <Pressable
            style={icon}
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/(tabs)/profile/[userId]', params: { userId: user.id } })
            }
          >
            <Text style={text}>View public profile and activity →</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
