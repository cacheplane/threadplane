/* eslint @typescript-eslint/no-unused-vars: "off" */
import type { AIMessage, BaseMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { Assert, Equal } from './decisions/type-assert.type-test.js';
import {
  answerUiNode,
  answerUiMessages,
  createAnswerUi,
  selectGenerativeUiFormat,
  type GenerativeUiFormat,
  type SelectGenerativeUiFormatInput,
} from './index.js';

export type FormatIsTheFourNamesAndAFormerOne = Assert<
  Equal<GenerativeUiFormat, 'a2ui' | 'json-render' | 'answer-ui' | 'markdown' | 'intelligent-ui'>
>;
export type ResultIsAFormat = Assert<
  Equal<ReturnType<typeof selectGenerativeUiFormat>, GenerativeUiFormat>
>;
export type InputIsExported = Assert<
  Equal<Parameters<typeof selectGenerativeUiFormat>[0], SelectGenerativeUiFormatInput>
>;

declare const state: { gen_ui_mode?: string; formats?: string[] };
const allowed = ['a2ui', 'json-render', 'answer-ui'] as const;

// Untyped state values are accepted for the preference and the client's list.
const chosen: GenerativeUiFormat = selectGenerativeUiFormat({
  preference: state.gen_ui_mode,
  supported: state.formats,
  allowed,
  fallback: 'a2ui',
});
void chosen;
selectGenerativeUiFormat({ allowed: [] });
selectGenerativeUiFormat({ preference: null, supported: null, allowed });

// @ts-expect-error allowed is required
selectGenerativeUiFormat({ preference: 'a2ui' });
// @ts-expect-error allowed is server configuration and holds only known formats
selectGenerativeUiFormat({ allowed: ['html'] });
// @ts-expect-error the fallback is a known format
selectGenerativeUiFormat({ allowed, fallback: 'html' });

declare const model: {
  invoke(messages: BaseMessage[], config?: RunnableConfig): Promise<AIMessage>;
};
const node = answerUiNode(model, 'instructions', { compile: (text: string) => text });
const ui = createAnswerUi({ allowedCapabilities: ['geometry'] });
answerUiNode(model);
answerUiNode(model, { ui, selection: () => ({ capabilities: ['geometry'] }) });
answerUiMessages({ messages: [], prepared: ui.prepare() });
// @ts-expect-error only known capabilities are allowed in application configuration
createAnswerUi({ defaultCapabilities: ['unregistered'] });
// @ts-expect-error raw controls must never enter the traced input helper
answerUiMessages({ messages: [], prepared: ui.prepare(), controls: {} });
export type NodeReturnsTheOriginalMessage = Assert<
  Equal<Awaited<ReturnType<typeof node>>, { messages: AIMessage[] }>
>;

// Applications can still supply their own synchronous instruction resolver.
declare function resolveInstructions(
  questions?: readonly string[],
  context?: { readonly previousBlock?: boolean }
): string;
const perTurn = answerUiNode(model, resolveInstructions);
export type ResolverPreservesNodeType = Assert<Equal<typeof perTurn, typeof node>>;
answerUiNode(model, (questions) => questions.length ? 'Answer' : 'Instructions');
answerUiNode(model, (questions, context) => {
  // @ts-expect-error the previous answer contributes no text
  void context?.source;
  return context?.previousBlock && questions.length > 1 ? 'Follow-up' : 'Answer';
});
// @ts-expect-error instruction resolution is synchronous
answerUiNode(model, async () => 'instructions');
