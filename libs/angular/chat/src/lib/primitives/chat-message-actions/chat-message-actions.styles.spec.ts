import { describe, it, expect } from 'vitest';
import { CHAT_MESSAGE_ACTIONS_STYLES } from '../../styles/chat-message-actions.styles';

describe('CHAT_MESSAGE_ACTIONS_STYLES', () => {
  it('keeps standalone actions visible and limits hover reveal to messages', () => {
    const host = CHAT_MESSAGE_ACTIONS_STYLES.match(/:host\s*\{([^}]*)\}/)?.[1];
    expect(host).toBeDefined();
    expect(host).not.toMatch(/opacity:\s*0|pointer-events:\s*none/);
    expect(CHAT_MESSAGE_ACTIONS_STYLES).toMatch(/:host-context\(chat-message\)\s*\{[^}]*opacity:\s*0/);
  });

  it('reserves space around the latest actions only inside a message', () => {
    const normalized = CHAT_MESSAGE_ACTIONS_STYLES.replace(/\s+/g, ' ');
    expect(normalized).not.toMatch(/:host\s*\{[^}]*padding:/);
    expect(normalized).toMatch(/:host-context\(chat-message\)\s*\{[^}]*padding:\s*16px\s+0\s+12px\s+0\s*;/);
  });

  it('compacts the reserved row under earlier answers to 4px top / 0 bottom', () => {
    const normalized = CHAT_MESSAGE_ACTIONS_STYLES.replace(/\s+/g, ' ');
    expect(normalized).toMatch(
      /:host-context\(chat-message\[data-role="assistant"\]:not\(\[data-current="true"\]\)\)\s*\{\s*padding:\s*4px\s+0\s+0\s+0\s*;\s*\}/,
    );
  });
});
