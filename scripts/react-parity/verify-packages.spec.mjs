import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import ts from 'typescript';

// Export contract fixtures need a callable value for each supported name.
const stubExport = () => undefined;

/**
 * The plain declaration proofs below compile hundreds of mutated fixtures.
 * Each fixture's own declarations are checked strictly (skipLibCheck: false),
 * but TypeScript's bundled lib files never change between compiles: parse them
 * once and skip re-checking them, or a single proof spends minutes re-reading
 * lib.dom.d.ts.
 */
const plainDeclarationOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  strict: true,
  skipLibCheck: false,
  skipDefaultLibCheck: true,
  noEmit: true,
  types: [],
};
const plainDeclarationHost = ts.createCompilerHost(plainDeclarationOptions);
const defaultLibDirectory = plainDeclarationHost.getDefaultLibLocation();
const defaultLibFiles = new Map();
const readSourceFile = plainDeclarationHost.getSourceFile.bind(plainDeclarationHost);
plainDeclarationHost.getSourceFile = (fileName, ...rest) => {
  if (!fileName.startsWith(defaultLibDirectory)) return readSourceFile(fileName, ...rest);
  if (!defaultLibFiles.has(fileName)) defaultLibFiles.set(fileName, readSourceFile(fileName, ...rest));
  return defaultLibFiles.get(fileName);
};
function plainDeclarationDiagnostics(source) {
  const program = ts.createProgram([source], plainDeclarationOptions, plainDeclarationHost);
  return ts
    .getPreEmitDiagnostics(program)
    .map((error) => ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    .join('\n');
}

test('plain declaration proof checks exact public citation display contracts before React chat', (t) => {
  const consumer = mkdtempSync(
    join(tmpdir(), 'threadplane-citation-display-types-')
  );
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  writeFileSync(join(consumer, 'package.json'), '{"type":"module"}');
  const core = join(consumer, 'node_modules/@threadplane/core');
  const content = join(consumer, 'node_modules/@threadplane/content');
  mkdirSync(core, { recursive: true });
  mkdirSync(content, { recursive: true });
  writeFileSync(
    join(core, 'package.json'),
    JSON.stringify({
      name: '@threadplane/core',
      type: 'module',
      exports: { '.': { types: './index.d.ts' } },
    })
  );
  writeFileSync(
    join(core, 'index.d.ts'),
    'export interface Citation { readonly id: string; readonly index: number; readonly url?: string; }'
  );
  writeFileSync(
    join(content, 'package.json'),
    JSON.stringify({
      name: '@threadplane/content',
      type: 'module',
      exports: { './messages': { types: './index.d.ts' } },
    })
  );
  const declaration = `import type { Citation } from '@threadplane/core';
export type CitationTypeIcon = 'web' | 'file' | 'app' | 'memory' | 'generic';
export interface CitationTypeMeta { readonly type: string; readonly label: string | null; readonly icon: CitationTypeIcon; readonly tone: CitationTypeIcon; readonly isKnown: boolean; }
export interface CitationImageVisual { readonly kind: 'image'; readonly iconUrl: string; }
export interface CitationTypeIconVisual { readonly kind: 'type-icon'; readonly icon: CitationTypeIcon; readonly tone: CitationTypeIcon; readonly label: string | null; }
export interface CitationMonogramVisual { readonly kind: 'monogram'; readonly monogram: string; readonly color: string; }
export type CitationSourceVisual = CitationImageVisual | CitationTypeIconVisual | CitationMonogramVisual;
export declare function deriveDomain(url?: string): string | null;
export declare function deriveSourceType(citation: Citation): string;
export declare function deriveMonogram(citation: Citation): string;
export declare function monogramHue(seed: string): number;
export declare function formatPublished(value?: string | number | Date): string | null;
export declare function monogramColor(citation: Citation): string;
export declare function citationTypeMeta(citation: Citation): CitationTypeMeta;
export declare function citationTypeLabel(citation: Citation): string | null;
export declare function citationSourceVisual(citation: Citation): CitationSourceVisual;`;
  const source = join(consumer, 'index.ts');
  const probe = packageVerifier.plainExportTypes([
    '@threadplane/content/messages',
  ]);
  assert.match(probe, /CitationSourceVisualContract/);
  assert.doesNotMatch(probe, /from 'react'/);
  writeFileSync(source, probe);
  const compile = (text) => {
    writeFileSync(join(content, 'index.d.ts'), text);
    return plainDeclarationDiagnostics(source);
  };
  assert.equal(compile(declaration), '');
  for (const [before, after] of [
    ['readonly type: string;', 'type: string;'],
    ['readonly iconUrl: string;', 'iconUrl: string;'],
    ["readonly kind: 'image';", "readonly kind: 'type-icon';"],
    ['readonly color: string;', 'color: string;'],
    ['readonly tone: CitationTypeIcon;', 'tone: CitationTypeIcon;'],
    [
      'readonly monogram: string;',
      'readonly monogram: string; readonly extra: string;',
    ],
    [
      'CitationImageVisual | CitationTypeIconVisual | CitationMonogramVisual;',
      'any;',
    ],
    ["'web' | 'file' | 'app' | 'memory' | 'generic'", 'any'],
    ['url?: string', 'url: string'],
    ['url?: string', 'url?: any'],
    ['seed: string', 'seed: number'],
    ['value?: string | number | Date', 'value?: string | number'],
    [
      'deriveDomain(url?: string): string | null',
      'deriveDomain(url?: string): string',
    ],
    [
      'citationTypeLabel(citation: Citation): string | null',
      'citationTypeLabel(citation: Citation): any',
    ],
    [
      'citationSourceVisual(citation: Citation): CitationSourceVisual',
      'citationSourceVisual(citation: any): CitationSourceVisual',
    ],
  ]) {
    assert.ok(declaration.includes(before), before);
    assert.match(
      compile(declaration.replace(before, after)),
      /false.*true/,
      `${before} → ${after}`
    );
  }
});

test('content messages requires exactly its factory, presentation functions and nine pure display functions', () => {
  const names = [
    'createMessageContent',
    'createNewReplies',
    'classifyMessageContent',
    'renderableSpec',
    'a2uiMarker',
    'answerUiLimits',
    'answerUiEligible',
    'namesAnswerUi',
    'loadMessageParts',
    'presentMessage',
    'deriveDomain',
    'deriveSourceType',
    'deriveMonogram',
    'monogramHue',
    'formatPublished',
    'monogramColor',
    'citationTypeMeta',
    'citationTypeLabel',
    'citationSourceVisual',
  ];
  const entry = Object.fromEntries(names.map((name) => [name, stubExport]));
  assert.doesNotThrow(() =>
    packageVerifier.assertSupportedExports('content/messages', entry)
  );
  for (const name of names) {
    const missing = { ...entry };
    delete missing[name];
    assert.throws(
      () => packageVerifier.assertSupportedExports('content/messages', missing),
      /missing supported contract/
    );
  }
  assert.throws(
    () =>
      packageVerifier.assertSupportedExports('content/messages', {
        ...entry,
        surprise: stubExport,
      }),
    /unexpected exports/
  );
});

test('content message-parts owns the tracker and the locator, and content messages exports neither', () => {
  const entry = { createMessageParts: stubExport, answerUiBlocks: stubExport };
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('content/message-parts', entry));
  for (const name of Object.keys(entry)) {
    const missing = { ...entry };
    delete missing[name];
    assert.throws(() => packageVerifier.assertSupportedExports('content/message-parts', missing), /missing supported contract/);
    // A value export of content/messages would be in every chat's initial load.
    assert.ok(!packageVerifier.supportedExportNames('content/messages').includes(name));
  }
  assert.throws(() => packageVerifier.assertSupportedExports('content/message-parts', { ...entry, surprise: stubExport }), /unexpected exports/);
});

test('content messages never reaches the parts tracker through a static import', () => {
  // A bundler keeps a lazily loaded module out of the initial JavaScript only
  // when no module loaded up front imports it statically, and an unused
  // re-export counts. So nothing the entry reaches may import the tracker,
  // the scanner or the Copy prose except through import() or for types.
  const messages = fileURLToPath(new URL('../../libs/content/src/messages/', import.meta.url));
  const reach = (entry) => {
    const seen = new Set();
    const visit = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      // Statements that survive compilation: not `import type` or `export type`.
      for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'(\.[^']+)'/gm)) {
        const next = join(dirname(file), specifier.replace(/\.js$/, '.ts'));
        if (existsSync(next)) visit(next);
      }
    };
    visit(entry);
    return [...seen].map((file) => relative(messages, file));
  };
  const lazy = ['create-message-parts.ts', 'answer-ui.ts', 'message-prose.ts'];
  const eager = reach(join(messages, 'index.ts'));
  assert.ok(eager.includes('create-message-content.ts') && eager.includes('load-message-parts.ts'));
  assert.deepEqual(eager.filter((file) => lazy.includes(file)), []);
  assert.match(readFileSync(join(messages, 'load-message-parts.ts'), 'utf8'), /import\('\.\/create-message-parts\.js'\)/);
  // The entry that exports them reaches all three.
  const parts = reach(join(messages, '../message-parts/index.ts'));
  assert.deepEqual(lazy.filter((file) => !parts.includes(file)), []);
  // esbuild writes a chunk for a dynamic import even when it drops the code
  // that would load it, and moves whatever that chunk shares with the
  // application into the initial JavaScript. So the lazy modules share two
  // small modules and no package: the Markdown parser is handed to them, and
  // the reader before it imports nothing.
  const reader = '../markdown/parser-text.js';
  assert.doesNotMatch(readFileSync(join(messages, reader.replace('.js', '.ts')), 'utf8'), /^import /m);
  for (const file of lazy) {
    const source = readFileSync(join(messages, file), 'utf8');
    const imported = [...source.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)].map(([, specifier]) => specifier);
    assert.deepEqual(
      imported.filter((specifier) => !['./create-message-parts.js', './answer-ui.js', './message-prose.js', './answer-ui-policy.js', reader].includes(specifier)),
      [],
      `${file} imports a module an application may load up front`
    );
  }
});

test('plain declaration proof checks exact opt-in Markdown preview contract', t => {
  const consumer = mkdtempSync(join(tmpdir(), 'threadplane-inline-preview-types-'));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  writeFileSync(join(consumer, 'package.json'), '{"type":"module"}');
  for (const [name, entry, declaration] of [
    ['react', 'markdown', `export interface MarkdownProps { readonly snapshot: import('@threadplane/content/markdown').MarkdownSnapshot; readonly className?: string; readonly citations?: readonly import('@threadplane/core').Citation[]; readonly citationPreview?: boolean; readonly math?: (latex: string, options: { readonly display: boolean }) => string | null | undefined; readonly components?: MarkdownComponents; }\nexport type MarkdownComponents = { readonly 'code-block'?: (props: { readonly text: string }) => unknown };\nexport declare function Markdown(props: MarkdownProps): unknown;`],
    ['content', 'markdown', 'export interface MarkdownSnapshot { readonly accepted: string; }'],
    ['core', '', 'export interface Citation { readonly id: string; readonly index: number; }'],
  ]) {
    const directory = join(consumer, 'node_modules/@threadplane', name);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@threadplane/' + name, type: 'module', exports: { [entry ? './' + entry : '.']: { types: './index.d.ts' } } }));
    writeFileSync(join(directory, 'index.d.ts'), declaration);
  }
  const source = join(consumer, 'index.ts');
  const probe = packageVerifier.plainExportTypes(['@threadplane/react/markdown']);
  assert.match(probe, /MarkdownContract/);
  writeFileSync(source, probe);
  const declarationPath = join(consumer, 'node_modules/@threadplane/react/index.d.ts');
  const declaration = readFileSync(declarationPath, 'utf8');
  const compile = text => {
    writeFileSync(declarationPath, text);
    return plainDeclarationDiagnostics(source);
  };
  assert.equal(compile(declaration), '');
  for (const replacement of ['', 'citationPreview?: boolean;', 'readonly citationPreview: boolean;', 'readonly citationPreview?: any;', 'readonly citationPreview?: string;'])
    assert.match(compile(declaration.replace('readonly citationPreview?: boolean;', replacement)), /false.*true/, replacement);
  assert.match(compile(declaration.replace('readonly className?: string;', '')), /false.*true/);
  assert.match(compile(declaration.replace('props: MarkdownProps', 'props: any')), /false.*true/);
  assert.match(compile(declaration.replace(' readonly components?: MarkdownComponents;', '')), /false.*true/);
});

test('plain declaration proof checks exact passive StateDiff types', t => {
  const consumer = mkdtempSync(join(tmpdir(), 'threadplane-state-diff-types-'));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  const directory = join(consumer, 'node_modules/@threadplane/react');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@threadplane/react', type: 'module', exports: { './debug': { types: './debug.d.ts' } } }));
  writeFileSync(join(consumer, 'package.json'), '{"type":"module"}');
  const declaration = `export type DebugValue = null | boolean | number | string | readonly DebugValue[] | { readonly [key: string]: DebugValue };
export interface StateDiffProps { readonly before: DebugValue; readonly after: DebugValue; readonly label?: string; readonly className?: string; }
export declare function StateDiff(props: StateDiffProps): unknown;`;
  const source = join(consumer, 'index.ts');
  writeFileSync(source, packageVerifier.plainExportTypes(['@threadplane/react/debug']));
  const compile = text => {
    writeFileSync(join(directory, 'debug.d.ts'), text);
    return plainDeclarationDiagnostics(source);
  };
  assert.equal(compile(declaration), '');
  for (const [before, after] of [
    ['readonly before: DebugValue;', 'before: DebugValue;'],
    ['readonly before: DebugValue;', 'readonly before?: DebugValue;'],
    ['readonly before: DebugValue;', 'readonly before: unknown;'],
    ['readonly after: DebugValue;', 'after: DebugValue;'],
    ['readonly after: DebugValue;', 'readonly after: any;'],
    ['readonly label?: string;', 'label?: string;'],
    ['readonly label?: string;', 'readonly label: string;'],
    ['readonly className?: string;', 'readonly className?: number;'],
    ['readonly className?: string;', 'readonly className?: string; readonly onRefresh?: () => void;'],
  ]) {
    const start = declaration.indexOf('export interface StateDiffProps');
    const end = declaration.indexOf('\nexport declare', start);
    const original = declaration.slice(start, end);
    assert.ok(original.includes(before));
    const mutated = declaration.slice(0, start) + original.replace(before, after) + declaration.slice(end);
    assert.equal(mutated.slice(0, start), declaration.slice(0, start));
    assert.match(compile(mutated), /false.*true/, `${before} → ${after}`);
  }
  assert.match(compile(declaration.replace('props: StateDiffProps', 'props: any')), /false.*true/);
  assert.match(compile(declaration.replace(/export type DebugValue =[^;]+;/, 'export type DebugValue = any;')), /false.*true/);
  assert.match(compile(declaration.replace(/export type DebugValue =[^;]+;/, 'export type DebugValue = unknown;')), /false.*true/);
  assert.match(compile(declaration.replaceAll('StateDiffProps', 'MissingStateDiffProps')), /StateDiffProps/);
});

