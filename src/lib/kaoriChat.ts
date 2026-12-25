import { randomUUID } from 'expo-crypto';
import type { ComponentProps } from 'react';
import type { RichContentCard } from '@/components/chat/RichContentCards';
import { apiClient } from '@/lib/api/client';

type Card = ComponentProps<typeof RichContentCard>['richContent'];
export type Message = {
  _id: string;
  message: string;
  type: 'user' | 'bot';
  richContent?: Card | Card[];
};
export type Thread = { _id: string; title: string; updatedAt: string };
export type Usage = { text: { remaining: number; limit: number; resetsAt: string } };
export type Library = { threads: Thread[]; limit: number | null; usage: Usage; legacy?: boolean };
export type Turn = { message: string; threadId?: string; turnId: string };
export type Reply = { userMessage: Message; botMessage: Message; threadId?: string };
// Single-use handoff. No prompt text in navigation, deep links, storage or analytics.
let queued: { account: string; bot: string; turn: Turn; expires: number } | undefined;
export function queuePrompt(account: string, bot: string, message: string) {
  const turn = { message: message.trim(), turnId: randomUUID() };
  queued = { account, bot, turn, expires: Date.now() + 60000 };
  return turn.turnId;
}
export function takePrompt(account: string, bot: string, id?: string) {
  if (!id || id !== queued?.turn.turnId) return;
  const request = queued;
  queued = undefined;
  if (request.account === account && request.bot === bot && request.expires > Date.now())
    return request.turn;
}
export const threadPath = (bot: string) => `/bot-chat/threads/${bot}`;
export async function loadLibrary(bot: string): Promise<Library> {
  try {
    return await apiClient.get<Library>(threadPath(bot));
  } catch (err) {
    // Compatible with the single-transcript API during the backend rollout only.
    if ((err as { status?: number }).status !== 404) throw err;
    return {
      threads: [],
      limit: null,
      legacy: true,
      usage: await apiClient.get<Usage>('/companion/kaori/usage'),
    };
  }
}
export function sendTurn(bot: string, turn: Turn, legacy = false) {
  return apiClient.post<Reply>(
    legacy ? '/bot-chat/message' : threadPath(bot),
    legacy ? { botId: bot, message: turn.message } : turn,
    { timeout: 90000 },
  );
}
export function sendProblem(err: unknown) {
  const { status, data } = err as { status?: number; data?: { code?: string } };
  if (data?.code === 'CHAT_LIMIT')
    return 'All five chats are saved. Continue one or delete one to make room.';
  if (status === 402) return 'You’ve used today’s questions. Your draft is here for tomorrow.';
  if (status === 429 || status === 409) return 'Give Kaori a moment, then try again.';
  if (status === 408 || status === 0)
    return 'Connection lost. Check your chats before sending again.';
  return 'Kaori couldn’t reply. Your draft is ready to retry.';
}
