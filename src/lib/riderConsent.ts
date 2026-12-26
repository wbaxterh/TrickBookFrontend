import { Alert, Linking } from 'react-native';
import { useAuthStore } from './stores/authStore';

// In memory only. Sign-out, account changes and restarting require new approval.
const approvals = new Set<string>();
let lastUser: string | undefined;
let prompting = false;
function account() {
  const u = useAuthStore.getState().user;
  return u?.id || u?._id;
}
useAuthStore.subscribe?.(() => {
  if (account() !== lastUser) approvals.clear();
  lastUser = account();
});
export async function confirmUse(kind: 'ai' | 'post') {
  const id = account();
  if (!id || prompting) return false;
  if (lastUser !== id) {
    approvals.clear();
    lastUser = id;
  }
  if (approvals.has(kind)) return true;
  prompting = true;
  const ai = kind === 'ai';
  try {
    const allowed = await new Promise<boolean>((resolve) =>
      Alert.alert(
        ai ? 'Share with AI providers?' : 'Before you share',
        ai
          ? 'TrickBook sends your messages, relevant chat history and rider context to third-party AI services for coaching. Voice features may also use speech providers. Avoid sensitive information. Allow this for this session?'
          : 'Only share content you have rights to. Harassment, hate, sexual exploitation and dangerous abuse are prohibited. By sharing you agree to the Terms of Use.',
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          {
            text: ai ? 'Privacy policy' : 'View terms',
            onPress: () => {
              resolve(false);
              Linking.openURL(
                `https://thetrickbook.com/${ai ? 'privacy-policy' : 'terms-conditions'}`,
              ).catch(() => Alert.alert('Couldn’t open link'));
            },
          },
          { text: ai ? 'Allow' : 'Agree and share', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );
    if (!allowed || id !== account()) return false;
    approvals.add(kind);
    return true;
  } finally {
    prompting = false;
  }
}