test('plain declaration proof checks navigation, sidebar and thread-list type-only contracts', t => {
  const consumer = mkdtempSync(join(tmpdir(), 'threadplane-sidenav-types-'));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  const directory = join(consumer, 'node_modules/@threadplane/react');
  mkdirSync(directory, { recursive: true });
  const react = join(consumer, 'node_modules/react');
  mkdirSync(react, { recursive: true });
  writeFileSync(join(react, 'package.json'), JSON.stringify({ name: 'react', type: 'module', exports: { '.': { types: './index.d.ts' } } }));
  writeFileSync(join(react, 'index.d.ts'), 'export interface MouseEvent<T> { readonly currentTarget: T; readonly clientX: number; } export interface KeyboardEvent<T> { readonly currentTarget: T; readonly key: string; } export type ReactNode = string | number | boolean | null | undefined | readonly ReactNode[];');
  const core = join(consumer, 'node_modules/@threadplane/core');
  mkdirSync(core, { recursive: true });
  writeFileSync(join(core, 'package.json'), JSON.stringify({ name: '@threadplane/core', type: 'module', exports: { '.': { types: './index.d.ts' } } }));
  writeFileSync(join(core, 'index.d.ts'), 'export interface Citation { readonly id: string; readonly index: number; readonly title?: string; readonly url?: string; readonly snippet?: string; readonly sourceType?: string; readonly publishedAt?: string; readonly iconUrl?: string; } export interface AgentError { readonly kind: "connection" | "auth" | "server" | "interrupted" | "aborted"; readonly message: string; readonly status?: number; readonly retryable: boolean; readonly recovery?: "retry" | "check" | "none"; readonly detail?: string; }');
  const content = join(consumer, 'node_modules/@threadplane/content');
  mkdirSync(content, { recursive: true });
  writeFileSync(join(content, 'package.json'), JSON.stringify({ name: '@threadplane/content', type: 'module', exports: { './markdown': { types: './markdown.d.ts' }, './messages': { types: './messages.d.ts' } } }));
  writeFileSync(join(content, 'messages.d.ts'), 'export interface MessageRow { readonly id: string; }');
  writeFileSync(join(content, 'markdown.d.ts'), 'export interface MarkdownSnapshot { readonly root: null | { readonly citations: ReadonlyMap<string, unknown> }; }');
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@threadplane/react', type: 'module', exports: { './chat': { types: './chat.d.ts' } } }));
  writeFileSync(join(consumer, 'package.json'), '{"type":"module"}');
  const declaration = `export interface ThreadRenameFormProps { readonly value: string; readonly onValueChange: (value: string) => void; readonly onSubmit: () => void; readonly onCancel: () => void; readonly pending?: boolean; readonly error?: string; readonly label?: string; readonly className?: string; }
export interface HistorySearchResult { readonly id: string; readonly title: string; readonly subtitle?: string; readonly dateLabel?: string; readonly archived?: boolean; }
export interface HistorySearchPaletteProps { readonly open: boolean; readonly query: string; readonly results: readonly HistorySearchResult[]; readonly onQueryChange: (query: string) => void; readonly onSelect: (id: string) => void; readonly onClose: () => void; readonly loading?: boolean; readonly label?: string; readonly description?: string; readonly placeholder?: string; readonly closeLabel?: string; readonly className?: string; readonly returnFocusTo?: HTMLElement | null; }
export interface TimelineItem { readonly id: string; readonly label: string; readonly description?: string; readonly disabled?: boolean; }
export interface TimelineProps { readonly items: readonly TimelineItem[]; readonly heading?: string; readonly onSelect: (id: string) => void; readonly selectedId?: string | null; readonly label?: string; readonly className?: string; readonly onReplay?: (id: string) => void; readonly onFork?: (id: string) => void; readonly renderItem?: (item: TimelineItem, isSelected: boolean, index: number) => import('react').ReactNode; }
export interface OverflowMenuItem { readonly id: string; readonly label: string; readonly disabled?: boolean; readonly tone?: 'normal' | 'destructive'; }
export interface OverflowMenuProps { readonly items: readonly OverflowMenuItem[]; readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly onSelect: (itemId: string, event: import('react').MouseEvent<HTMLButtonElement>) => void; readonly label: string; readonly className?: string; readonly disabled?: boolean; readonly anchorPoint?: { readonly x: number; readonly y: number } | null; readonly returnFocusTo?: HTMLElement | null; }
export interface SelectOption { readonly value: string; readonly label: string; readonly description?: string; readonly disabled?: boolean; }
export interface SelectProps { readonly options: readonly SelectOption[]; readonly value: string; readonly onValueChange: (value: string, event: import('react').MouseEvent<HTMLButtonElement>) => void; readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly label: string; readonly placeholder?: string; readonly disabled?: boolean; readonly className?: string; readonly menuClassName?: string; }
export type MessageRatingValue = 'up' | 'down';
export interface MessageRatingProps { readonly messageId: string; readonly value: MessageRatingValue | null; readonly onValueChange: (value: MessageRatingValue | null, messageId: string) => void; readonly disabled?: boolean; readonly label?: string; readonly upLabel?: string; readonly downLabel?: string; readonly className?: string; }
export type ChatSidenavMode = 'expanded' | 'collapsed' | 'drawer';
export interface ChatSidenavProps { readonly onSearch?: () => void; readonly searchLabel?: string; readonly searchShortcut?: boolean; readonly toggleShortcut?: boolean; readonly collapsedContent?: import('react').ReactNode; readonly mode: ChatSidenavMode; readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly onModeChange: (mode: Exclude<ChatSidenavMode, 'drawer'>) => void; }
export interface ChatSidenavScrimProps { readonly open: boolean; readonly onDismiss: () => void; readonly label?: string; readonly className?: string; }
export interface ChatSidebarProps { readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly title: string; readonly pageContent?: import('react').ReactNode; readonly pushContent?: boolean; }
export interface ProjectListItem { readonly id: string; readonly name: string; }
export interface ProjectActionAdapter { readonly create?: (name: string) => Promise<unknown> | void; readonly rename?: (projectId: string, name: string) => Promise<unknown> | void; readonly delete?: (projectId: string) => Promise<unknown> | void; }
export interface ThreadActionAdapter { readonly delete?: (threadId: string) => Promise<unknown> | void; readonly rename?: (threadId: string, title: string) => Promise<unknown> | void; readonly archive?: (threadId: string) => Promise<unknown> | void; readonly unarchive?: (threadId: string) => Promise<unknown> | void; readonly pin?: (threadId: string) => Promise<unknown> | void; readonly unpin?: (threadId: string) => Promise<unknown> | void; readonly moveToProject?: (threadId: string, projectId: string | null) => Promise<unknown> | void; readonly reorderPinned?: (threadId: string, beforeId: string | null) => Promise<unknown> | void; }
export interface ProjectListProps { readonly projects: readonly ProjectListItem[]; readonly onSelect: (projectId: string) => void; readonly activeProjectId?: string | null; readonly label?: string; readonly className?: string; readonly onNewProject?: () => void; readonly newProjectDisabled?: boolean; readonly newProjectLabel?: string; readonly renderActions?: (project: ProjectListItem) => import('react').ReactNode; readonly actions?: ProjectActionAdapter | null; }
export interface ThreadListItem { readonly id: string; readonly title?: string; readonly updatedAt?: number; readonly pinned?: boolean; }
export interface ThreadListProps { readonly threads: readonly ThreadListItem[]; readonly onSelect: (threadId: string) => void; readonly activeThreadId?: string | null; readonly label?: string; readonly className?: string; readonly onNewThread?: () => void; readonly newThreadDisabled?: boolean; readonly newThreadLabel?: string; readonly now?: number; readonly renderItem?: (thread: ThreadListItem, isActive: boolean) => import('react').ReactNode; readonly renderTitle?: (thread: ThreadListItem) => import('react').ReactNode; readonly renderActions?: (thread: ThreadListItem) => import('react').ReactNode; readonly onContextMenu?: (threadId: string, event: import('react').MouseEvent<HTMLButtonElement> | import('react').KeyboardEvent<HTMLButtonElement>) => void; readonly actions?: ThreadActionAdapter | null; readonly mode?: 'active' | 'archived'; readonly projects?: readonly { readonly id: string; readonly name: string }[] | null; }
export interface ProjectNameFormProps { readonly value: string; readonly onValueChange: (value: string) => void; readonly onSubmit: () => void; readonly onCancel: () => void; readonly pending?: boolean; readonly error?: string; readonly label?: string; readonly className?: string; readonly submitLabel?: string; readonly submitDisabled?: boolean; }
export interface ConfirmDialogProps { readonly open: boolean; readonly title: string; readonly onConfirm: () => void; readonly onCancel: () => void; readonly body?: string; readonly confirmLabel?: string; readonly cancelLabel?: string; readonly tone?: 'normal' | 'destructive'; readonly pending?: boolean; readonly className?: string; readonly returnFocusTo?: HTMLElement | null; }
export interface WelcomeProps { readonly title?: import('react').ReactNode; readonly children?: import('react').ReactNode; readonly suggestions?: import('react').ReactNode; readonly className?: string; }
export interface WelcomeSuggestionProps { readonly label: string; readonly value: string; readonly onSelect: (value: string) => void; readonly description?: string; readonly icon?: import('react').ReactNode; readonly disabled?: boolean; readonly className?: string; }
export declare function Welcome(props: WelcomeProps): unknown;
export declare function WelcomeSuggestion(props: WelcomeSuggestionProps): unknown;
export interface SuggestionItem { readonly id: string; readonly label: string; readonly value: string; readonly disabled?: boolean; }
export interface SuggestionsProps { readonly suggestions: readonly SuggestionItem[]; readonly onSelect: (value: string) => void; readonly disabled?: boolean; readonly label?: string; readonly className?: string; }
export declare function Suggestions(props: SuggestionsProps): unknown;
export interface CitationCardProps { readonly citation: import('@threadplane/core').Citation; readonly className?: string; }
export declare function CitationCard(props: CitationCardProps): unknown;
export interface CitationPreviewProps { readonly citation: import('@threadplane/core').Citation; readonly presentation?: 'inline' | 'dialog'; readonly className?: string; }
export declare function CitationPreview(props: CitationPreviewProps): unknown;
export interface CitationsProps { readonly citations: readonly import('@threadplane/core').Citation[]; readonly snapshot?: import('@threadplane/content/markdown').MarkdownSnapshot; readonly label?: string; readonly className?: string; readonly preview?: boolean; readonly collapsible?: boolean; readonly renderCard?: (citation: import('@threadplane/core').Citation) => import('react').ReactNode; }
export declare function Citations(props: CitationsProps): unknown;
export interface ChatErrorProps { readonly error: import('@threadplane/core').AgentError | null | undefined; readonly onRetry?: () => void; readonly onCheckStatus?: () => void; readonly disabled?: boolean; readonly className?: string; }
export declare function ChatError(props: ChatErrorProps): unknown;
export interface LauncherButtonProps { readonly onClick: () => void; readonly label?: string; readonly expanded?: boolean; readonly controls?: string; readonly className?: string; }
export declare function LauncherButton(props: LauncherButtonProps): unknown;
export interface ChatWindowProps { readonly header?: import('react').ReactNode; readonly footer?: import('react').ReactNode; readonly className?: string; readonly children?: import('react').ReactNode; }
export declare function ChatWindow(props: ChatWindowProps): unknown;
export type TraceState = 'pending' | 'running' | 'done' | 'error';
export interface TraceProps { readonly label: import('react').ReactNode; readonly state?: TraceState; readonly icon?: import('react').ReactNode; readonly meta?: import('react').ReactNode; readonly defaultExpanded?: boolean; readonly className?: string; readonly children?: import('react').ReactNode; }
export declare function Trace(props: TraceProps): unknown;
export interface TypingIndicatorProps { readonly active: boolean; readonly label?: string; readonly announce?: boolean; readonly className?: string; }
export declare function TypingIndicator(props: TypingIndicatorProps): unknown;
export interface GenerativeUiSkeletonProps { readonly label?: string; readonly announce?: boolean; readonly className?: string; }
export declare function GenerativeUiSkeleton(props: GenerativeUiSkeletonProps): unknown;
export type ScrollBubbleMode = 'streaming' | 'idle';
export interface ScrollBubbleProps { readonly mode: ScrollBubbleMode; readonly onClick: () => void; readonly disabled?: boolean; readonly label?: string; readonly className?: string; }
export declare function ScrollBubble(props: ScrollBubbleProps): unknown;
export type ChatMessageRole = import('@threadplane/core').Role;
export interface ChatMessageProps { readonly role: ChatMessageRole; readonly prevRole?: ChatMessageRole; readonly current?: boolean; readonly streaming?: boolean; readonly speaker?: string; readonly label?: string; readonly children?: import('react').ReactNode; readonly beforeContent?: import('react').ReactNode; readonly afterContent?: import('react').ReactNode; readonly controls?: import('react').ReactNode; readonly className?: string; }
export declare function ChatMessage(props: ChatMessageProps): unknown;
export interface MessageListScrollControls { readonly pinned: boolean; readonly scrollToLatest: () => void; readonly focus: () => void; }
export interface MessageListRowContext { readonly current: boolean; readonly prevRole?: ChatMessageRole; }
export interface MessageListProps { readonly renderMessage?: (row: import('@threadplane/content/messages').MessageRow, context: MessageListRowContext) => import('react').ReactNode; readonly renderScrollControl?: (controls: MessageListScrollControls) => import('react').ReactNode; }
export declare function isTyping(snapshot: Pick<import('@threadplane/core').AgentSnapshot, 'status' | 'messages'>): boolean;
export interface ChatInputProps { readonly onSubmit: (text: string) => boolean | void; readonly banner?: import('react').ReactNode; readonly attachments?: import('react').ReactNode; readonly leading?: import('react').ReactNode; readonly trailing?: import('react').ReactNode; readonly footer?: import('react').ReactNode; }
export interface ChatProps { readonly onRetry?: () => void; readonly renderMessage?: MessageListProps['renderMessage']; readonly inputBanner?: ChatInputProps['banner']; readonly inputAttachments?: ChatInputProps['attachments']; readonly inputLeading?: ChatInputProps['leading']; readonly inputTrailing?: ChatInputProps['trailing']; readonly inputFooter?: ChatInputProps['footer']; }`;
  writeFileSync(join(core, 'index.d.ts'), readFileSync(join(core, 'index.d.ts'), 'utf8') + ' export type Role = "assistant" | "user" | "system" | "tool"; export interface AgentSnapshot { readonly status: "idle" | "running" | "error"; readonly messages: readonly { readonly role: "assistant" | "user" | "system" | "tool"; readonly content: string }[]; readonly toolCalls: readonly unknown[]; }');
  const source = join(consumer, 'index.ts');
  writeFileSync(source, packageVerifier.plainExportTypes(['@threadplane/react/chat']));
  const compile = text => {
    writeFileSync(join(directory, 'chat.d.ts'), text);
    return plainDeclarationDiagnostics(source);
  };
  assert.equal(compile(declaration), '');
  for (const [before, after] of [
    ['readonly role: ChatMessageRole;', 'role: ChatMessageRole;'],
    ['readonly role: ChatMessageRole;', 'readonly role?: ChatMessageRole;'],
    ['readonly role: ChatMessageRole;', 'readonly role: any;'],
    ...['current', 'streaming'].flatMap((flag) => [
      [`readonly ${flag}?: boolean;`, `${flag}?: boolean;`],
      [`readonly ${flag}?: boolean;`, `readonly ${flag}: boolean;`],
      [`readonly ${flag}?: boolean;`, `readonly ${flag}?: string;`],
      [`readonly ${flag}?: boolean;`, `readonly ${flag}?: any;`],
      [`readonly ${flag}?: boolean;`, ''],
    ]),
    ['readonly speaker?: string;', 'speaker?: string;'],
    ['readonly label?: string;', 'label?: string;'],
    ["readonly children?: import('react').ReactNode;", 'readonly children?: () => string;'],
    ["readonly controls?: import('react').ReactNode;", 'readonly controls?: () => string;'],
    ["readonly children?: import('react').ReactNode;", "children?: import('react').ReactNode;"],
    ["readonly controls?: import('react').ReactNode;", "controls?: import('react').ReactNode;"],
    ...['beforeContent', 'afterContent'].flatMap((slot) => [
      [`readonly ${slot}?: import('react').ReactNode;`, `${slot}?: import('react').ReactNode;`],
      [`readonly ${slot}?: import('react').ReactNode;`, `readonly ${slot}?: any;`],
      [`readonly ${slot}?: import('react').ReactNode;`, `readonly ${slot}?: string;`],
      [`readonly ${slot}?: import('react').ReactNode;`, `readonly ${slot}?: (value: string) => import('react').ReactNode;`],
      [`readonly ${slot}?: import('react').ReactNode;`, `readonly ${slot}: import('react').ReactNode;`],
    ]),
    ['readonly className?: string;', 'className?: string;'],
    ['readonly className?: string;', 'readonly owner?: object; readonly className?: string;'],
  ]) {
    const start = declaration.indexOf('export interface ChatMessageProps');
    const end = declaration.indexOf('\nexport ', start);
    const part = declaration.slice(start, end);
    assert.ok(part.includes(before));
    assert.match(compile(declaration.slice(0, start) + part.replace(before, after) + declaration.slice(end)), /false.*true/, before);
  }
  for (const parameter of ['any', 'unknown', 'ChatMessageProps, extra: string'])
    assert.match(compile(declaration.replace('props: ChatMessageProps', `props: ${parameter}`)), /false.*true/);
  for (const contract of ['ChatMessageProps', 'MessageListRowContext']) {
    const start = declaration.indexOf(`export interface ${contract} {`);
    const end = declaration.indexOf('\nexport ', start);
    const part = declaration.slice(start, end);
    const before = 'readonly prevRole?: ChatMessageRole;';
    assert.ok(part.includes(before));
    for (const after of [
      '',
      "readonly prevRole?: 'assistant';",
      'readonly prevRole?: string;',
      'readonly prevRole?: any;',
      'readonly prevRole?: unknown;',
      'readonly prevRole: ChatMessageRole;',
      'prevRole?: ChatMessageRole;',
      "readonly prevRole?: ChatMessageRole | 'developer';",
      'readonly prevRole?: ChatMessageRole; readonly nextRole?: ChatMessageRole;',
    ]) {
      assert.match(compile(declaration.slice(0, start) + part.replace(before, after) + declaration.slice(end)), /false.*true/, `${contract}: ${after || 'omitted prevRole'}`);
    }
  }
  for (const after of ['current: boolean;', 'readonly current?: boolean;', 'readonly current: string;', 'readonly current: any;', 'readonly current: boolean; readonly owner: object;']) {
    assert.match(compile(declaration.replace('MessageListRowContext { readonly current: boolean;', `MessageListRowContext { ${after}`)), /false.*true/, after);
  }
  assert.match(compile(declaration.replace('export interface MessageListRowContext { readonly current: boolean; readonly prevRole?: ChatMessageRole; }', '')), /MessageListRowContext/);
  assert.match(compile(declaration.replace(', context: MessageListRowContext', '')), /false.*true/);
  assert.match(compile(declaration.replace("readonly renderMessage?: MessageListProps['renderMessage'];", "readonly renderMessage?: (row: import('@threadplane/content/messages').MessageRow) => import('react').ReactNode;")), /false.*true/);
  assert.match(compile(declaration.replaceAll('ChatMessageProps', 'MissingChatMessageProps')), /ChatMessageProps/);
  assert.match(compile(declaration.replace('export declare function ChatMessage(props: ChatMessageProps): unknown;', '')), /ChatMessage/);
  for (const role of ["'assistant'", 'any', 'string', 'unknown', "import('@threadplane/core').Role | 'developer'"])
    assert.match(compile(declaration.replace("export type ChatMessageRole = import('@threadplane/core').Role;", `export type ChatMessageRole = ${role};`)), /false.*true/);
  assert.match(compile(declaration.replaceAll('SuggestionsProps', 'MissingSuggestionsProps')), /SuggestionsProps/);
  assert.match(compile(declaration.replaceAll('SuggestionItem', 'MissingSuggestionItem')), /SuggestionItem/);
  assert.match(compile(declaration.replace('readonly suggestions: readonly SuggestionItem[]', 'suggestions: SuggestionItem[]')), /false|true/);
  assert.match(compile(declaration.replaceAll('ConfirmDialogProps', 'MissingConfirmDialogProps')), /ConfirmDialogProps/);
  assert.match(compile(declaration.replaceAll('ThreadRenameFormProps', 'MissingRenameFormProps')), /ThreadRenameFormProps/);
  const renameEnd = declaration.indexOf('export interface HistorySearchResult');
  for (const [before, after] of [
    ['readonly value: string;', 'readonly value?: string;'],
    ['readonly value: string;', 'value: string;'],
    ['readonly onValueChange: (value: string) => void;', 'readonly onValueChange: (value: number) => void;'],
    ['readonly onSubmit: () => void;', 'readonly onSubmit?: () => void;'],
    ['readonly onCancel: () => void;', 'readonly onCancel: (reason: string) => void;'],
    ['readonly pending?: boolean;', 'readonly pending: boolean;'],
    ['readonly error?: string;', 'readonly error?: Error;'],
    ['readonly label?: string;', 'label?: string;'],
    ['readonly className?: string;', ''],
  ]) {
    const mutated = declaration.slice(0, renameEnd).replace(before, after) + declaration.slice(renameEnd);
    assert.match(compile(mutated), /ThreadRenameForm|false.*true/, `${before} → ${after}`);
  }
  const mutateInterface = (name, before, after) => {
    const start = declaration.indexOf(`export interface ${name} {`);
    const next = declaration.indexOf('\nexport ', start);
    const end = next < 0 ? declaration.length : next;
    assert.ok(declaration.slice(start, end).includes(before), `mutation target ${name}: ${before}`);
    return declaration.slice(0, start) + declaration.slice(start, end).replace(before, after) + declaration.slice(end);
  };
  for (const name of ['WelcomeProps', 'WelcomeSuggestionProps', 'SuggestionsProps', 'CitationCardProps', 'CitationPreviewProps', 'CitationsProps', 'ChatErrorProps', 'TypingIndicatorProps', 'ScrollBubbleProps']) {
    assert.match(compile(declaration.replaceAll(name, `Missing${name}`)), new RegExp(name));
    assert.match(compile(declaration.replace(`props: ${name}`, 'props: any')), /false.*true/, `${name} parameter must not be any`);
    assert.match(compile(declaration.replace(`props: ${name}`, 'props: unknown')), /false.*true/, `${name} parameter must be exact`);
  }
  for (const [name, property, type, optional] of [
    ...['title', 'children', 'suggestions'].map(property => ['WelcomeProps', property, "import('react').ReactNode", true]),
    ['WelcomeProps', 'className', 'string', true],
    ...['label', 'value'].map(property => ['WelcomeSuggestionProps', property, 'string', false]),
    ['WelcomeSuggestionProps', 'onSelect', '(value: string) => void', false],
    ['WelcomeSuggestionProps', 'description', 'string', true],
    ['WelcomeSuggestionProps', 'icon', "import('react').ReactNode", true],
    ['WelcomeSuggestionProps', 'disabled', 'boolean', true],
    ['WelcomeSuggestionProps', 'className', 'string', true],
    ...['id', 'label', 'value'].map(property => ['SuggestionItem', property, 'string', false]),
    ['SuggestionItem', 'disabled', 'boolean', true],
    ['SuggestionsProps', 'suggestions', 'readonly SuggestionItem[]', false],
    ['SuggestionsProps', 'onSelect', '(value: string) => void', false],
    ['SuggestionsProps', 'disabled', 'boolean', true],
    ['SuggestionsProps', 'label', 'string', true],
    ['SuggestionsProps', 'className', 'string', true],
    ['CitationCardProps', 'citation', "import('@threadplane/core').Citation", false],
    ['CitationCardProps', 'className', 'string', true],
    ['CitationPreviewProps', 'citation', "import('@threadplane/core').Citation", false],
    ['CitationPreviewProps', 'presentation', "'inline' | 'dialog'", true],
    ['CitationPreviewProps', 'className', 'string', true],
    ['CitationsProps', 'citations', "readonly import('@threadplane/core').Citation[]", false],
    ['CitationsProps', 'snapshot', "import('@threadplane/content/markdown').MarkdownSnapshot", true],
    ['CitationsProps', 'preview', 'boolean', true],
    ['CitationsProps', 'collapsible', 'boolean', true],
    ['CitationsProps', 'renderCard', "(citation: import('@threadplane/core').Citation) => import('react').ReactNode", true],
    ['CitationsProps', 'label', 'string', true],
    ['CitationsProps', 'className', 'string', true],
    ['ChatErrorProps', 'error', "import('@threadplane/core').AgentError | null | undefined", false],
    ['ChatErrorProps', 'onRetry', '() => void', true],
    ['ChatErrorProps', 'onCheckStatus', '() => void', true],
    ['ChatErrorProps', 'disabled', 'boolean', true],
    ['ChatErrorProps', 'className', 'string', true],
    ['TypingIndicatorProps', 'active', 'boolean', false],
    ['TypingIndicatorProps', 'label', 'string', true],
    ['TypingIndicatorProps', 'announce', 'boolean', true],
    ['TypingIndicatorProps', 'className', 'string', true],
    ['ScrollBubbleProps', 'mode', 'ScrollBubbleMode', false],
    ['ScrollBubbleProps', 'onClick', '() => void', false],
    ['ScrollBubbleProps', 'disabled', 'boolean', true],
    ['ScrollBubbleProps', 'label', 'string', true],
    ['ScrollBubbleProps', 'className', 'string', true],
    ['MessageListScrollControls', 'pinned', 'boolean', false],
    ['MessageListScrollControls', 'scrollToLatest', '() => void', false],
    ['MessageListScrollControls', 'focus', '() => void', false],
    [
      'MessageListProps',
      'renderScrollControl',
      "(controls: MessageListScrollControls) => import('react').ReactNode",
      true,
    ],
  ]) {
    const field = `readonly ${property}${optional ? '?' : ''}: ${type};`;
    for (const after of ['', field.replace('readonly ', ''), field.replace(`${property}${optional ? '?' : ''}:`, `${property}${optional ? '' : '?'}:`), field.replace(type, type.startsWith('(') ? '(value: number) => void' : 'any')]) {
      assert.match(compile(mutateInterface(name, field, after)), /false.*true/, `${name}: ${field} → ${after}`);
    }
  }
  for (const name of ['WelcomeProps', 'WelcomeSuggestionProps', 'SuggestionsProps', 'SuggestionItem', 'CitationCardProps', 'CitationPreviewProps', 'CitationsProps', 'ChatErrorProps', 'TypingIndicatorProps', 'ScrollBubbleProps', 'MessageListScrollControls'])
    assert.match(compile(mutateInterface(name, ' }', ' readonly unexpected?: string; }')), /false.*true/, `${name} rejects extra props`);
  assert.match(compile(declaration.replaceAll('ChatProps', 'MissingChatProps')), /ChatProps/);
  assert.match(compile(declaration.replace('export declare function ChatError(props: ChatErrorProps): unknown;', '')), /ChatError/);
  assert.match(compile(declaration.replace('export declare function TypingIndicator(props: TypingIndicatorProps): unknown;', '')), /TypingIndicator/);
  assert.match(
    compile(
      declaration.replace(
        'export declare function ScrollBubble(props: ScrollBubbleProps): unknown;',
        ''
      )
    ),
    /ScrollBubble/
  );
  for (const mode of [
    'string',
    'any',
    "'idle'",
    "'idle' | 'streaming' | 'running'",
  ])
    assert.match(
      compile(declaration.replace("'streaming' | 'idle'", mode)),
      /false.*true/,
      `closed mode ${mode}`
    );
  for (const [name, field] of [
    ['ScrollBubbleProps', 'onClick'],
    ['MessageListScrollControls', 'scrollToLatest'],
    ['MessageListScrollControls', 'focus'],
  ])
    for (const signature of [
      '(...args: any[]) => void',
      '(event?: Event) => void',
      '() => any',
      '() => boolean',
      '() => void | Promise<void>',
    ])
      assert.match(
        compile(
          mutateInterface(
            name,
            `readonly ${field}: () => void;`,
            `readonly ${field}: ${signature};`
          )
        ),
        /false.*true/,
        `${name}.${field} ${signature}`
      );
  for (const name of ['MessageListScrollControls', 'MessageListProps'])
    assert.match(
      compile(declaration.replaceAll(name, `Missing${name}`)),
      new RegExp(name)
    );
  const selector = "export declare function isTyping(snapshot: Pick<import('@threadplane/core').AgentSnapshot, 'status' | 'messages'>): boolean;";
  assert.match(compile(declaration.replace(selector, '')), /isTyping/);
  for (const mutation of [
    selector.replace("Pick<import('@threadplane/core').AgentSnapshot, 'status' | 'messages'>", 'any'),
    selector.replace("Pick<import('@threadplane/core').AgentSnapshot, 'status' | 'messages'>", 'unknown'),
    selector.replace("Pick<import('@threadplane/core').AgentSnapshot, 'status' | 'messages'>", "import('@threadplane/core').AgentSnapshot"),
    selector.replace("'status' | 'messages'", "'messages'"),
    selector.replace('snapshot:', 'snapshot?:'),
    selector.replace('): boolean', ', owner: object): boolean'),
    selector.replace('): boolean', '): any'),
    selector.replace('): boolean', '): true'),
    selector.replace('): boolean', '): boolean | undefined'),
  ]) assert.match(compile(declaration.replace(selector, mutation)), /false.*true/, `exact selector: ${mutation}`);
  for (const [name, before, after] of [
    ['ChatErrorProps', "import('@threadplane/core').AgentError | null | undefined", "import('@threadplane/core').AgentError | undefined"],
    ['ChatErrorProps', "import('@threadplane/core').AgentError | null | undefined", "import('@threadplane/core').AgentError | null"],
    ['ChatErrorProps', "import('@threadplane/core').AgentError | null | undefined", 'unknown'],
    ...['onRetry', 'onCheckStatus'].flatMap(property => [
      ['ChatErrorProps', `readonly ${property}?: () => void;`, `readonly ${property}?: (owner: object) => void;`],
      ['ChatErrorProps', `readonly ${property}?: () => void;`, `readonly ${property}?: () => Promise<void>;`],
    ]),
    ['ChatProps', 'readonly onRetry?: () => void;', ''],
    ['ChatProps', 'readonly onRetry?: () => void;', 'onRetry?: () => void;'],
    ['ChatProps', 'readonly onRetry?: () => void;', 'readonly onRetry: () => void;'],
    ['ChatProps', 'readonly onRetry?: () => void;', 'readonly onRetry?: (owner: object) => void;'],
    ['ChatProps', 'readonly onRetry?: () => void;', 'readonly onRetry?: () => Promise<void>;'],
  ]) assert.match(compile(mutateInterface(name, before, after)), /onRetry|false.*true/, `${name}: ${before} → ${after}`);
  const renderCard = "readonly renderCard?: (citation: import('@threadplane/core').Citation) => import('react').ReactNode;";
  for (const after of [
    renderCard.replace("import('react').ReactNode", 'any'),
    renderCard.replace("import('react').ReactNode", 'string'),
    renderCard.replace('Citation)', 'Citation, owner: object)'),
    renderCard.replace("import('@threadplane/core').Citation", 'unknown'),
  ]) assert.match(compile(mutateInterface('CitationsProps', renderCard, after)), /false.*true/, `exact custom renderer: ${after}`);
  for (const [name, missing] of [['OverflowMenuItem', 'MissingMenuItem'], ['OverflowMenuProps', 'MissingMenuProps']])
    assert.match(compile(declaration.replaceAll(name, missing)), new RegExp(name));
  for (const [name, before, after] of [
    ['OverflowMenuProps', 'readonly items: readonly OverflowMenuItem[]', 'readonly items?: readonly OverflowMenuItem[]'],
    ['OverflowMenuProps', 'readonly items: readonly OverflowMenuItem[]', 'items: readonly OverflowMenuItem[]'],
    ['OverflowMenuProps', 'readonly items: readonly OverflowMenuItem[]', 'readonly items: OverflowMenuItem[]'],
    ['OverflowMenuProps', 'readonly open: boolean', 'readonly open?: boolean'],
    ['OverflowMenuProps', 'readonly onOpenChange: (open: boolean) => void', 'readonly onOpenChange: (open: string) => void'],
    ['OverflowMenuProps', "readonly onSelect: (itemId: string, event: import('react').MouseEvent<HTMLButtonElement>) => void", 'readonly onSelect: (itemId: string) => void'],
    ['OverflowMenuProps', 'MouseEvent<HTMLButtonElement>', 'MouseEvent<HTMLDivElement>'],
    ['OverflowMenuItem', "readonly tone?: 'normal' | 'destructive'", "readonly tone?: 'normal' | 'danger'"],
    ['OverflowMenuItem', 'readonly label: string', 'label: string'],
    ['OverflowMenuItem', 'readonly label: string', 'readonly label?: string'],
    ['OverflowMenuItem', 'readonly disabled?: boolean', 'readonly disabled: boolean'],
    ['OverflowMenuProps', 'readonly label: string', 'label: string'],
    ['OverflowMenuProps', 'readonly label: string', 'readonly label?: string'],
  ]) {
    const mutated = mutateInterface(name, before, after);
    const unrelatedPrefix = declaration.slice(0, declaration.indexOf('export interface OverflowMenuItem'));
    assert.ok(mutated.startsWith(unrelatedPrefix), `Menu mutation must not alter preceding contracts: ${before}`);
    assert.match(compile(mutated), /OverflowMenu|false.*true/, `${name}: ${before} → ${after}`);
  }
  for (const [name, missing] of [['SelectOption', 'MissingSelectOption'], ['SelectProps', 'MissingSelectProps']])
    assert.match(compile(declaration.replaceAll(name, missing)), new RegExp(name));
  for (const [name, before, after] of [
    ['SelectProps', 'readonly options: readonly SelectOption[]', 'readonly options: SelectOption[]'],
    ['SelectProps', 'readonly value: string;', 'readonly value?: string;'],
    ['SelectProps', 'readonly value: string;', 'value: string;'],
    ['SelectProps', "readonly onValueChange: (value: string, event: import('react').MouseEvent<HTMLButtonElement>) => void", 'readonly onValueChange: (value: string) => void'],
    ['SelectProps', 'readonly open: boolean', 'readonly open?: boolean'],
    ['SelectProps', 'readonly label: string', 'readonly label?: string'],
    ['SelectProps', 'readonly menuClassName?: string', 'readonly menuClassName?: string | string[]'],
    ['SelectOption', 'readonly value: string', 'readonly value: string | number'],
    ['SelectOption', 'readonly description?: string', "readonly description?: import('react').ReactNode"],
    ['SelectOption', 'readonly disabled?: boolean', 'readonly disabled: boolean'],
  ]) assert.match(compile(mutateInterface(name, before, after)), /Select|false.*true/, `${name}: ${before} → ${after}`);
  assert.match(compile(declaration.replaceAll('ChatInputProps', 'MissingChatInputProps')), /ChatInputProps/);
  for (const [name, before, after] of [
    ['ChatInputProps', "readonly leading?: import('react').ReactNode;", ''],
    ['ChatInputProps', "readonly leading?: import('react').ReactNode;", "leading?: import('react').ReactNode;"],
    ['ChatInputProps', "readonly trailing?: import('react').ReactNode;", "readonly trailing: import('react').ReactNode;"],
    ['ChatInputProps', "readonly footer?: import('react').ReactNode;", 'readonly footer?: string;'],
    ['ChatInputProps', "readonly banner?: import('react').ReactNode;", ''],
    ['ChatInputProps', "readonly attachments?: import('react').ReactNode;", 'readonly attachments?: readonly File[];'],
    ['ChatProps', "readonly inputBanner?: ChatInputProps['banner'];", "inputBanner?: ChatInputProps['banner'];"],
    ['ChatProps', "readonly inputAttachments?: ChatInputProps['attachments'];", ''],
    ['ChatProps', "readonly inputLeading?: ChatInputProps['leading'];", ''],
    ['ChatProps', "readonly inputTrailing?: ChatInputProps['trailing'];", "inputTrailing?: ChatInputProps['trailing'];"],
    ['ChatProps', "readonly inputFooter?: ChatInputProps['footer'];", 'readonly inputFooter?: () => void;'],
  ]) assert.match(compile(mutateInterface(name, before, after)), /Chat|false.*true/, `${name}: ${before} → ${after}`);
  assert.match(compile(declaration.replaceAll('MessageRatingProps', 'MissingMessageRatingProps')), /MessageRatingProps/);
  assert.match(compile(declaration.replace("export type MessageRatingValue = 'up' | 'down';", "export type MessageRatingValue = 'up' | 'down' | 'neutral';")), /MessageRating|false.*true/);
  for (const [name, before, after] of [
    ['MessageRatingProps', 'readonly messageId: string;', 'readonly messageId?: string;'],
    ['MessageRatingProps', 'readonly messageId: string;', 'messageId: string;'],
    ['MessageRatingProps', 'readonly value: MessageRatingValue | null;', 'readonly value?: MessageRatingValue | null;'],
    ['MessageRatingProps', 'readonly value: MessageRatingValue | null;', 'readonly value: MessageRatingValue;'],
    ['MessageRatingProps', 'readonly onValueChange: (value: MessageRatingValue | null, messageId: string) => void', 'readonly onValueChange: (value: MessageRatingValue | null) => void'],
    ['MessageRatingProps', 'readonly onValueChange: (value: MessageRatingValue | null, messageId: string) => void', 'readonly onValueChange: (value: MessageRatingValue, messageId: string) => void'],
    ['MessageRatingProps', 'readonly disabled?: boolean', 'readonly disabled: boolean'],
    ['MessageRatingProps', 'readonly upLabel?: string', "readonly upLabel?: import('react').ReactNode"],
    ['MessageRatingProps', 'readonly className?: string', 'readonly className?: string | string[]'],
  ]) assert.match(compile(mutateInterface(name, before, after)), /MessageRating|false.*true/, `${name}: ${before} → ${after}`);
  for (const [name, before, after] of [
    ['TimelineItem', 'readonly id: string;', 'id: string;'],
    ['TimelineItem', 'readonly label: string;', 'readonly label?: string;'],
    ['TimelineItem', 'readonly description?: string;', 'readonly description?: number;'],
    ['TimelineItem', 'readonly disabled?: boolean;', 'readonly disabled: boolean;'],
    ['TimelineProps', 'readonly items: readonly TimelineItem[];', 'readonly items: TimelineItem[];'],
    ['TimelineProps', 'readonly heading?: string;', ''],
    ['TimelineProps', 'readonly onSelect: (id: string) => void;', 'readonly onSelect?: (id: string) => void;'],
    ['TimelineProps', 'readonly selectedId?: string | null;', 'readonly selectedId?: string;'],
    ['TimelineProps', "readonly renderItem?: (item: TimelineItem, isSelected: boolean, index: number) => import('react').ReactNode;", "readonly renderItem?: (item: TimelineItem, isSelected: boolean) => import('react').ReactNode;"],
    ['HistorySearchResult', 'readonly id: string;', 'id: string;'],
    ['HistorySearchResult', 'readonly title: string;', 'readonly title?: string;'],
    ['HistorySearchResult', 'readonly subtitle?: string;', 'readonly subtitle?: number;'],
    ['HistorySearchResult', 'readonly dateLabel?: string;', ''],
    ['HistorySearchResult', 'readonly dateLabel?: string;', 'readonly dateLabel?: number;'],
    ['HistorySearchResult', 'readonly dateLabel?: string;', 'readonly dateLabel: string;'],
    ['HistorySearchResult', 'readonly dateLabel?: string;', 'dateLabel?: string;'],
    ['HistorySearchResult', 'readonly archived?: boolean;', ''],
    ['HistorySearchResult', 'readonly archived?: boolean;', 'readonly archived?: string;'],
    ['HistorySearchResult', 'readonly archived?: boolean;', 'readonly archived: boolean;'],
    ['HistorySearchResult', 'readonly archived?: boolean;', 'archived?: boolean;'],
    ['HistorySearchPaletteProps', 'readonly open: boolean;', 'readonly open?: boolean;'],
    ['HistorySearchPaletteProps', 'readonly query: string;', 'query: string;'],
    ['HistorySearchPaletteProps', 'readonly results: readonly HistorySearchResult[];', 'readonly results: HistorySearchResult[];'],
    ['HistorySearchPaletteProps', 'readonly onSelect: (id: string) => void;', 'readonly onSelect: (id: number) => void;'],
    ['HistorySearchPaletteProps', 'readonly onClose: () => void;', 'readonly onClose?: () => void;'],
  ]) assert.match(compile(mutateInterface(name, before, after)), /Timeline|HistorySearch|false.*true/, `${name}: ${before} → ${after}`);
  assert.match(compile(declaration.replaceAll('ProjectNameFormProps', 'MissingProjectNameFormProps')), /ProjectNameFormProps/);
  for (const [name, before, alternatives] of [
    ...[
      ['readonly value: string;', ['', 'value: string;', 'readonly value?: string;', 'readonly value: number;']],
      ['readonly onValueChange: (value: string) => void;', ['', 'onValueChange: (value: string) => void;', 'readonly onValueChange?: (value: string) => void;', 'readonly onValueChange: (value: number) => void;']],
      ['readonly onSubmit: () => void;', ['', 'onSubmit: () => void;', 'readonly onSubmit?: () => void;', 'readonly onSubmit: (name: string) => void;']],
      ['readonly onCancel: () => void;', ['', 'onCancel: () => void;', 'readonly onCancel?: () => void;', 'readonly onCancel: (reason: string) => void;']],
      ...['pending', 'submitDisabled'].map(name => [`readonly ${name}?: boolean;`, ['', `${name}?: boolean;`, `readonly ${name}: boolean;`, `readonly ${name}?: string;`]]),
      ...['error', 'label', 'className', 'submitLabel'].map(name => [`readonly ${name}?: string;`, ['', `${name}?: string;`, `readonly ${name}: string;`, `readonly ${name}?: number;`]]),
    ].map(([before, alternatives]) => ['ProjectNameFormProps', before, alternatives]),
    ['ProjectListProps', "readonly renderActions?: (project: ProjectListItem) => import('react').ReactNode;", [
      '', "renderActions?: (project: ProjectListItem) => import('react').ReactNode;",
      "readonly renderActions: (project: ProjectListItem) => import('react').ReactNode;",
      "readonly renderActions?: (project: string) => import('react').ReactNode;",
      "readonly renderActions?: (project: ProjectListItem) => string;",
    ]],
  ]) {
    for (const after of alternatives) assert.match(compile(mutateInterface(name, before, after)), /ProjectNameForm|renderActions|false.*true/, `${name}: ${before} → ${after}`);
  }
  for (const [name, before, alternatives] of [
    ['ProjectListItem', 'readonly id: string;', ['', 'id: string;', 'readonly id: number;']],
    ['ProjectListItem', 'readonly name: string;', ['', 'name: string;', 'readonly name?: string;']],
    ['ProjectListProps', 'readonly projects: readonly ProjectListItem[];', ['', 'projects: readonly ProjectListItem[];', 'readonly projects: ProjectListItem[];', 'readonly projects?: readonly ProjectListItem[];']],
    ['ProjectListProps', 'readonly onSelect: (projectId: string) => void;', ['', 'readonly onSelect?: (projectId: string) => void;', 'readonly onSelect: (projectId: number) => void;']],
    ['ProjectListProps', 'readonly onNewProject?: () => void;', ['', 'onNewProject?: () => void;', 'readonly onNewProject: () => void;', 'readonly onNewProject?: (name: string) => void;']],
    ['OverflowMenuProps', 'readonly anchorPoint?: { readonly x: number; readonly y: number } | null;', [
      '', 'anchorPoint?: { readonly x: number; readonly y: number } | null;',
      'readonly anchorPoint: { readonly x: number; readonly y: number } | null;',
      'readonly anchorPoint?: { x: number; readonly y: number } | null;',
      'readonly anchorPoint?: { readonly x: number; y: number } | null;',
      'readonly anchorPoint?: { readonly x: string; readonly y: number } | null;',
      'readonly anchorPoint?: { readonly x: number; readonly y: string } | null;',
      'readonly anchorPoint?: { readonly x: number; readonly y: number };',
    ]],
    ['OverflowMenuProps', 'readonly returnFocusTo?: HTMLElement | null;', [
      '', 'returnFocusTo?: HTMLElement | null;', 'readonly returnFocusTo: HTMLElement | null;',
      'readonly returnFocusTo?: HTMLButtonElement | null;', 'readonly returnFocusTo?: Element | null;',
      'readonly returnFocusTo?: HTMLElement;',
    ]],
    ['ThreadListProps', "readonly renderItem?: (thread: ThreadListItem, isActive: boolean) => import('react').ReactNode;", [
      '', "renderItem?: (thread: ThreadListItem, isActive: boolean) => import('react').ReactNode;",
      "readonly renderItem: (thread: ThreadListItem, isActive: boolean) => import('react').ReactNode;",
      "readonly renderItem?: (thread: string, isActive: boolean) => import('react').ReactNode;",
      "readonly renderItem?: (thread: ThreadListItem, isActive: string) => import('react').ReactNode;",
      "readonly renderItem?: (thread: ThreadListItem) => import('react').ReactNode;",
      "readonly renderItem?: (thread: ThreadListItem, isActive: boolean) => string;",
    ]],
    ['ThreadListProps', "readonly onContextMenu?: (threadId: string, event: import('react').MouseEvent<HTMLButtonElement> | import('react').KeyboardEvent<HTMLButtonElement>) => void;", [
      '', "onContextMenu?: (threadId: string, event: import('react').MouseEvent<HTMLButtonElement> | import('react').KeyboardEvent<HTMLButtonElement>) => void;",
      "readonly onContextMenu: (threadId: string, event: import('react').MouseEvent<HTMLButtonElement> | import('react').KeyboardEvent<HTMLButtonElement>) => void;",
      "readonly onContextMenu?: (threadId: string, event: import('react').MouseEvent<HTMLButtonElement>) => void;",
      "readonly onContextMenu?: (threadId: string, event: import('react').KeyboardEvent<HTMLButtonElement>) => void;",
      "readonly onContextMenu?: (threadId: number, event: import('react').MouseEvent<HTMLButtonElement> | import('react').KeyboardEvent<HTMLButtonElement>) => void;",
      "readonly onContextMenu?: (threadId: string, event: import('react').MouseEvent<HTMLDivElement> | import('react').KeyboardEvent<HTMLDivElement>) => void;",
    ]],
  ]) {
    for (const after of alternatives) assert.match(compile(mutateInterface(name, before, after)), /false.*true|onContextMenu|renderItem/, `${name}: ${before} → ${after}`);
  }
  for (const [before, after] of [
    ['readonly open: boolean;', 'readonly open?: boolean;'],
    ['readonly title: string;', 'title: string;'],
    ['readonly onConfirm: () => void;', 'readonly onConfirm: (id: string) => void;'],
    ['readonly onCancel: () => void;', 'readonly onCancel?: () => void;'],
    ['readonly body?: string;', "readonly body?: import('react').ReactNode;"],
    ["readonly tone?: 'normal' | 'destructive';", "readonly tone?: 'normal' | 'danger';"],
    ['readonly pending?: boolean;', 'readonly pending: boolean;'],
    ['readonly returnFocusTo?: HTMLElement | null;', 'readonly returnFocusTo?: Element | null;'],
  ]) assert.match(compile(mutateInterface('ConfirmDialogProps', before, after)), /false.*true/, `${before} → ${after}`);
  assert.match(compile(declaration.replaceAll('ChatSidenavMode', 'HiddenMode')), /ChatSidenavMode/);
  assert.match(compile(declaration.replaceAll('ChatSidenavProps', 'HiddenProps')), /ChatSidenavProps/);
  const sidenav = declaration.indexOf('export interface ChatSidenavProps');
  const mutateSidenav = (before, after) => declaration.slice(0, sidenav) + declaration.slice(sidenav).replace(before, after);
  assert.match(compile(mutateSidenav('readonly open: boolean', 'readonly open?: boolean')), /false.*true/);
  assert.match(compile(declaration.replace("Exclude<ChatSidenavMode, 'drawer'>", 'ChatSidenavMode')), /false.*true/);
  assert.match(compile(declaration.replace('ChatSidenavScrimProps', 'HiddenScrimProps')), /ChatSidenavScrimProps/);
  for (const replacement of ['', "collapsedContent?: import('react').ReactNode;", "readonly collapsedContent: import('react').ReactNode;", 'readonly collapsedContent?: string;']) {
    assert.match(compile(declaration.replace("readonly collapsedContent?: import('react').ReactNode;", replacement)), /collapsedContent|false.*true/);
  }
  for (const replacement of ['', 'toggleShortcut?: boolean;', 'readonly toggleShortcut: boolean;', 'readonly toggleShortcut?: string;']) {
    assert.match(compile(declaration.replace('readonly toggleShortcut?: boolean;', replacement)), /toggleShortcut|false.*true/);
  }
  for (const [before, replacements] of [
    ['readonly onSearch?: () => void;', ['', 'onSearch?: () => void;', 'readonly onSearch: () => void;', 'readonly onSearch?: (query: string) => void;', 'readonly onSearch?: () => unknown;']],
    ['readonly searchLabel?: string;', ['', 'searchLabel?: string;', 'readonly searchLabel: string;', 'readonly searchLabel?: number;']],
    ['readonly searchShortcut?: boolean;', ['', 'searchShortcut?: boolean;', 'readonly searchShortcut: boolean;', 'readonly searchShortcut?: string;']],
  ]) {
    for (const replacement of replacements) {
      assert.match(compile(declaration.replace(before, replacement)), /onSearch|searchLabel|searchShortcut|false.*true/);
    }
  }
  const scrim = declaration.indexOf('export interface ChatSidenavScrimProps');
  const mutateScrim = (before, after) => declaration.slice(0, scrim) + declaration.slice(scrim).replace(before, after);
  for (const [before, after] of [
    ['readonly open: boolean', 'readonly open?: boolean'],
    ['readonly open: boolean', 'readonly open: boolean | null'],
    ['readonly onDismiss: () => void', 'readonly onDismiss?: () => void'],
    ['readonly onDismiss: () => void', 'readonly onDismiss: (open: boolean) => void'],
    ['readonly onDismiss: () => void', 'readonly onDismiss: () => unknown'],
    ['readonly label?: string', 'readonly label: string'],
    ['readonly className?: string', 'readonly className?: number'],
  ]) assert.match(compile(mutateScrim(before, after)), /false.*true/);
  assert.match(compile(declaration.replace('ChatSidebarProps', 'HiddenSidebarProps')), /ChatSidebarProps/);
  const sidebar = declaration.indexOf('export interface ChatSidebarProps');
  const mutateSidebar = (before, after) => declaration.slice(0, sidebar) + declaration.slice(sidebar).replace(before, after);
  for (const [before, after] of [
    ['readonly open: boolean', 'readonly open?: boolean'],
    ['readonly onOpenChange: (open: boolean) => void', 'readonly onOpenChange?: (open: boolean) => void'],
    ['readonly onOpenChange: (open: boolean) => void', 'readonly onOpenChange: (open: string) => void'],
    ['readonly title: string', 'readonly title?: string'],
    ['readonly pageContent?:', 'readonly pageContent:'],
    ["readonly pageContent?: import('react').ReactNode", 'readonly pageContent?: string'],
    ['readonly pushContent?: boolean', 'readonly pushContent: boolean'],
    ['readonly pushContent?: boolean', 'readonly pushContent?: boolean | string'],
    ['readonly pushContent?: boolean', 'pushContent?: boolean'],
  ]) assert.match(compile(mutateSidebar(before, after)), /false.*true/);
  assert.match(compile(declaration.replaceAll('ThreadListItem', 'HiddenThreadListItem')), /ThreadListItem/);
  assert.match(compile(declaration.replace('ThreadListProps', 'HiddenThreadListProps')), /ThreadListProps/);
  const threadList = declaration.indexOf('export interface ThreadListItem');
  const mutateThreadList = (before, after) => declaration.slice(0, threadList) + declaration.slice(threadList).replace(before, after);
  for (const replacement of ['', "renderActions?: (thread: ThreadListItem) => import('react').ReactNode;", "readonly renderActions: (thread: ThreadListItem) => import('react').ReactNode;", "readonly renderActions?: (thread: string) => import('react').ReactNode;", "readonly renderActions?: (thread: ThreadListItem) => string;"]) {
    assert.match(compile(mutateThreadList("readonly renderActions?: (thread: ThreadListItem) => import('react').ReactNode;", replacement)), /renderActions|false.*true/);
  }
  for (const [before, after] of [
    ['readonly pinned?: boolean;', ''],
    ['readonly pinned?: boolean', 'readonly pinned: boolean'],
    ['readonly pinned?: boolean', 'pinned?: boolean'],
    ['readonly pinned?: boolean', 'readonly pinned?: string'],
    ['readonly id: string', 'readonly id?: string'],
    ['readonly updatedAt?: number;', ''],
    ['readonly updatedAt?: number', 'readonly updatedAt: number'],
    ['readonly updatedAt?: number', 'readonly updatedAt?: string'],
    ['readonly updatedAt?: number', 'updatedAt?: number'],
    ["readonly renderTitle?: (thread: ThreadListItem) => import('react').ReactNode;", ''],
    ['readonly renderTitle?:', 'readonly renderTitle:'],
    ['readonly renderTitle?:', 'renderTitle?:'],
    ["readonly renderTitle?: (thread: ThreadListItem)", "readonly renderTitle?: (thread: string)"],
    ["readonly renderTitle?: (thread: ThreadListItem) => import('react').ReactNode", 'readonly renderTitle?: (thread: ThreadListItem) => string'],
    ['readonly now?: number;', ''],
    ['readonly now?: number', 'readonly now: number'],
    ['readonly now?: number', 'readonly now?: string'],
    ['readonly now?: number', 'now?: number'],
    ['readonly id: string', 'id: string'],
    ['readonly title?: string', 'readonly title: string'],
    ['readonly title?: string', 'readonly title?: string | number'],
    ['readonly threads: readonly ThreadListItem[]', 'readonly threads?: readonly ThreadListItem[]'],
    ['readonly threads: readonly ThreadListItem[]', 'readonly threads: ThreadListItem[]'],
    ['readonly onSelect: (threadId: string) => void', 'readonly onSelect?: (threadId: string) => void'],
    ['readonly onSelect: (threadId: string) => void', 'readonly onSelect: (threadId: number) => void'],
    ['readonly activeThreadId?: string | null', 'readonly activeThreadId: string | null'],
    ['readonly activeThreadId?: string | null', 'readonly activeThreadId?: string'],
    ['readonly label?: string', 'readonly label?: number'],
    ['readonly className?: string', 'className?: string'],
    ['readonly onNewThread?: () => void', 'readonly onNewThread: () => void'],
    ['readonly onNewThread?: () => void', 'onNewThread?: () => void'],
    ['readonly onNewThread?: () => void', 'readonly onNewThread?: (id: string) => void'],
    ['readonly newThreadDisabled?: boolean', 'readonly newThreadDisabled: boolean'],
    ['readonly newThreadDisabled?: boolean', 'newThreadDisabled?: boolean'],
    ['readonly newThreadDisabled?: boolean', 'readonly newThreadDisabled?: string'],
    ['readonly newThreadLabel?: string', 'readonly newThreadLabel: string'],
    ['readonly newThreadLabel?: string', 'newThreadLabel?: string'],
    ['readonly newThreadLabel?: string', 'readonly newThreadLabel?: number'],
  ]) assert.match(compile(mutateThreadList(before, after)), /false.*true/);
  assert.doesNotMatch(packageVerifier.plainExportTypes(['@threadplane/core']), /ChatSidenav|ThreadList|from 'react'/);
});

