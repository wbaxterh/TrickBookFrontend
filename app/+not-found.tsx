import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useThemeContext } from '@/lib/providers/ThemeProvider';

export default function NotFound() {
  const { theme } = useThemeContext();
  return (
    <SafeAreaView
      style={{
        flex: 1,
        padding: 24,
        justifyContent: 'center',
        backgroundColor: theme.background,
        gap: 16,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ color: theme.text, fontWeight: '700', fontSize: 24 }}
      >
        This link is unavailable.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.replace('/(tabs)')}
        style={{ backgroundColor: '#FCF150', padding: 16, borderRadius: 12, alignItems: 'center' }}
      >
        <Text style={{ fontWeight: '700', color: '#161616' }}>Go home</Text>
      </Pressable>
    </SafeAreaView>
  );
}
