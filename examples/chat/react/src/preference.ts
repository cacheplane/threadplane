/**
 * The next-turn generative UI preference. It is sent with every submission as
 * `gen_ui_mode` in the run's input state, the key the Angular shell sends,
 * and the graph treats it as a preference, never as permission.
 */
export const GEN_UI_MODES = ['a2ui', 'json-render', 'answer-ui'] as const;
export type GenUiMode = (typeof GEN_UI_MODES)[number];

/** What the graph uses when nothing was chosen. */
export const DEFAULT_GEN_UI_MODE: GenUiMode = 'a2ui';

export const GEN_UI_OPTIONS: readonly {
  readonly value: GenUiMode;
  readonly label: string;
}[] = [
  { value: 'a2ui', label: 'A2UI' },
  { value: 'json-render', label: 'JSON Render' },
  { value: 'answer-ui', label: 'Answer UI' },
];

const KEY = 'threadplane-chat-react:gen-ui-mode';

export function isGenUiMode(value: unknown): value is GenUiMode {
  return (GEN_UI_MODES as readonly unknown[]).includes(value);
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The saved preference; the default for a missing, stale or unreadable one. */
export function readGenUiMode(storage: Store | null): GenUiMode {
  try {
    const saved = storage?.getItem(KEY);
    // The name of Answer UI before 0.5.0.
    if (saved === 'intelligent-ui') return 'answer-ui';
    return isGenUiMode(saved) ? saved : DEFAULT_GEN_UI_MODE;
  } catch {
    return DEFAULT_GEN_UI_MODE;
  }
}

export function writeGenUiMode(storage: Store | null, mode: GenUiMode): void {
  try {
    storage?.setItem(KEY, mode);
  } catch {
    // A full or blocked store only loses the preference across reloads.
  }
}