test('React chat entry supports resolveToolOutcome', () => {
  const entry = {};
  for (const name of packageVerifier.supportedExportNames('react/chat')) entry[name] = stubExport;
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/chat', entry));
  delete entry.resolveToolOutcome;
  assert.throws(() => packageVerifier.assertSupportedExports('react/chat', entry), /resolveToolOutcome/);
});

test('React chat entry supports the outcome registry and status panel', () => {
  for (const name of ['toolOutcomes', 'StatusPanel']) {
    const entry = {};
    for (const supported of packageVerifier.supportedExportNames('react/chat')) entry[supported] = stubExport;
    delete entry[name];
    assert.throws(() => packageVerifier.assertSupportedExports('react/chat', entry), new RegExp(name));
  }
});

test('core testing entry exposes only the fake session factory and the session conformance suites', () => {
  const entry = () => Object.fromEntries(packageVerifier.supportedExportNames('core/testing').map((name) => [name, stubExport]));
  assert.throws(() => packageVerifier.assertSupportedExports('core/testing', {}), /createFakeAgentSession/);
  assert.throws(() => packageVerifier.assertSupportedExports('core/testing', { createFakeAgentSession: stubExport }), /agentSessionConformanceScenarios/);
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('core/testing', entry()));
  assert.throws(() => packageVerifier.assertSupportedExports('core/testing', { ...entry(), mockAgent: stubExport }), /unexpected/);
  for (const name of packageVerifier.supportedExportNames('core/testing')) {
    const partial = entry();
    delete partial[name];
    assert.throws(() => packageVerifier.assertSupportedExports('core/testing', partial), new RegExp(name));
  }
});

