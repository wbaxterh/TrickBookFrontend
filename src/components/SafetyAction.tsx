import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef } from 'react';
import { Alert, Pressable } from 'react-native';
import { apiClient } from '@/lib/api/client';
import { useThemeContext } from '@/lib/providers/ThemeProvider';

type Props = {
  kind: 'ai' | 'post' | 'rider' | 'message' | 'comment';
  reference: string;
  excerpt?: string;
  rider?: string;
};
export async function setBlocked(target: string, blocked: boolean) {
  const result = await apiClient.post<{ blocked: boolean }>('/safety/block', { target, blocked });
  if (result?.blocked !== blocked) throw new Error('Block status unavailable');
}
export function SafetyAction({ kind, reference, excerpt, rider }: Props) {
  const { theme } = useThemeContext();
  const busy = useRef(false);
  const label = kind === 'ai' ? 'Report AI response' : `Report ${kind}`;
  const cancel = { text: 'Cancel', style: 'cancel' as const };
  async function submit(reason: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      const result = await apiClient.post<{ received: boolean }>('/safety/report', {
        kind,
        reference,
        reason,
        excerpt: excerpt?.slice(0, 2000),
      });
      if (result?.received !== true) throw new Error();
      Alert.alert('Report received', 'Thanks for helping keep TrickBook safe.');
    } catch {
      Alert.alert('Report not confirmed', `Try again or email ${SUPPORT_EMAIL}.`);
    } finally {
      busy.current = false;
    }
  }
  function report() {
    Alert.alert(
      label,
      excerpt
        ? 'The selected content will be shared with TrickBook for review.'
        : 'Choose a reason to send to TrickBook for review.',
      [
        cancel,
        { text: 'Abuse or unsafe content', onPress: () => submit('unsafe') },
        { text: 'Spam or other issue', onPress: () => submit('other') },
      ],
    );
  }
  function open() {
    if (!rider) return report();
    Alert.alert('Rider safety', 'Choose an action.', [
      cancel,
      { text: label, onPress: report },
      {
        text: 'Block rider',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            'Block rider?',
            'This removes the connection and prevents messages and new requests. Shared chats may become unavailable.',
            [
              cancel,
              {
                text: 'Block',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await setBlocked(rider, true);
                    router.replace('/(tabs)/homies');
                    Alert.alert('Rider blocked', 'Manage blocked riders in Settings → Privacy.');
                  } catch {
                    Alert.alert('Block not confirmed', 'Check Settings → Privacy and retry.');
                  }
                },
              },
            ],
          ),
      },
    ]);
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rider ? `${label} or block rider` : label}
      onPress={open}
      style={{
        minWidth: 48,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'flex-start',
      }}
    >
      <Ionicons name="flag-outline" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

import { SUPPORT_EMAIL } from '@/constants/support';
