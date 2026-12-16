import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiSymbolView } from './ApiSymbolView';
import { readApiOutline } from './api-outline-dom';
import {
  API_DECLARATION_COLLAPSE_LINES,
  apiOutline,
} from '../../../lib/api-reference-outline';
import type {
  ApiEntrypoint,
  ApiMember,
  ApiSymbol,
  ApiToken,
} from '../../../lib/api-reference-model';

vi.mock('./ApiCode', () => ({
  ApiCode: ({ tokens, copy }: { tokens: ApiToken[]; copy?: boolean }) => (
    <pre data-copy={String(copy ?? true)}>
      {tokens.map((token) => token.text).join('')}
    </pre>
  ),
}));
afterEach(cleanup);

it('shows every documented overload even when the first declaration has no summary', async () => {
  const declaration = (summary: string, overloadIndex: number): ApiMember => ({
    name: 'read',
    kind: 'Function',
    overloadIndex,
    canonicalReference: `pkg!read:function(${overloadIndex})`,
    excerptTokens: [{ kind: 'Content', text: 'function read(): void;' }],
    members: [],
    docs: {
      summary,
      remarks: '',
      deprecated: '',
      returns: '',
      examples: [],
      see: [],
      params: [],
      typeParams: [],
    },
  });
  const symbol: ApiSymbol = {
    name: 'read',
    entrypointId: 'fixture',
    kind: 'Function',
    href: '/docs/api/fixture/read',
    canonicalReference: 'pkg!read:function',
    isDeprecated: false,
    summary: '',
    declarations: [
      declaration('', 1),
      declaration('Read a string.', 2),
      declaration('Read a number.', 3),
    ],
  };
  const entrypoint: ApiEntrypoint = {
    id: 'fixture',
    importPath: '@fixture/sdk',
    packageName: '@fixture/sdk',
    project: 'fixture',
    framework: 'shared',
    version: '1.0.0',
    status: 'published',
  };
  render(await ApiSymbolView({ symbol, entrypoint }));
  expect(screen.getAllByText('Read a string.').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Read a number.').length).toBeGreaterThan(0);
  expect(screen.queryByText(/has no source documentation/)).toBeNull();
  // Page actions live in the workspace header menu, not in the reference body.
  expect(screen.queryByRole('link', { name: 'View as Markdown' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'View source' })).toBeNull();
});

describe('symbol page structure', () => {
  const docs = {
    summary: '',
    remarks: '',
    deprecated: '',
    returns: '',
    examples: [],
    see: [],
    params: [],
    typeParams: [],
  };
  const entrypoint: ApiEntrypoint = {
    id: 'fixture',
    importPath: '@fixture/sdk',
    packageName: '@fixture/sdk',
    project: 'fixture',
    framework: 'shared',
    version: '1.0.0',
    status: 'published',
  };
  const property = (name: string): ApiMember => ({
    name,
    kind: 'Property',
    canonicalReference: `pkg!Panel#${name}:member`,
    excerptTokens: [{ kind: 'Content', text: `${name}: string;` }],
    members: [],
    docs,
  });
  const method = (name: string): ApiMember => ({
    name,
    kind: 'Method',
    canonicalReference: `pkg!Panel#${name}:member(1)`,
    excerptTokens: [{ kind: 'Content', text: `${name}(): void;` }],
    members: [],
    returnTypeTokenRange: { startIndex: 0, endIndex: 1 },
    docs: { ...docs, remarks: `${name} remarks.` },
  });
  const panel = (members: ApiMember[]): ApiSymbol => ({
    name: 'Panel',
    entrypointId: 'fixture',
    kind: 'Class',
    href: '/docs/api/fixture/Panel',
    canonicalReference: 'pkg!Panel:class',
    isDeprecated: false,
    summary: 'A panel.',
    declarations: [
      {
        name: 'Panel',
        kind: 'Class',
        canonicalReference: 'pkg!Panel:class',
        excerptTokens: [
          { kind: 'Content', text: 'export declare class Panel' },
        ],
        members,
        docs: { ...docs, summary: 'A panel.', remarks: 'Panel remarks.' },
      },
    ],
  });
  const many = [
    ...Array.from({ length: API_DECLARATION_COLLAPSE_LINES }, (_, index) =>
      property(`field${index}`)
    ),
    method('open'),
    method('close'),
  ];

  it('groups kind and version at the end of the package line', async () => {
    const { container } = render(await ApiSymbolView({ symbol: panel(many), entrypoint }));
    const meta = container.querySelector('.api-reference-meta');
    const end = container.querySelector('.api-reference-meta > .api-reference-meta-end');
    expect(end?.querySelector('.api-reference-badge')).not.toBeNull();
    expect(end?.querySelector('.api-reference-version')).not.toBeNull();
    const link = meta?.querySelector(':scope > a');
    expect(link).not.toBeNull();
    expect(
      link!.compareDocumentPosition(end!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('renders every outline target once, under a heading of its level', async () => {
    const symbol = panel(many);
    const { container } = render(await ApiSymbolView({ symbol, entrypoint }));
    const outline = apiOutline(symbol);
    expect(
      outline.filter((item) => item.level === 2).map((item) => item.text)
    ).toEqual(['Declaration', 'Properties', 'Methods']);
    for (const item of outline) {
      const targets = container.querySelectorAll(`[id="${item.id}"]`);
      expect(targets, item.text).toHaveLength(1);
      expect(
        targets[0].querySelector(`:scope > h${item.level}`)?.textContent,
        item.id
      ).toBe(item.text);
    }
    // A member's own sections sit below its name and stay out of the outline.
    const open = outline.find((item) => item.text === 'open');
    const section = container.querySelector(`[id="${open?.id}"]`);
    expect(
      [...(section?.querySelectorAll('h4') ?? [])].map((h) => h.textContent)
    ).toEqual(['Returns', 'Remarks']);
    expect(section?.querySelector('h3 ~ * h3')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Members' })).toBeNull();
    // The rail and the header menu read the outline back from these sections.
    expect(readApiOutline(container)).toEqual(outline);
  });

  it('reads back no more than the outline of a function page', async () => {
    const symbol: ApiSymbol = {
      ...panel([]),
      kind: 'Function',
      declarations: [
        {
          ...method('read'),
          kind: 'Function',
          docs: { ...docs, examples: ['Run it.'] },
        },
      ],
    };
    const { container } = render(await ApiSymbolView({ symbol, entrypoint }));
    const outline = apiOutline(symbol);
    expect(outline.map((item) => item.text)).toEqual([
      'Declaration',
      'Returns',
      'Examples',
    ]);
    expect(readApiOutline(container)).toEqual(outline);
  });

  it('opens a long class on its head line and keeps the full declaration in the page', async () => {
    const { container } = render(
      await ApiSymbolView({ symbol: panel(many), entrypoint })
    );
    const full = container.querySelector<HTMLDetailsElement>(
      'details.api-reference-declaration-full'
    );
    if (!full) throw new Error('Expected a declaration disclosure');
    expect(full.open).toBe(false);
    expect(full.querySelector('summary')?.textContent).toContain(
      'Show full declaration'
    );
    expect(full.querySelector('summary')?.textContent).toContain(
      `${many.length + 2} lines`
    );
    const text = full.querySelector('pre')?.textContent ?? '';
    expect(text).toContain('export declare class Panel {');
    for (const member of many)
      expect(text).toContain(member.excerptTokens[0].text);
    expect(full.querySelector('pre')?.getAttribute('data-copy')).toBe('true');
    // The short form is a preview: the head line, without a Copy button.
    const short = container.querySelector(
      '.api-reference-declaration-short pre'
    );
    expect(short?.textContent?.trim()).toBe('export declare class Panel { … }');
    expect(short?.getAttribute('data-copy')).toBe('false');
    expect(container.querySelectorAll('details')).toHaveLength(1);
  });

  it('prints a short container declaration in full', async () => {
    const few = [property('title'), method('open')];
    const { container } = render(
      await ApiSymbolView({ symbol: panel(few), entrypoint })
    );
    expect(container.querySelector('details')).toBeNull();
    expect(
      container.querySelector('.api-reference-declaration > pre')?.textContent
    ).toContain('title: string;');
  });
});
