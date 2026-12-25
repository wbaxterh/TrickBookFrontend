import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Image, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { queuePrompt } from '@/lib/kaoriChat';

export function AskKaori({
  account,
  bot,
}: {
  account: string;
  bot: { _id: string; imageUri?: string };
}) {
  const [draft, setDraft] = useState('');
  const opening = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opening.current = false;
    }, []),
  );
  function open(history = false) {
    if (opening.current) return;
    opening.current = true;
    Keyboard.dismiss();
    const turn = !history && draft.trim() ? queuePrompt(account, bot._id, draft) : undefined;
    if (turn) setDraft('');
    router.push({
      pathname: '/kaori',
      params: { botId: bot._id, ...(turn ? { turn } : {}), ...(history ? { history: '1' } : {}) },
    });
  }
  return (
    <View style={styles.shell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open Kaori chat"
        onPress={() => open(true)}
      >
        {bot.imageUri ? (
          <Image source={{ uri: bot.imageUri }} style={styles.avatar} />
        ) : (
          <Ionicons name="sparkles" color="#ffed45" size={32} />
        )}
      </Pressable>
      <View style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" onPress={() => open(true)}>
          <Text style={styles.title}>ASK KAORI ✦</Text>
        </Pressable>
        <TextInput
          accessibilityLabel="Ask Kaori"
          style={styles.input}
          placeholder="What should I try next?"
          placeholderTextColor="#e6e6e8"
          value={draft}
          onChangeText={setDraft}
          maxLength={1000}
          returnKeyType="send"
          onSubmitEditing={() => open()}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={draft.trim() ? 'Send to Kaori' : 'Open Kaori chat'}
        onPress={() => open()}
        style={styles.send}
      >
        <Ionicons name={draft.trim() ? 'arrow-up' : 'arrow-forward'} color="#151515" size={23} />
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  shell: {
    marginHorizontal: 20,
    marginBottom: 16,
    borderRadius: 19,
    backgroundColor: '#19191d',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  avatar: { width: 46, height: 46, borderRadius: 23, borderColor: '#ffed45', borderWidth: 1.5 },
  title: { color: '#fff34d', fontSize: 12, fontWeight: '900', letterSpacing: 1.35 },
  input: { color: '#fff', fontSize: 15, padding: 0, minHeight: 29 },
  send: {
    backgroundColor: '#fff04b',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