test('JSON feature exposes only its owned factory and the two depth checks', () => {
  const entry = { createJson: stubExport, createJsonDepthGuard: stubExport, withinJsonDepth: stubExport };
  assert.throws(() => packageVerifier.assertSupportedExports('content/json', {}), /createJson/);
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('content/json', entry));
  for (const name of Object.keys(entry)) {
    const missing = { ...entry };
    delete missing[name];
    assert.throws(() => packageVerifier.assertSupportedExports('content/json', missing), /missing supported contract/);
  }
  assert.throws(() => packageVerifier.assertSupportedExports('content/json', { ...entry, createJsonOwner: stubExport }), /unexpected/);
});
import * as packageVerifier from './verify-packages.mjs';
test('render-state exposes exactly its owned factory', () => {
  assert.throws(() => packageVerifier.assertSupportedExports('content/render-state', {}), /createRenderState/);
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('content/render-state', { createRenderState: stubExport }));
  assert.throws(() => packageVerifier.assertSupportedExports('content/render-state', { createRenderState: stubExport, createStateStore: stubExport }), /unexpected/);
});
const renderStateTypes = ['RenderState', 'RenderStateValue', 'RenderStateSnapshot', 'RenderStateChange'];
function installedOwner(t, declaration) {
  const consumer = mkdtempSync(join(tmpdir(), 'threadplane-owner-types-'));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  const directory = join(consumer, 'node_modules/@threadplane/content');
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@threadplane/content', type: 'module', exports: { './render-state': { types: './index.d.ts', import: './index.js' } } }));
  writeFileSync(join(directory, 'index.d.ts'), declaration);
  writeFileSync(join(consumer, 'package.json'), '{"type":"module"}');
  return { consumer, directory };
}
const ownerDeclaration = 'export declare function createRenderState(): void;\n' + renderStateTypes.map(name => `export interface ${name} { readonly value?: string }`).join('\n');
test('resolved installed declarations expose exactly four types and the factory through reexports', t => {
  const { consumer, directory } = installedOwner(t, "export * from './public.js';");
  writeFileSync(join(directory, 'public.d.ts'), ownerDeclaration);
  const result = packageVerifier.verifyRenderStateDeclarations(consumer);
  assert.deepEqual(result.types, [...renderStateTypes].sort());
  assert.deepEqual(result.runtime, ['createRenderState']);
  assert.ok(result.declaration.endsWith('/node_modules/@threadplane/content/index.d.ts'));
  // Runtime keys cannot reveal this accidental public type.
  writeFileSync(join(directory, 'public.d.ts'), ownerDeclaration + '\nexport interface LeakedSdkType {}');
  assert.throws(() => packageVerifier.verifyRenderStateDeclarations(consumer), /unexpected.*LeakedSdkType/);
  writeFileSync(join(directory, 'public.d.ts'), ownerDeclaration + '\nexport declare namespace LeakedNamespace { type Extra = string; }');
  assert.throws(() => packageVerifier.verifyRenderStateDeclarations(consumer), /unexpected.*LeakedNamespace/);
});
test('mandatory installed render-state import rejects a missing manifest entry and broken strict declarations', t => {
  const { consumer, directory } = installedOwner(t, ownerDeclaration);
  writeFileSync(join(directory, 'package.json'), '{"name":"@threadplane/content","type":"module","exports":{".":"./index.js"}}');
  assert.throws(() => packageVerifier.verifyRenderStateDeclarations(consumer), /Cannot find module|resolve/);
  writeFileSync(join(directory, 'package.json'), '{"name":"@threadplane/content","type":"module","exports":{"./render-state":{"types":"./index.d.ts"}}}');
  writeFileSync(join(directory, 'index.d.ts'), ownerDeclaration + '\nexport interface Invalid { value: MissingDependency }');
  assert.throws(() => packageVerifier.verifyRenderStateDeclarations(consumer), /MissingDependency/);
});
test('owner-only inputs require installed emitted implementation and reject every external or optional feature edge', () => {
  const owner = Object.fromEntries(['index', 'create-render-state', 'pointer', 'owned-value'].map(name => [`node_modules/@threadplane/content/src/render-state/${name}.js`, {}]));
  assert.doesNotThrow(() => packageVerifier.assertRenderStateInputs(owner));
  assert.throws(() => packageVerifier.assertRenderStateInputs({ 'render-state-owner.mjs': {} }), /emitted.*owner/);
  for (const path of ['node_modules/@json-render/core/dist/index.js', 'node_modules/react/index.js', 'node_modules/@angular/core/index.js', 'node_modules/@langchain/core/index.js', 'node_modules/marked/index.js', 'node_modules/@threadplane/content/src/a2ui/index.js', 'node_modules/@threadplane/a2ui/src/index.js']) {
    for (const candidate of [path, path.replaceAll('/', '\\')]) assert.throws(() => packageVerifier.assertRenderStateInputs({ ...owner, [candidate]: {} }), /forbidden/);
  }
});
test('private SDK compile graph derives the SDK and its Zod version from the root lock', () => {
  const lock = { packages: { 'node_modules/@json-render/core': { version: '0.16.0' }, 'node_modules/@json-render/core/node_modules/zod': { version: '4.3.6' } } };
  assert.deepEqual(packageVerifier.lockedRenderStateSdk(lock), { '@json-render/core': '0.16.0', zod: '4.3.6' });
  assert.throws(() => packageVerifier.lockedRenderStateSdk({ packages: {} }), /Missing root lock/);
});
test('the 1.0 protocol package exposes the root, versioned alias and opt-in Foundation', () => {
  const protocol = JSON.parse(readFileSync(new URL('../../libs/a2ui/package.json', import.meta.url), 'utf8'));
  assert.deepEqual(packageVerifier.consumerSpecifiers(protocol).sort(), ['@threadplane/a2ui', '@threadplane/a2ui/foundation', '@threadplane/a2ui/v1']);
});
test('A2UI content exports its session, reader and read-only replay helpers', () => {
  {
    const exports = {};
    for (const name of ['createA2uiSurfaces', 'createA2uiMessageReader', 'replayA2uiSurface']) {
      assert.throws(() => packageVerifier.assertSupportedExports('content/a2ui', exports), new RegExp(name));
      exports[name] = stubExport;
    }
    assert.doesNotThrow(() => packageVerifier.assertSupportedExports('content/a2ui', exports));
    assert.throws(() => packageVerifier.assertSupportedExports('content/a2ui', { ...exports, unrelated: stubExport }), /unexpected/);
  }
});
test('optional local peers require explicit selection and validate selected artifacts independent of traversal order', () => {
  const manifests = {
    content: { version: '0.0.0', peerDependencies: { '@threadplane/a2ui': '^0.3.2' }, peerDependenciesMeta: { '@threadplane/a2ui': { optional: true } } },
    a2ui: { version: '0.3.2' },
  };
  const read = name => manifests[name];
  assert.deepEqual(packageVerifier.localDependencyProjects(['content'], read), ['content']);
  assert.deepEqual(new Set(packageVerifier.localDependencyProjects(['content'], read, { optionalPeers: ['a2ui'] })), new Set(['content', 'a2ui']));
  for (const projects of [['content', 'a2ui'], ['a2ui', 'content']]) {
    manifests.a2ui.version = '0.2.0';
    assert.throws(() => packageVerifier.localDependencyProjects(projects, read, { optionalPeers: ['a2ui'] }), /does not satisfy/);
    assert.throws(() => packageVerifier.localDependencyProjects(projects, read), /does not satisfy/);
  }
  manifests.react = { dependencies: { '@threadplane/a2ui': '^0.2.0', '@threadplane/content': '0.0.0' } };
  assert.throws(() => packageVerifier.localDependencyProjects(['react'], read), /does not satisfy content peerDependencies/);
  manifests.react.dependencies = { '@threadplane/content': '0.0.0', '@threadplane/a2ui': '^0.2.0' };
  assert.throws(() => packageVerifier.localDependencyProjects(['react'], read), /does not satisfy content peerDependencies/);
  delete manifests.a2ui;
  assert.deepEqual(packageVerifier.localDependencyProjects(['content'], read), ['content']);
  assert.throws(() => packageVerifier.localDependencyProjects(['content'], read, { optionalPeers: ['a2ui'] }), /Missing local artifact manifest/);
  assert.throws(() => packageVerifier.localDependencyProjects(['content'], read, { optionalPeers: ['unknown'] }), /No local artifact policy/);
});
test('a framework that depends on Answer UI brings its tarball and what it needs', () => {
  const version = '0.5.0-rc.5';
  const manifests = {
    core: { version },
    'answer-ui': { version, peerDependencies: { '@threadplane/core': version }, peerDependenciesMeta: { '@threadplane/core': { optional: true } } },
    react: { version, dependencies: { '@threadplane/answer-ui': version }, peerDependencies: { '@threadplane/core': version } },
    angular: { version, dependencies: { '@threadplane/answer-ui': version }, peerDependencies: { '@threadplane/core': version } },
  };
  const read = name => manifests[name];
  for (const framework of ['react', 'angular'])
    assert.deepEqual(packageVerifier.localDependencyProjects([framework], read).sort(), [framework, 'answer-ui', 'core'].sort());
  assert.deepEqual(packageVerifier.localDependencyProjects(['core'], read), ['core']);
  manifests['answer-ui'].version = '0.5.0-rc.4';
  assert.throws(() => packageVerifier.localDependencyProjects(['react'], read), /does not satisfy/);
  delete manifests['answer-ui'];
  assert.throws(() => packageVerifier.localDependencyProjects(['angular'], read), /Missing local artifact manifest for answer-ui/);
});
const { validatePackage } = packageVerifier;
test('React declarations cannot name Answer UI, which chat loads on demand', (t) => {
  const named = /declarations must not name @threadplane\/answer-ui/;
  for (const statement of ["import type { View } from '@threadplane/answer-ui/react';", "export type View = import('@threadplane/answer-ui').View;"])
    assert.ok(validatePackage(fixture(t, { files: { 'src/index.d.ts': statement } })).some(error => named.test(error)), statement);
  assert.ok(!validatePackage(fixture(t)).some(error => named.test(error)));
});
test('consumer commands accept an explicit environment without inheriting a backend credential', () => {
  const previous = process.env.NATIVE_LANGGRAPH_API_KEY;
  process.env.NATIVE_LANGGRAPH_API_KEY = 'test-only-do-not-forward';
  try {
    const result = packageVerifier.runConsumer(process.execPath, ['-e', `
      if (process.env.NATIVE_LANGGRAPH_API_KEY !== undefined) process.exit(42);
      process.stdout.write(process.env.EXAMPLE_BUILD_MARKER);
    `], tmpdir(), { PATH: process.env.PATH, EXAMPLE_BUILD_MARKER: 'sanitized' });
    assert.equal(result, 'sanitized');
    assert.equal(packageVerifier.runConsumer(process.execPath, ['-e', 'process.stdout.write(process.env.NATIVE_LANGGRAPH_API_KEY ? "inherited" : "missing")'], tmpdir()), 'inherited');
  } finally {
    if (previous === undefined) delete process.env.NATIVE_LANGGRAPH_API_KEY;
    else process.env.NATIVE_LANGGRAPH_API_KEY = previous;
  }
});
const reactMarkdown = { types: './src/markdown/index.d.ts', import: './src/markdown/index.js', default: './src/markdown/index.js' };

