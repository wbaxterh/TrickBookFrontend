import { Ionicons } from '@expo/vector-icons';
import { randomUUID } from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RichContentCard } from '@/components/chat/RichContentCards';
import { apiClient } from '@/lib/api/client';
import {
  type Library,
  loadLibrary,
  type Message,
  sendProblem,
  sendTurn,
  type Turn,
  takePrompt,
  threadPath,
} from '@/lib/kaoriChat';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import { useAuthStore } from '@/lib/stores/authStore';

const yellow = '#fff04b';
const prompts = ['Plan a 20-minute session', 'Help me choose my next trick', 'Find a spot to ride'];
export default function Kaori() {
  const { botId, turn, history } = useLocalSearchParams<{
    botId: string;
    turn?: string;
    history?: string;
  }>();
  const account = useAuthStore((s) => s.user?.id || s.user?._id);
  if (!account || typeof botId !== 'string' || !/^[a-f0-9]{24}$/.test(botId)) return null;
  return (
    <Chat
      key={`${account}:${botId}:${turn}`}
      account={account}
      bot={botId}
      prompt={turn}
      showHistory={history === '1'}
    />
  );
}
function Chat({
  account,
  bot,
  prompt,
  showHistory,
}: {
  account: string;
  bot: string;
  prompt?: string;
  showHistory: boolean;
}) {
  const { theme } = useThemeContext();
  const fg = { color: theme.text };
  const muted = { color: theme.textSecondary };
  const [library, setLibrary] = useState<Library>();
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'chat' | 'history' | 'archive'>(
    showHistory ? 'history' : 'chat',
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const drafts = useRef(new Map<string, string>());
  const [id, setId] = useState<string>();
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [pending, setPending] = useState('');
  const locked = useRef(false);
  const retry = useRef<Turn | undefined>(undefined);
  const initial = useRef<Turn | undefined>(undefined);
  const [refresh, reload] = useState(0);
  const current = () => {
    const user = useAuthStore.getState().user;
    return (user?.id || user?._id) === account;
  };
  const full = (l: Library) => l.limit !== null && l.threads.length >= l.limit;
  const reset = library?.usage.text.resetsAt;
  const blocked = library?.usage.text.remaining === 0 && !!reset && Date.parse(reset) > Date.now();
  async function submit(request: Turn, l: Library) {
    if (locked.current || !current()) return;
    if (!request.threadId && full(l)) {
      setDraft(request.message);
      setView('history');
      setError('Your saved chats are full. Continue one or delete one to start fresh.');
      return;
    }
    if (!l.usage.text.remaining && Date.parse(l.usage.text.resetsAt) > Date.now()) {
      setDraft(request.message);
      return;
    }
    if (!(await confirmUse('ai'))) {
      if (current()) setDraft(request.message);
      return;
    }
    if (locked.current || !current()) return;
    locked.current = true;
    setPending(request.message);
    setDraft('');
    setError('');
    try {
      const result = await sendTurn(bot, request, l.legacy);
      if (!current()) return;
      if (!result.userMessage || !result.botMessage) throw new Error('No reply');
      setPending('');
      drafts.current.delete(request.threadId ?? 'new');
      retry.current = undefined;
      setId(result.threadId);
      setMessages((prev) => [
        result.botMessage,
        result.userMessage,
        ...prev.filter((m) => m._id !== result.botMessage._id && m._id !== result.userMessage._id),
      ]);
      setLibrary({
        ...l,
        usage: {
          ...l.usage,
          text: { ...l.usage.text, remaining: Math.max(0, l.usage.text.remaining - 1) },
        },
      });
    } catch (err) {
      retry.current = request;
      setDraft(request.message);
      setError(sendProblem(err));
      if ((err as { data?: { code?: string } }).data?.code === 'CHAT_LIMIT') setView('history');
    } finally {
      try {
        const latest = await loadLibrary(bot);
        if (current()) setLibrary(latest);
      } catch {
        setError('Couldn’t refresh chat history. Tap Chats to retry.');
      }
      locked.current = false;
      setPending('');
    }
  }
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    initial.current ??= takePrompt(account, bot, prompt);
    (async () => {
      try {
        const data = await loadLibrary(bot);
        if (!live || !current()) return;
        if (data.legacy) {
          const old = await apiClient.get<Message[]>(`/bot-chat/history/${bot}`);
          if (!live || !current()) return;
          setMessages(old.slice().reverse());
          setView('chat');
        }
        setLibrary(data);
        if (initial.current) {
          const first = initial.current;
          initial.current = undefined;
          void submit(first, data);
        }
      } catch (e) {
        if (!live) return;
        const failure = e as { status?: number; message?: string };
        if (
          failure.status === 401 ||
          (failure.status === 400 && failure.message === 'Invalid token.')
        ) {
          setExpired(true);
          setLibrary(undefined);
          setError('Sign in again to open your private chats.');
        } else setError('Couldn’t load your chats. Try again.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [account, bot, prompt, refresh]);
  useEffect(() => {
    if (!reset) return;
    const timer = setTimeout(
      () => reload((n) => n + 1),
      Math.max(1000, Date.parse(reset) - Date.now() + 1000),
    );
    return () => clearTimeout(timer);
  }, [reset]);
  async function select(next?: string) {
    if (locked.current) return;
    setLoading(true);
    setError('');
    try {
      const rows = next
        ? await apiClient.get<Message[]>(
            next === 'archive' ? `/bot-chat/history/${bot}` : `${threadPath(bot)}/${next}`,
          )
        : [];
      drafts.current.set(id ?? 'new', draft);
      setDraft(drafts.current.get(next ?? 'new') ?? '');
      setMessages(rows.slice().reverse());
      setId(next);
      setView(next === 'archive' ? 'archive' : 'chat');
      retry.current = undefined;
    } catch {
      setError('Couldn’t open this chat. Try again.');
    } finally {
      setLoading(false);
    }
  }
  function remove(thread: string) {
    Alert.alert('Delete saved chat?', 'This conversation will be removed from your account.', [
      { text: 'Cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (!current()) return;
          setLoading(true);
          try {
            await apiClient.delete(`${threadPath(bot)}/${thread}`);
            drafts.current.delete(thread);
            if (id === thread) {
              setDraft(drafts.current.get('new') ?? '');
              setId(undefined);
              setMessages([]);
            }
            reload((n) => n + 1);
          } catch {
            setError('Couldn’t delete this chat. Try again.');
            setLoading(false);
          }
        },
      },
    ]);
  }
  function send() {
    if (!library || !draft.trim() || blocked) return;
    const message = draft.trim();
    const previous = retry.current;
    void submit(
      previous && previous.message === message && previous.threadId === id
        ? previous
        : { message, threadId: id, turnId: randomUUID() },
      library,
    );
  }
  const usage = library?.usage.text;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={s.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={s.icon}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        >
          <Ionicons name="arrow-back" color={theme.text} size={24} />
        </Pressable>
        <Image
          style={s.avatar}
          source={{ uri: 'https://api.thetrickbook.com/assets/kaori-avatar.jpg' }}
        />
        <View style={{ flex: 1 }}>
          <Text style={[s.name, fg]}>Kaori</Text>
          <Text style={muted}>
            {usage ? `${usage.remaining} of ${usage.limit} left today` : 'AI companion'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={!!pending || loading || library?.legacy || !library}
          style={s.icon}
          onPress={() => {
            if (view === 'history') {
              setView(id === 'archive' ? 'archive' : 'chat');
              return;
            }
            setView('history');
            reload((n) => n + 1);
          }}
        >
          <Text style={[fg, { fontWeight: '700' }]}>
            {!library || library.legacy ? '' : view === 'history' ? 'Done' : 'Chats'}
          </Text>
        </Pressable>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={[s.notice, fg]}>
          {error}
        </Text>
      )}
      {loading ? (
        <ActivityIndicator style={{ flex: 1 }} />
      ) : expired ? (
        <View style={s.pad}>
          <Pressable
            accessibilityRole="button"
            style={s.action}
            onPress={() => useAuthStore.getState().logout()}
          >
            <Text style={s.bold}>Return to sign in</Text>
          </Pressable>
        </View>
      ) : !library ? (
        <Pressable style={s.action} onPress={() => reload((n) => n + 1)}>
          <Text>Retry</Text>
        </Pressable>
      ) : view === 'history' ? (
        <ScrollView contentContainerStyle={s.pad}>
          <Text style={[s.title, fg]}>Your chats</Text>
          <Text style={muted}>
            {library.limit === null
              ? 'Saved conversations'
              : `${library.threads.length} of ${library.limit} saved · Free`}
          </Text>
          {!full(library) && (
            <Pressable style={s.action} onPress={() => select()}>
              <Text style={s.bold}>+ New chat</Text>
            </Pressable>
          )}
          {library.threads.map((t) => (
            <View key={t._id} style={[s.row, { backgroundColor: theme.surface, borderRadius: 16 }]}>
              <Pressable
                accessibilityRole="button"
                style={{ flex: 1 }}
                onPress={() => select(t._id)}
              >
                <Text numberOfLines={2} style={[s.bold, fg]}>
                  {t.title}
                </Text>
                <Text style={muted}>{new Date(t.updatedAt).toLocaleDateString()}</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={`Delete ${t.title}`}
                accessibilityRole="button"
                style={s.icon}
                onPress={() => remove(t._id)}
              >
                <Ionicons name="trash-outline" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>
          ))}
          <Pressable style={s.icon} onPress={() => select('archive')}>
            <Text style={fg}>Earlier Kaori messages →</Text>
          </Pressable>
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <FlatList
            inverted
            keyboardShouldPersistTaps="handled"
            data={messages}
            keyExtractor={(m) => m._id}
            contentContainerStyle={s.pad}
            ListHeaderComponent={
              pending ? (
                <View>
                  <Text style={[s.bubble, s.mine]}>{pending}</Text>
                  <Text style={muted}>Kaori is thinking…</Text>
                </View>
              ) : null
            }
            ListEmptyComponent={
              !pending ? (
                <View style={s.pad}>
                  <Text style={[s.title, fg]}>
                    {view === 'archive' ? 'No earlier messages' : 'What are you working on?'}
                  </Text>
                  {view !== 'archive' &&
                    prompts.map((p) => (
                      <Pressable
                        key={p}
                        style={[s.option, { borderColor: theme.border }]}
                        onPress={() => setDraft(p)}
                      >
                        <Text style={fg}>{p}</Text>
                      </Pressable>
                    ))}
                </View>
              ) : null
            }
            renderItem={({ item }) => (
              <View>
                <Text
                  selectable
                  style={[
                    s.bubble,
                    item.type === 'user'
                      ? s.mine
                      : { backgroundColor: theme.surface, color: theme.text },
                  ]}
                >
                  {item.message}
                </Text>
                {item.type !== 'user' && (
                  <SafetyAction kind="ai" reference={item._id} excerpt={item.message} />
                )}
                {item.richContent &&
                  [item.richContent]
                    .flat()
                    .map((card, index) => (
                      <RichContentCard key={`${item._id}-${index}`} richContent={card} />
                    ))}
              </View>
            )}
          />
          {blocked && reset && (
            <Text style={[s.notice, fg]}>
              Daily limit reached. Resets {new Date(reset).toLocaleString()}.
            </Text>
          )}
          {view === 'archive' ? (
            <Pressable style={s.action} onPress={() => setView('history')}>
              <Text style={s.bold}>Back to chats</Text>
            </Pressable>
          ) : (
            <View style={s.row}>
              <TextInput
                accessibilityLabel="Message Kaori"
                placeholder="Message Kaori…"
                placeholderTextColor={theme.textSecondary}
                style={[s.input, fg, { backgroundColor: theme.surface }]}
                multiline
                value={draft}
                maxLength={1000}
                editable={!pending}
                onChangeText={setDraft}
              />
              <Pressable
                accessibilityLabel="Send message"
                accessibilityRole="button"
                style={[s.action, { opacity: blocked || !draft.trim() ? 0.45 : 1 }]}
                disabled={!!pending || blocked || !draft.trim()}
                onPress={send}
              >
                <Ionicons name="arrow-up" color="#171717" size={23} />
              </Pressable>
            </View>
          )}
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, padding: 12, alignItems: 'center' },
  icon: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  avatar: { height: 42, width: 42, borderRadius: 21 },
  name: { fontWeight: '900', fontSize: 20 },
  title: { fontSize: 27, fontWeight: '800' },
  notice: { padding: 14 },
  pad: { padding: 16, gap: 12 },
  action: {
    backgroundColor: yellow,
    borderRadius: 22,
    minHeight: 46,
    minWidth: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bold: { fontWeight: '700', fontSize: 16 },
  bubble: {
    fontSize: 16,
    lineHeight: 23,
    padding: 14,
    borderRadius: 18,
    maxWidth: '92%',
    alignSelf: 'flex-start',
  },
  mine: { alignSelf: 'flex-end', backgroundColor: yellow, color: '#151515' },
  input: {
    flex: 1,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 46,
    maxHeight: 128,
    borderRadius: 22,
  },
  option: { borderWidth: 1, padding: 14, borderRadius: 14 },
});

import { SafetyAction } from '@/components/SafetyAction';
import { confirmUse } from '@/lib/riderConsent';
