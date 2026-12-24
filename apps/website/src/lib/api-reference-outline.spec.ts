import { describe, expect, it } from 'vitest';
import { apiMemberAnchor, type ApiMember } from './api-reference-model';
import {
  API_DECLARATION_COLLAPSE_LINES,
  apiDeclarationCollapses,
  apiMemberGroups,
  apiOutline,
} from './api-reference-outline';

const docs = {
  summary: '',
  remarks: '',
  deprecated: '',
  returns: '',
  examples: [] as string[],
  see: [] as string[],
  params: [],
  typeParams: [],
};

function member(
  name: string,
  kind: string,
  extra: Partial<ApiMember> = {}
): ApiMember {
  return {
    name,
    kind,
    canonicalReference: `pkg!Widget#${name}:${kind}`,
    excerptTokens: [{ kind: 'Content', text: `${name}: unknown;` }],
    docs,
    members: [],
    ...extra,
  };
}

const properties = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    member(`field${index}`, 'Property')
  );

function widget(members: ApiMember[], extra: Partial<ApiMember> = {}) {
  return member('Widget', 'Class', {
    canonicalReference: 'pkg!Widget:class',
    excerptTokens: [{ kind: 'Content', text: 'export declare class Widget' }],
    members,
    ...extra,
  });
}

describe('API symbol outline', () => {
  it('lists sections with their members one level down', () => {
    // Source order interleaves kinds; the page groups them.
    const declaration = widget(
      [
        member('render', 'Method', { overloadIndex: 1 }),
        member('Constructor', 'Constructor'),
        member('title', 'Property'),
        member('render', 'Method', {
          overloadIndex: 2,
          canonicalReference: 'pkg!Widget#render:member(2)',
        }),
        member('open', 'Property'),
        member('close', 'Method', { overloadIndex: 1 }),
      ],
      { docs: { ...docs, remarks: 'Notes.', examples: ['```ts\n```'] } }
    );
    const outline = apiOutline({ declarations: [declaration] });
    expect(outline.map((item) => [item.level, item.text])).toEqual([
      [2, 'Declaration'],
      [3, 'Remarks'],
      [3, 'Examples'],
      [2, 'Constructor'],
      [3, 'new Widget()'],
      [2, 'Properties'],
      [3, 'title'],
      [3, 'open'],
      [2, 'Methods'],
      [3, 'render · overload 1'],
      [3, 'render · overload 2'],
      // A lone signature needs no overload number.
      [3, 'close'],
    ]);
    expect(outline[0].id).toBe(apiMemberAnchor(declaration, 0));
    expect(outline.map((item) => item.id).slice(1, 4)).toEqual([
      'remarks',
      'examples',
      'constructor',
    ]);
    // A member keeps the anchor of its position in the declaration.
    expect(outline.find((item) => item.text === 'title')?.id).toBe(
      apiMemberAnchor(declaration.members[2], 2)
    );
    const ids = outline.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('outlines the sections of a function', () => {
    const declaration = member('read', 'Function', {
      parameters: [
        {
          parameterName: 'id',
          isOptional: false,
          parameterTypeTokenRange: { startIndex: 0, endIndex: 1 },
        },
      ],
      returnTypeTokenRange: { startIndex: 0, endIndex: 1 },
    });
    expect(
      apiOutline({ declarations: [declaration] }).map((item) => item.id)
    ).toEqual([apiMemberAnchor(declaration, 0), 'parameters', 'returns']);
  });

  it('gives a page with fewer than three headings no outline', () => {
    expect(apiOutline({ declarations: [member('Mode', 'TypeAlias')] })).toEqual(
      []
    );
    expect(
      apiOutline({
        declarations: [
          member('read', 'Function', { docs: { ...docs, returns: 'Text.' } }),
        ],
      })
    ).toEqual([]);
  });

  it('keeps ids unique when a symbol has several declarations', () => {
    const overload = (overloadIndex: number) =>
      member('read', 'Function', {
        overloadIndex,
        canonicalReference: `pkg!read:function(${overloadIndex})`,
        docs: { ...docs, returns: 'Text.', remarks: 'Notes.' },
      });
    const outline = apiOutline({ declarations: [overload(1), overload(2)] });
    const ids = outline.map((item) => item.id);
    expect(outline.map((item) => item.text)).toEqual([
      'Declaration · overload 1',
      'Returns',
      'Remarks',
      'Declaration · overload 2',
      'Returns',
      'Remarks',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[1]).toBe('overload-1-returns');
    expect(ids[4]).toBe('overload-2-returns');
    expect(ids[0]).toBe(apiMemberAnchor(overload(1), 0));
    expect(ids[3]).toBe(apiMemberAnchor(overload(2), 1));
    expect(
      apiOutline({ declarations: [overload(1)] }).map((item) => item.id)[1]
    ).toBe('returns');
  });

  it('files members that are neither property nor method under their own section', () => {
    const groups = apiMemberGroups(
      widget([
        member('[key: string]', 'IndexSignature'),
        member('Up', 'EnumMember'),
      ])
    );
    expect(groups.map((group) => [group.id, group.title])).toEqual([
      ['index-signatures', 'Index signature'],
      ['members', 'Members'],
    ]);
  });
});

describe('API declaration collapse', () => {
  // A container prints its head line, one line per member and a closing brace.
  const linesFor = (count: number) => count + 2;

  it('collapses a container longer than the threshold', () => {
    const fits = API_DECLARATION_COLLAPSE_LINES - 2;
    expect(linesFor(fits)).toBe(API_DECLARATION_COLLAPSE_LINES);
    expect(apiDeclarationCollapses(widget(properties(fits)))).toBe(false);
    expect(apiDeclarationCollapses(widget(properties(fits + 1)))).toBe(true);
  });

  it('never collapses a declaration without a members section', () => {
    const long = member('Options', 'TypeAlias', {
      excerptTokens: [
        { kind: 'Content', text: Array(40).fill('  a: string;').join('\n') },
      ],
    });
    expect(apiDeclarationCollapses(long)).toBe(false);
  });
});
