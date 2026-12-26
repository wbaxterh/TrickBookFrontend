import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemeContext } from '@/lib/providers/ThemeProvider';
import {
  focusFor,
  type Goal,
  goalRoute,
  goals,
  isGoal,
  type Onboarding,
  sportLabel,
  type unfinished,
} from '@/lib/riderFocus';

type Props = {
  covers?: Partial<Record<Goal, string | undefined>>;
  onFocus?: (value: Goal | null) => void;
  onCoach?: () => void;
  account: string;
  onboarding?: Onboarding | null;
  sport?: string;
  next?: ReturnType<typeof unfinished>[number];
};
const copy = {
  tricks: ['Find a trick to learn', 'Open Trickipedia'],
  spots: ['Where will you ride?', 'Explore spots'],
  events: ['What’s happening?', 'Browse events'],
  videos: ['Pick a film', 'Open Couch'],
};

export function NextSession({ account, onboarding, sport, next, covers, onFocus, onCoach }: Props) {
  const { theme: palette, colors } = useThemeContext();
  const key = `home-focus:v1:${account}`;
  const [pin, setPin] = useState<Goal | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<Goal | null>(null);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key)
      .then((value) => {
        if (active && isGoal(value)) setPin(value);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, [key]);
  async function save(value: Goal | null) {
    if (busy) return;
    setBusy(true);
    try {
      if (value) await AsyncStorage.setItem(key, value);
      else await AsyncStorage.removeItem(key);
      setPin(value);
      setChoice(null);
      setEditing(false);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const goal = focusFor(onboarding, !!next, choice ?? pin);
  const cover = goal ? covers?.[goal] : undefined;
  const resume = goal === 'tricks' ? next : undefined;
  const [broken, setBroken] = useState<string>();
  const poster = !editing && !!goal && !!cover && broken !== cover;
  useEffect(() => {
    if (ready) onFocus?.(goal);
  }, [goal, onFocus, ready]);
  const theme = poster
    ? { ...palette, text: '#fff', textSecondary: '#f5f5f5', surface: '#101114', border: '#101114' }
    : palette;
  const sportName = sportLabel(sport);
  const open = (target: Goal) => router.navigate(goalRoute(target, sport));
  if (!ready) return null;
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {poster && (
        <View style={styles.cover} pointerEvents="none">
          <Image
            key={cover}
            accessible={false}
            source={{ uri: cover }}
            onError={() => setBroken(cover)}
            style={styles.photo}
          />
          <Image
            accessible={false}
            resizeMode="stretch"
            source={require('../../../assets/images/session-shade.png')}
            style={styles.photo}
          />
        </View>
      )}
      <View style={styles.row}>
        <Text
          style={[
            styles.kicker,
            { color: poster ? '#ffef49' : theme.textSecondary },
            poster && styles.label,
          ]}
        >
          NEXT SESSION
        </Text>
        {goal && (
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            style={[styles.touch, poster && styles.focus]}
            onPress={() => setEditing(!editing)}
          >
            <Text style={{ color: theme.text, fontWeight: '700' }}>
              {editing ? 'Cancel' : 'Change focus'}
            </Text>
          </Pressable>
        )}
      </View>
      {editing || !goal ? (
        <>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            What sounds good today?
          </Text>
          <View style={[styles.options]}>
            {(Object.keys(goals) as Goal[]).map((id) => (
              <Pressable
                accessibilityRole="button"
                key={id}
                disabled={busy}
                onPress={() => {
                  setChoice(id);
                  setEditing(false);
                }}
                style={[styles.option, { borderColor: theme.border }]}
              >
                <Text style={{ color: theme.text, fontWeight: '700' }}>{goals[id]}</Text>
              </Pressable>
            ))}
          </View>
          {pin && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={styles.touch}
              onPress={() => save(null)}
            >
              <Text style={{ color: theme.text }}>Remove pinned focus</Text>
            </Pressable>
          )}
        </>
      ) : (
        <>
          <Text
            accessibilityRole="header"
            numberOfLines={3}
            style={[styles.title, poster && styles.headline, { color: theme.text }]}
          >
            {resume?.name ?? copy[goal][0]}
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 15 }}>
            {resume
              ? `${resume.learning ? 'Learning' : 'To do'} · ${resume.listName || 'My TrickList'}`
              : [sportName, choice ? 'This visit' : pin ? 'Pinned on this device' : 'Your setup']
                  .filter(Boolean)
                  .join(' · ')}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={[styles.primary, { backgroundColor: colors.primary }]}
            onPress={() =>
              resume
                ? router.push({
                    pathname: '/(tabs)/trickbook/list/[listId]',
                    params: { listId: resume.listId, focusTrick: resume.id },
                  })
                : open(goal)
            }
          >
            <Text style={{ color: '#111', fontWeight: '800', fontSize: 16 }}>
              {resume ? 'Resume trick' : copy[goal][1]}
            </Text>
          </Pressable>
          {choice && (
            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                style={styles.touch}
                disabled={busy}
                onPress={() => save(choice)}
              >
                <Text style={{ color: theme.text, fontWeight: '700' }}>
                  Pin focus on this device
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={styles.touch}
                disabled={busy}
                onPress={() => setChoice(null)}
              >
                <Text style={{ color: theme.text }}>Undo</Text>
              </Pressable>
            </View>
          )}
        </>
      )}
      {!poster && onCoach && !editing && (
        <Pressable accessibilityRole="button" style={styles.touch} onPress={onCoach}>
          <Text style={{ fontWeight: '700', color: palette.text }}>
            Ask Kaori for a session idea →
          </Text>
        </Pressable>
      )}
      {error && (
        <Text accessibilityRole="alert" style={{ color: theme.text }}>
          Couldn’t access your pinned focus. Try again.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', left: 0, right: 0, top: 0, height: 278 },
  photo: { width: '100%', height: '100%', position: 'absolute' },
  focus: { backgroundColor: '#101114bf', borderRadius: 22, paddingHorizontal: 14 },
  label: {
    backgroundColor: '#101114d9',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  headline: {
    marginTop: 97,
    fontSize: 30,
    letterSpacing: -0.9,
    textShadowColor: '#000',
    textShadowRadius: 7,
    textShadowOffset: { width: 0, height: 1 },
  },
  card: {
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    borderRadius: 20,
    borderWidth: 1,
    gap: 7,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: { fontWeight: '800', letterSpacing: 1.5, fontSize: 12 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  touch: { minHeight: 44, justifyContent: 'center' },
  primary: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    marginTop: 8,
    padding: 10,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  option: {
    flexGrow: 1,
    minWidth: '45%',
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    minHeight: 46,
  },
});