test('React Markdown exposes exactly its implemented component', () => {
  assert.throws(() => packageVerifier.assertSupportedExports('react/markdown', {}), /Markdown/);
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/markdown', { Markdown: stubExport, MarkdownComponentsProvider: stubExport, MarkdownCopyButton: stubExport }));
  assert.throws(() => packageVerifier.assertSupportedExports('react/markdown', { Markdown: stubExport, MarkdownComponentsProvider: stubExport, MarkdownCopyButton: stubExport, createMarkdown: stubExport }), /unexpected/);
});
test('React Markdown cannot disappear from package validation or consumer enumeration', (t) => {
  const exports = { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/index.js' } };
  assert.ok(validatePackage(fixture(t, { manifest: { exports }, omitMarkdown: true })).some(error => error.includes('markdown')));
  assert.throws(() => packageVerifier.consumerSpecifiers({ name: '@threadplane/react', exports }), /markdown/);
});
for (const [name, files, diagnostic] of [
  ['lost client directive', { 'src/markdown/index.js': 'export function Markdown() {}' }, /markdown.*use client/],
  ['missing declarations', { 'src/markdown/index.d.ts': null }, /markdown.*missing export target/],
  ['missing runtime', { 'src/markdown/index.js': null }, /markdown.*missing export target/],
]) test(`React Markdown rejects ${name}`, (t) => {
  assert.ok(validatePackage(fixture(t, { files })).some(error => diagnostic.test(error)));
});
for (const path of [
  'node_modules/@threadplane/react/src/markdown/markdown.js',
  'node_modules/@threadplane/angular/fesm2022/threadplane-angular-markdown.mjs',
  'node_modules/@threadplane/content/src/markdown/index.js',
]) test(`headless roots reject Markdown input ${path} on both separator styles`, () => {
  for (const input of [path, path.replaceAll('/', '\\')]) {
    assert.throws(() => packageVerifier.assertHeadlessInputs({ [input]: {} }), /markdown/i);
  }
});
for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
  test(`framework ${field} closure requires compatible local content`, () => {
    const manifests = { react: { [field]: { '@threadplane/content': '0.0.0' } }, angular: { [field]: { '@threadplane/content': '0.0.0' } }, content: { version: '0.0.0' } };
    assert.deepEqual(packageVerifier.localDependencyProjects(['react', 'angular'], project => manifests[project]), ['react', 'content', 'angular']);
    manifests.content.version = '1.0.0';
    assert.throws(() => packageVerifier.localDependencyProjects(['react'], project => manifests[project]), /does not satisfy/);
    delete manifests.content;
    assert.throws(() => packageVerifier.localDependencyProjects(['angular'], project => manifests[project]), /Missing local artifact manifest for content/);
  });
}

