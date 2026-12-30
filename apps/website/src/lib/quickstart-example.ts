export const QUESTION = 'Where should I start a day in Portland?';
export const REPLY = 'Let’s start at Powell’s Books.';
export const DELAY_MS = 260;

export const chatViews = {
  chat: 'Chat',
  header: 'Custom header',
  transcript: 'Transcript',
} as const;

export type ChatView = keyof typeof chatViews;

export const localReplies = {
  slow: 'Slow reply',
  instant: 'Instant',
  error: 'Error',
} as const;
export type LocalReply = keyof typeof localReplies;

export const messages = [
  { role: 'user', content: QUESTION },
  { role: 'assistant', content: REPLY },
] as const;

// Keep the space with the following word, just like the chunks in the guide.
export function tokensForReply(text: string): string[] {
  return text.match(/\s*\S+/g) ?? [];
}