test('installed native contracts reject the former empty scaffold exports', () => {
  assert.equal(typeof packageVerifier.assertSupportedExports, 'function');
  assert.throws(() => packageVerifier.assertSupportedExports('core', {}), /completeDelivery/);
  assert.throws(() => packageVerifier.assertSupportedExports('react', {}), /AgentProvider/);
  const react = { AgentProvider: () => undefined, useAgent: () => undefined, useAgentSession: () => undefined, useAgentState: () => undefined };
  assert.throws(() => packageVerifier.assertSupportedExports('react', { ...react, useAgentState: undefined }), /useAgentState/);
  assert.throws(() => packageVerifier.assertSupportedExports('react', { ...react, AgentProvider: undefined }), /AgentProvider/);
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react', react));
  assert.throws(() => packageVerifier.assertSupportedExports('react', { ...react, OverflowMenu: () => undefined }), /unexpected/);
});

function fixture(t, change = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'threadplane-package-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const manifest = { name: '@threadplane/react', type: 'module', license: 'MIT', exports: { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/index.js' }, './markdown': reactMarkdown }, ...change.manifest };
  if (manifest.name === '@threadplane/react' && !Object.hasOwn(change.manifest ?? {}, 'peerDependencies')) manifest.peerDependencies = { 'react-dom': '^19.2.4' };
  // Every package is published: public, at the release version, with its
  // repository directory.
  manifest.version ??= '0.3.7';
  manifest.repository ??= { type: 'git', directory: `libs/${manifest.name.slice('@threadplane/'.length)}` };
  // Keep unrelated export mutations valid now that Markdown is mandatory.
  if (manifest.name === '@threadplane/react' && !change.omitMarkdown) manifest.exports = { './markdown': reactMarkdown, ...manifest.exports };
  if (manifest.name === '@threadplane/react' && !change.omitDebug) manifest.exports = { './debug': reactDebug, './debug/styles.css': './src/debug/styles.css', ...manifest.exports };
  const files = { 'src/debug/index.js': "'use client';\nexport function ChatDebug() {}", 'src/debug/index.d.ts': 'export declare function ChatDebug(): void;', 'src/debug/styles.css': '.tp-debug {}', 'package.json': JSON.stringify(manifest), 'README.md': 'Private scaffolding', 'LICENSE.md': 'MIT', 'src/index.js': "'use client';\nexport {};", 'src/index.d.ts': 'export {};', 'src/markdown/index.js': "'use client';\nexport function Markdown() {}", 'src/markdown/index.d.ts': 'export declare function Markdown(): void;', ...change.files };
  for (const [path, text] of Object.entries(files)) if (text !== null) { mkdirSync(dirname(join(directory, path)), { recursive: true }); writeFileSync(join(directory, path), text); }
  return directory;
}
test('accepts published ESM exports with declarations and client directive', (t) => assert.deepEqual(validatePackage(fixture(t)), []));
for (const [peer, meta] of [[undefined, undefined], ['*', undefined], ['^18.0.0', undefined], ['^19.2.4', { 'react-dom': { optional: true } }]]) {
  test(`React requires compatible nonoptional react-dom peer ${peer} ${JSON.stringify(meta)}`, (t) => {
    assert.ok(validatePackage(fixture(t, { manifest: { peerDependencies: peer ? { 'react-dom': peer } : {}, peerDependenciesMeta: meta } })).some(error => /react-dom peer/.test(error)));
  });
}
test('headless root rejects direct react-dom imports on either separator style', () => {
  for (const path of ['node_modules/react-dom/index.js', 'node_modules\\react-dom\\client.js']) assert.throws(() => packageVerifier.assertHeadlessInputs({ [path]: {} }), /DOM/);
});
test('private core rejects CommonJS executable exports', (t) => {
  const directory = fixture(t, { manifest: { name: '@threadplane/core', exports: { '.': { types: './src/index.d.ts', import: './src/index.cjs', default: './src/index.cjs' } } }, files: { 'src/index.cjs': 'module.exports = {};' } });
  assert.ok(validatePackage(directory).some((error) => error.includes('runtime must resolve to JavaScript')));
});
test('validates final package manifests separately from private scaffolding', (t) => {
  const directory = fixture(t, { manifest: { name: '@threadplane/angular/render', private: false } });
  assert.deepEqual(validatePackage(directory, { angularTransitions: [] }), []);
});
test('package validation rejects final-role manifest dependencies without imports', (t) => {
  const directory = fixture(t, { manifest: { name: '@threadplane/angular/render', dependencies: { '@threadplane/content': '*' } } });
  assert.ok(validatePackage(directory, { angularTransitions: [] }).some((error) => error.includes('forbidden dependencies')));
});
const angularManifest = { name: '@threadplane/angular', exports: { './package.json': { default: './package.json' }, '.': { types: './types/threadplane-angular.d.ts', default: './fesm2022/threadplane-angular.mjs' } } };
const angularFiles = { 'types/threadplane-angular.d.ts': 'export {};', 'fesm2022/threadplane-angular.mjs': 'export {};' };
for (const name of ['core', 'content', 'angular', 'react']) {
  const manifest = name === 'angular' ? { name: '@threadplane/angular' } : { name: `@threadplane/${name}` };
  const files = name === 'angular' ? { 'types/threadplane-angular.d.ts': 'export {};', 'fesm2022/threadplane-angular.mjs': 'export {};' } : {};
  const exports = name === 'angular' ? { '.': { types: './types/threadplane-angular.d.ts', default: './fesm2022/threadplane-angular.mjs' } } : { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/index.js' } };
  test(`${name} is a published package: private, unversioned and unattributed manifests are rejected`, (t) => {
    assert.deepEqual(validatePackage(fixture(t, { manifest: { ...manifest, exports }, files })), []);
    assert.ok(validatePackage(fixture(t, { manifest: { ...manifest, exports, private: true }, files })).some((error) => error.includes('cannot be private')));
    for (const change of [{ version: '0.0.0' }, { repository: { type: 'git' } }, { repository: { type: 'git', directory: 'libs/elsewhere' } }])
      assert.ok(validatePackage(fixture(t, { manifest: { ...manifest, exports, ...change }, files })).some((error) => error.includes('release version and repository directory')), JSON.stringify(change));
  });
}
test('package validation accepts published Angular APF declarations and default ESM exports', (t) => {
  const directory = fixture(t, { manifest: angularManifest, files: angularFiles });
  assert.deepEqual(validatePackage(directory), []);
});
const angularChat = { types: './types/threadplane-angular-chat.d.ts', default: './fesm2022/threadplane-angular-chat.mjs' };
const angularChatFiles = { ...angularFiles, 'types/threadplane-angular-chat.d.ts': 'export declare class TextTranscriptComponent {}', 'fesm2022/threadplane-angular-chat.mjs': 'export class TextTranscriptComponent {}' };
test('real Angular APF secondary entries use types/default conditions too', (t) => {
  const manifest = { ...angularManifest, exports: { ...angularManifest.exports, './chat': angularChat } };
  assert.deepEqual(validatePackage(fixture(t, { manifest, files: angularChatFiles })), []);
  assert.deepEqual(packageVerifier.consumerSpecifiers(manifest), ['@threadplane/angular', '@threadplane/angular/chat']);
});
test('APF secondary support does not admit backend SDK dependencies', (t) => {
  const manifest = { ...angularManifest, exports: { ...angularManifest.exports, './chat': angularChat }, dependencies: { '@ag-ui/client': '1.0.1' } };
  assert.ok(validatePackage(fixture(t, { manifest, files: angularChatFiles })).some(error => error.includes('forbidden dependencies entry @ag-ui/client')));
});
for (const [name, entry, files] of [
  ['missing types', { default: angularChat.default }, angularChatFiles],
  ['missing default', { types: angularChat.types }, angularChatFiles],
  ['missing declaration file', angularChat, { ...angularChatFiles, 'types/threadplane-angular-chat.d.ts': null }],
  ['missing runtime file', angularChat, { ...angularChatFiles, 'fesm2022/threadplane-angular-chat.mjs': null }],
  ['nondeclaration types', { ...angularChat, types: angularChat.default }, angularChatFiles],
]) test(`Angular secondary rejects ${name}`, (t) => {
  const manifest = { ...angularManifest, exports: { ...angularManifest.exports, './chat': entry } };
  assert.ok(validatePackage(fixture(t, { manifest, files })).length > 0);
});
test('React chat requires its real supported export', () => {
  const component = () => undefined;
  const supported = { Trace: component, LauncherButton: component, ChatWindow: component, Welcome: component, WelcomeSuggestion: component, Timeline: component, HistorySearchPalette: component, ProjectNameForm: component, ProjectList: component, OverflowMenu: component, ApprovalCard: component, Chat: component, ChatPopup: component, ChatSidebar: component, ChatSidenav: component, ChatSidenavScrim: component, ChatSidenavSections: component, ThreadSidebar: component, ChatInput: component, Citations: component, MessageList: component, MessageActions: component, Reasoning: component, TextTranscript: component, ToolObservation: component, ThreadList: component, ThreadRenameForm: component, ConfirmDialog: component };
  supported.Suggestions = component;
  supported.Select = component;
  supported.MessageRating = component;
  supported.MessageEditor = component;
  supported.MessageVersions = component;
  supported.CitationPreview = component;
  supported.CitationCard = component;
  supported.ToolActivity = component;
  supported.ToolActivityGroup = component;
  supported.toolActivityPhase = component;
  supported.resolveToolOutcome = component;
  supported.toolOutcomes = component;
  supported.citationsWithToolSources = component;
  supported.SubagentCard = component;
  supported.subagentsFromEvidence = component;
  supported.sessionSubagents = component;
  supported.StatusPanel = component;
  supported.ChatError = component;
  supported.TypingIndicator = component;
  supported.GenerativeUiSkeleton = component;
  supported.ScrollBubble = component;
  supported.ChatMessage = component;
  supported.isTyping = component;
  supported.ApprovalRecord = component;
  for (const name of ['ask', 'createClientTools', 'useClientToolCalls', 'usePendingClientToolCalls', 'useChatLifecycle']) supported[name] = component;
  supported.useThreadRouting = component;
  assert.throws(() => packageVerifier.assertSupportedExports('react/chat', {}), /ApprovalCard/);
  for (const name of Object.keys(supported)) {
    const rest = { ...supported };
    delete rest[name];
    assert.throws(() => packageVerifier.assertSupportedExports('react/chat', rest), new RegExp(`missing supported contract ${name}$`));
  }
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/chat', supported));
  for (const name of ['Welcome', 'WelcomeSuggestion', 'Suggestions', 'CitationCard', 'CitationPreview', 'ChatError', 'TypingIndicator', 'ScrollBubble', 'ChatMessage', 'isTyping']) {
    for (const value of [undefined, null, {}, 'component'])
      assert.throws(() => packageVerifier.assertSupportedExports('react/chat', { ...supported, [name]: value }), new RegExp(`missing supported contract ${name}$`));
  }
  assert.throws(() => packageVerifier.assertSupportedExports('react/chat', { ...supported, execute: component }), /unexpected/);
  const forwarded = { $$typeof: Symbol.for('react.forward_ref'), render: component };
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/chat', { ...supported, ChatInput: forwarded }));
  assert.throws(() => packageVerifier.assertSupportedExports('react/chat', { ...supported, ChatInput: {} }), /ChatInput/);
  assert.throws(() => packageVerifier.assertSupportedExports('react/chat', { ...supported, isTyping: forwarded }), /isTyping/);
  assert.throws(() => packageVerifier.assertSupportedExports('core', { completeDelivery: forwarded }), /completeDelivery/);
});
test('React render requires exactly the RenderSpec, lifecycle recorder, RenderDevtools and RenderPendingFallback runtime exports', () => {
  const RenderSpec = () => null;
  const createRenderLifecycle = () => ({});
  {
    const exports = {};
    for (const name of ['A2uiSurface', 'a2uiBasicCatalog', 'useA2uiSurfaceWriter', 'A2uiMessageSurfaces', 'a2uiRendererCapabilities', 'A2uiV1Surface']) {
      assert.throws(() => packageVerifier.assertSupportedExports('react/a2ui', exports), new RegExp(name));
      exports[name] = stubExport;
    }
    assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/a2ui', exports));
    assert.throws(() => packageVerifier.assertSupportedExports('react/a2ui', { ...exports, unrelated: stubExport }), /unexpected/);
  }
  const RenderDevtools = () => null;
  assert.throws(() => packageVerifier.assertSupportedExports('react/render', {}), /RenderSpec/);
  assert.throws(() => packageVerifier.assertSupportedExports('react/render', { RenderSpec }), /createRenderLifecycle/);
  assert.throws(() => packageVerifier.assertSupportedExports('react/render', { RenderSpec, createRenderLifecycle }), /RenderDevtools/);
  const RenderPendingFallback = () => null;
  assert.throws(() => packageVerifier.assertSupportedExports('react/render', { RenderSpec, createRenderLifecycle, RenderDevtools }), /RenderPendingFallback/);
  assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/render', { RenderSpec, createRenderLifecycle, RenderDevtools, RenderPendingFallback }));
  assert.throws(() => packageVerifier.assertSupportedExports('react/render', { RenderSpec, createRenderLifecycle, RenderDevtools, RenderPendingFallback, createStateStore: () => ({}) }), /unexpected/);
});
test('headless framework root rejects the render adapter and engine', () => {
  assert.throws(() => packageVerifier.assertHeadlessInputs({ 'node_modules/@threadplane/react/src/render/render-spec.js': {} }), /render/i);
  assert.throws(() => packageVerifier.assertHeadlessInputs({ 'node_modules/@json-render/core/dist/index.mjs': {} }), /render/i);
});
test('React chat still requires import and use client', (t) => {
  for (const entry of [
    { types: './src/index.d.ts', default: './src/index.js' },
    { types: './src/index.d.ts', import: './src/chat.js', default: './src/chat.js' },
  ]) {
    const directory = fixture(t, { manifest: { exports: { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/index.js' }, './chat': entry } }, files: { 'src/chat.js': 'export const TextTranscript = () => null;' } });
    assert.ok(validatePackage(directory).length > 0);
  }
});
test('headless framework root evidence excludes real chat components', () => {
  assert.throws(() => packageVerifier.assertHeadlessInputs({ 'node_modules/@threadplane/react/src/chat/text-transcript.js': {} }), /chat/);
  assert.throws(() => packageVerifier.assertHeadlessInputs({ 'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat.mjs': {} }), /chat/);
  assert.doesNotThrow(() => packageVerifier.assertParserFreeInputs({ 'node_modules/@threadplane/angular/fesm2022/threadplane-angular-chat.mjs': {} }));
});
test('APF metadata exports are excluded from executable consumer imports', () => {
  assert.equal(typeof packageVerifier.consumerSpecifiers, 'function');
  assert.deepEqual(packageVerifier.consumerSpecifiers(angularManifest), ['@threadplane/angular']);
});
for (const [label, change] of [
  // Angular is published at the cutover: a private manifest is the mistake now.
  ['private Angular manifest', { manifest: { ...angularManifest, private: true }, files: angularFiles }],
  ['missing Angular declaration', { manifest: angularManifest, files: { ...angularFiles, 'types/threadplane-angular.d.ts': null } }],
  ['missing Angular executable', { manifest: angularManifest, files: { ...angularFiles, 'fesm2022/threadplane-angular.mjs': null } }],
  ['missing Angular root', { manifest: { ...angularManifest, exports: { './package.json': { default: './package.json' } } }, files: angularFiles }],
  ['missing Angular readme', { manifest: angularManifest, files: { ...angularFiles, 'README.md': null } }],
  ['missing Angular license', { manifest: angularManifest, files: { ...angularFiles, 'LICENSE.md': null } }],
  ['Angular CommonJS', { manifest: { ...angularManifest, exports: { '.': { types: './types/threadplane-angular.d.ts', default: './index.cjs' } } }, files: { ...angularFiles, 'index.cjs': 'module.exports = {};' } }],
  ['Angular test artifact', { manifest: angularManifest, files: { ...angularFiles, 'leak.type-test.ts': 'export {};' } }],
  ['Angular test setup', { manifest: angularManifest, files: { ...angularFiles, 'test-setup.js': 'export {};' } }],
  ['Angular raw source', { manifest: angularManifest, files: { ...angularFiles, 'public-api.ts': 'export {};' } }],
  ['Angular runtime disguised as metadata', { manifest: { ...angularManifest, exports: { ...angularManifest.exports, './package.json': { default: './README.md' } } }, files: angularFiles }],
  ['missing exported metadata asset', { manifest: { ...angularManifest, exports: { ...angularManifest.exports, './missing.json': { default: './missing.json' } } }, files: angularFiles }],
]) test(`rejects ${label}`, (t) => assert.ok(validatePackage(fixture(t, change)).length > 0));
for (const project of ['core', 'content', 'react']) {
  test(`${project} still requires an import condition`, (t) => {
    const directory = fixture(t, { manifest: { name: `@threadplane/${project}`, exports: { '.': { types: './src/index.d.ts', default: './src/index.js' } } } });
    assert.ok(validatePackage(directory).some((error) => error.includes('requires types, import and default')));
  });
}
test('final packages reject non-JavaScript executable exports', (t) => {
  const directory = fixture(t, { manifest: { name: '@threadplane/angular/render', exports: { '.': { types: './src/index.d.ts', default: './README.md' } } } });
  assert.ok(validatePackage(directory).some((error) => error.includes('runtime must resolve to JavaScript')));
});
for (const project of ['render', 'react']) {
  test(`${project} metadata asset subpaths remain valid`, (t) => {
    const directory = fixture(t, { manifest: { name: `@threadplane/${project}`, exports: { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/index.js' }, './README.md': './README.md' } } });
    assert.deepEqual(validatePackage(directory), []);
  });
}
const cssRoot = { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/index.js' } };
test('stylesheet exports are static assets outside consumer imports', (t) => {
  for (const entry of ['./src/chat/styles.css', { default: './src/chat/styles.css' }]) {
    const manifest = { name: '@threadplane/react', exports: { ...cssRoot, './chat/styles.css': entry } };
    assert.deepEqual(validatePackage(fixture(t, { manifest, files: { 'src/chat/styles.css': '.x{}' } })), []);
    assert.ok(!packageVerifier.consumerSpecifiers({ ...manifest, exports: { './debug': reactDebug, './debug/styles.css': './src/debug/styles.css', './markdown': reactMarkdown, ...manifest.exports } }).includes('@threadplane/react/chat/styles.css'));
  }
});
test('stylesheet subpaths cannot disguise a JavaScript runtime', (t) => {
  const manifest = { name: '@threadplane/react', exports: { ...cssRoot, './chat/styles.css': './src/index.js' } };
  assert.ok(validatePackage(fixture(t, { manifest })).length > 0);
  assert.ok(packageVerifier.consumerSpecifiers({ ...manifest, exports: { './debug': reactDebug, './debug/styles.css': './src/debug/styles.css', './markdown': reactMarkdown, ...manifest.exports } }).includes('@threadplane/react/chat/styles.css'));
});
test('stylesheet exports require their target file', (t) => {
  const manifest = { name: '@threadplane/react', exports: { ...cssRoot, './chat/styles.css': './src/chat/styles.css' } };
  assert.ok(validatePackage(fixture(t, { manifest })).some((error) => error.includes('missing export target ./src/chat/styles.css')));
});
for (const entry of [null, 42, []]) {
  test(`malformed export ${JSON.stringify(entry)} produces a validation error`, (t) => {
    const directory = fixture(t, { manifest: { name: '@threadplane/angular/render', exports: { '.': entry } } });
    assert.ok(validatePackage(directory).length > 0);
  });
}
for (const [label, change] of [
  ['private manifest', { manifest: { private: true } }],
  ['missing declaration target', { files: { 'src/index.d.ts': null } }],
  ['missing root export', { manifest: { exports: {} } }],
  ['non-declaration types target', { manifest: { exports: { '.': { types: './src/index.js', import: './src/index.js', default: './src/index.js' } } } }],
  ['missing license', { files: { 'LICENSE.md': null } }],
  ['missing readme', { files: { 'README.md': null } }],
  ['lost client directive', { files: { 'src/index.js': 'export {};' } }],
  ['lost default client directive', { manifest: { exports: { '.': { types: './src/index.d.ts', import: './src/index.js', default: './src/default.js' } } }, files: { 'src/default.js': 'export {};' } }],
  ['production test artifact', { files: { 'src/leak.spec.js': 'export {};' } }],
  ['escaping export', { manifest: { exports: { '.': { import: '../outside.js', types: './src/index.d.ts' } } } }],
  ['missing import condition', { manifest: { exports: { '.': { types: './src/index.d.ts' } } } }],
  ['non-JavaScript runtime', { manifest: { exports: { '.': { types: './src/index.d.ts', import: './runtime.txt', default: './runtime.txt' } } }, files: { 'runtime.txt': 'export {};' } }],
]) test(`rejects ${label}`, (t) => assert.ok(validatePackage(fixture(t, change)).length > 0));

const lockFor = (names) => ({ packages: Object.fromEntries(names.map((name) => [`node_modules/${name}`, { version: '1.0.0', resolved: name.startsWith('@threadplane/') ? 'file:/tmp/local.tgz' : 'https://registry.npmjs.org/pkg.tgz' }])) });
test('isolated graph distinguishes installation footprint from bundle inputs', () => {
  assert.equal(typeof packageVerifier.installGraphViolations, 'function');
  assert.deepEqual(packageVerifier.installGraphViolations(lockFor(['@threadplane/core']), 'core'), []);
  assert.ok(packageVerifier.installGraphViolations(lockFor(['@threadplane/core', 'tslib']), 'core').length);
  for (const name of ['@angular/core', '@langchain/core', '@ag-ui/client']) assert.ok(packageVerifier.installGraphViolations(lockFor([name]), 'plain').length);
  for (const name of ['react', '@types/react', '@langchain/langgraph-sdk']) assert.ok(packageVerifier.installGraphViolations(lockFor([name]), 'angular').length);
  assert.deepEqual(packageVerifier.installGraphViolations(lockFor(['@threadplane/react', 'react', 'marked']), 'plain'), []);
});
test('consumer graph refuses registry Threadplane resolutions even when nested', () => {
  const lock = lockFor(['@threadplane/core']);
  lock.packages['node_modules/@threadplane/core'].resolved = 'https://registry.npmjs.org/@threadplane/core/-/core.tgz';
  assert.equal(typeof packageVerifier.installGraphViolations, 'function');
  assert.ok(packageVerifier.installGraphViolations(lock, 'plain').some((e) => e.includes('local tarball')));
  assert.ok(packageVerifier.installGraphViolations(lockFor(['x/node_modules/@angular/core']), 'plain').length);
});
test('root bundle evidence rejects parser inputs, not parser strings in generated code', () => {
  assert.equal(typeof packageVerifier.assertParserFreeInputs, 'function');
  assert.doesNotThrow(() => packageVerifier.assertParserFreeInputs({ 'node_modules/@threadplane/react/src/index.js': {} }));
  for (const name of ['marked', '@cacheplane/json-stream', '@cacheplane/partial-json', '@cacheplane/partial-markdown', 'remark-gfm', 'katex', 'shiki']) assert.throws(() => packageVerifier.assertParserFreeInputs({ [`node_modules/${name}/index.js`]: {} }), /parser/);
  assert.throws(() => packageVerifier.assertParserFreeInputs(undefined), /inputs/);
});
test('packing selects only actual local Threadplane dependency closure', () => {
  assert.equal(typeof packageVerifier.localDependencyProjects, 'function');
  const manifests = { angular: { version: '0.0.0', peerDependencies: { '@angular/core': '^21' } }, core: { version: '0.0.0' }, content: { version: '0.0.0', dependencies: { '@threadplane/core': '*' } } };
  assert.deepEqual(packageVerifier.localDependencyProjects(['angular'], (p) => manifests[p]), ['angular']);
  assert.deepEqual(packageVerifier.localDependencyProjects(['content'], (p) => manifests[p]), ['content', 'core']);
  assert.throws(() => packageVerifier.localDependencyProjects(['content'], () => ({ dependencies: { '@threadplane/missing': '*' } })), /local/);
});
test('local tarball selection refuses incompatible dependency and peer ranges before npm overrides', () => {
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    const manifests = { core: { version: '0.0.0' }, content: { [field]: { '@threadplane/core': '^1.0.0' } } };
    assert.throws(() => packageVerifier.localDependencyProjects(['content'], (project) => manifests[project]), /does not satisfy/);
  }
});
test('installation footprint counts actual package files and bytes separately from optional lock entries', (t) => {
  assert.equal(typeof packageVerifier.installFootprint, 'function');
  const directory = mkdtempSync(join(tmpdir(), 'threadplane-footprint-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, 'node_modules/core'), { recursive: true });
  writeFileSync(join(directory, 'node_modules/core/package.json'), '{}');
  writeFileSync(join(directory, 'node_modules/core/index.js'), 'abc');
  assert.deepEqual(packageVerifier.installFootprint(directory, lockFor(['core', 'optional-platform'])), { installedPackages: 1, lockedPackages: 2, fileBytes: 5 });
});

const reactDebug = { types: './src/debug/index.d.ts', import: './src/debug/index.js', default: './src/debug/index.js' };
test('React Debug exposes exactly the passive components and the DevTools hook', () => {
 assert.throws(() => packageVerifier.assertSupportedExports('react/debug', {}), /ChatDebug/);
 assert.throws(() => packageVerifier.assertSupportedExports('react/debug', { ChatDebug: stubExport }), /StateDiff/);
 assert.throws(() => packageVerifier.assertSupportedExports('react/debug', { ChatDebug: stubExport, StateDiff: stubExport }), /useAgentDevtools/);
 assert.doesNotThrow(() => packageVerifier.assertSupportedExports('react/debug', { ChatDebug: stubExport, StateDiff: stubExport, useAgentDevtools: stubExport }));
 assert.throws(() => packageVerifier.assertSupportedExports('react/debug', { ChatDebug: stubExport, StateDiff: stubExport, useAgentDevtools: stubExport, createSession: stubExport }), /unexpected/);
});
test('production root and chat bundle evidence rejects Debug JS or CSS', () => {
 for (const suffix of ['index.js', 'chat-debug.js', 'styles.css']) {
  const path = `node_modules/@threadplane/react/src/debug/${suffix}`;
  for (const input of [path, path.replaceAll('/', '\\')]) assert.throws(() => packageVerifier.assertDebugFreeInputs({ [input]: {} }), /Debug/);
 }
 assert.doesNotThrow(() => packageVerifier.assertDebugFreeInputs({ 'node_modules/@threadplane/react/src/chat/index.js': {} }));
});
test('React Debug cannot disappear from validation or consumer enumeration', (t) => {
 const exports = { '.': cssRoot['.'], './markdown': reactMarkdown };
 assert.ok(validatePackage(fixture(t, { manifest: { exports }, omitDebug: true })).some(error => /debug/.test(error)));
 assert.throws(() => packageVerifier.consumerSpecifiers({ name: '@threadplane/react', exports }), /debug/);
});
for (const [name, files, diagnostic] of [
 ['missing client directive', { 'src/debug/index.js': 'export function ChatDebug() {}' }, /debug.*use client/],
 ['missing declaration', { 'src/debug/index.d.ts': null }, /debug.*missing export target/],
 ['missing runtime', { 'src/debug/index.js': null }, /debug.*missing export target/],
 ['missing CSS', { 'src/debug/styles.css': null }, /debug.*missing export target/],
]) test(`Debug rejects ${name}`, (t) => assert.ok(validatePackage(fixture(t, { files })).some(error => diagnostic.test(error))));

test('Chat styles leave Debug selectors to the opt-in stylesheet', () => {
 const css = readFileSync(new URL('../../libs/react/src/chat/styles.css', import.meta.url), 'utf8');
 postcss.parse(css).walkRules((rule) => assert.doesNotMatch(rule.selector, /\.tp-debug/));
});

test('Debug CSS uses the established chat theme tokens and scopes every rule', () => {
 const css = readFileSync(new URL('../../libs/react/src/debug/styles.css', import.meta.url), 'utf8');
 const supported = new Set(['text', 'bg', 'surface', 'border', 'accent', 'on-accent', 'muted', 'danger', 'gap']);
 // The viewport hook writes geometry on the dock itself, independently of the theme.
 const viewport = readFileSync(new URL('../../libs/react/src/chat/internal/use-chat-viewport.ts', import.meta.url), 'utf8');
 for (const [, token] of css.matchAll(/var\(--tp-chat-([a-z-]+)/g)) {
  if (token === 'viewport-height' || token === 'viewport-top') {
   assert.ok(viewport.includes(`--tp-chat-${token}`), `Missing viewport measurement: ${token}`);
  } else assert.ok(supported.has(token), `Unknown chat token: ${token}`);
 }
 for (const token of ['text', 'surface', 'border', 'accent', 'on-accent']) assert.ok(css.includes(`--tp-chat-${token},`), `Expected established ${token} token`);
 // One block names default colors for the whole page, and may hold nothing else.
 const [names, body] = css.match(/@supports \(color: light-dark\(#000, #fff\)\) \{\s*:where\(:root, :host\) \{([^{}]*)\}\s*\}/) ?? [];
 assert.match(body ?? '', /^(?:\s*--tp-auto-[a-z-]+: light-dark\(#\w+, #\w+\);)+\s*$/);
 postcss.parse(css.replace(names, '')).walkRules((rule) => {
  for (const selector of rule.selectors) assert.ok(selector.startsWith('.tp-debug'), `Unscoped selector: ${selector}`);
 });
 assert.ok(!/\b(?:html|body)\s*[{,]/.test(css));
});
