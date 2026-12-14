import {
  apiDeclarationTokens,
  apiMemberAnchor,
  type ApiMember,
  type ApiSymbol,
} from './api-reference-model';

/*
 * The shape of a symbol page: which sections it has, what they are called and
 * the id each one carries. The page renders its sections from here, and the
 * server asks `apiOutline()` whether the page is long enough to need an
 * outline. The rail and the header menu then read the same list back from the
 * rendered sections (api-outline-dom.ts), so it is not shipped a second time.
 */

/** One "On this page" entry; level 2 is a section, level 3 sits under it. */
export interface ApiOutlineItem {
  id: string;
  text: string;
  level: 2 | 3;
}

/**
 * A class or interface declaration lists every member that the page then
 * documents one by one. Past this many lines the page shows the head line and
 * keeps the full text behind a disclosure.
 */
export const API_DECLARATION_COLLAPSE_LINES = 8;

/** Fewer entries than this and the page is short enough to read unaided. */
export const API_OUTLINE_MIN_ITEMS = 3;

const MEMBER_GROUPS = [
  { id: 'constructor', one: 'Constructor', many: 'Constructors' },
  { id: 'properties', one: 'Properties', many: 'Properties' },
  { id: 'methods', one: 'Methods', many: 'Methods' },
  { id: 'index-signatures', one: 'Index signature', many: 'Index signatures' },
  { id: 'members', one: 'Members', many: 'Members' },
] as const;

function memberGroupId(kind: string): (typeof MEMBER_GROUPS)[number]['id'] {
  if (kind === 'Constructor' || kind === 'ConstructSignature')
    return 'constructor';
  if (kind === 'Property' || kind === 'PropertySignature') return 'properties';
  if (kind === 'Method' || kind === 'MethodSignature') return 'methods';
  if (kind === 'IndexSignature') return 'index-signatures';
  return 'members';
}

export interface ApiMemberGroup {
  id: string;
  title: string;
  /** `index` is the member's position in the declaration: its anchor needs it. */
  members: { member: ApiMember; index: number }[];
}

/**
 * Ids are bare (`#properties`) on the usual one-declaration page and carry the
 * declaration's own anchor when a symbol has several, so they stay unique.
 */
export function apiSectionPrefix(
  symbol: Pick<ApiSymbol, 'declarations'>,
  index: number
): string {
  return symbol.declarations.length > 1
    ? `${apiMemberAnchor(symbol.declarations[index], index)}-`
    : '';
}

/** A declaration's members by kind, each group in source order. */
export function apiMemberGroups(
  member: ApiMember,
  prefix = ''
): ApiMemberGroup[] {
  return MEMBER_GROUPS.flatMap((group) => {
    const members = member.members.flatMap((child, index) =>
      memberGroupId(child.kind) === group.id ? [{ member: child, index }] : []
    );
    return members.length
      ? [
          {
            id: `${prefix}${group.id}`,
            title: members.length === 1 ? group.one : group.many,
            members,
          },
        ]
      : [];
  });
}

/** The documentation sections a declaration renders under its code block. */
export function apiDeclarationSections(
  member: ApiMember,
  prefix = ''
): { key: ApiDeclarationSectionKey; id: string; title: string }[] {
  const sections: [ApiDeclarationSectionKey, string, unknown][] = [
    ['template-api', 'Angular template API', member.angular],
    ['type-parameters', 'Type parameters', member.typeParameters?.length],
    ['parameters', 'Parameters', member.parameters?.length],
    ['returns', 'Returns', member.returnTypeTokenRange || member.docs.returns],
    ['remarks', 'Remarks', member.docs.remarks],
    ['examples', 'Examples', member.docs.examples.length],
    ['see-also', 'See also', member.docs.see.length],
  ];
  return sections.flatMap(([key, title, present]) =>
    present ? [{ key, id: `${prefix}${key}`, title }] : []
  );
}

export type ApiDeclarationSectionKey =
  | 'template-api'
  | 'type-parameters'
  | 'parameters'
  | 'returns'
  | 'remarks'
  | 'examples'
  | 'see-also';

/**
 * A section's heading. `siblings` are the declarations listed beside it: the
 * overload number only tells two of the same name apart, so a lone signature
 * goes without one. `owner` is the class or interface a member belongs to.
 */
export function apiMemberHeading(
  member: ApiMember,
  siblings: ApiMember[],
  owner?: ApiMember
): string {
  const overloaded =
    siblings.filter(
      (sibling) =>
        sibling.name === member.name &&
        sibling.kind === member.kind &&
        Boolean(sibling.isStatic) === Boolean(member.isStatic)
    ).length > 1;
  const name = !owner
    ? 'Declaration'
    : member.kind === 'Constructor'
    ? `new ${owner.name}()`
    : member.name;
  return `${name}${
    overloaded && member.overloadIndex
      ? ` · overload ${member.overloadIndex}`
      : ''
  }`;
}

/** Lines in the declaration as the page prints it, members included. */
export function apiDeclarationLines(member: ApiMember): number {
  return apiDeclarationTokens(member)
    .map((token) => token.text)
    .join('')
    .split('\n').length;
}

/** Whether the page opens this declaration in its short form. */
export function apiDeclarationCollapses(member: ApiMember): boolean {
  return (
    member.members.length > 0 &&
    apiDeclarationLines(member) > API_DECLARATION_COLLAPSE_LINES
  );
}

/** Every section of a symbol page with its members one level down. */
export function apiOutline(
  symbol: Pick<ApiSymbol, 'declarations'>
): ApiOutlineItem[] {
  const outline = symbol.declarations.flatMap((declaration, index) => {
    const prefix = apiSectionPrefix(symbol, index);
    return [
      {
        id: apiMemberAnchor(declaration, index),
        text: apiMemberHeading(declaration, symbol.declarations),
        level: 2 as const,
      },
      ...apiDeclarationSections(declaration, prefix).map((section) => ({
        id: section.id,
        text: section.title,
        level: 3 as const,
      })),
      ...apiMemberGroups(declaration, prefix).flatMap((group) => [
        { id: group.id, text: group.title, level: 2 as const },
        ...group.members.map(({ member, index: memberIndex }) => ({
          id: apiMemberAnchor(member, memberIndex),
          text: apiMemberHeading(member, declaration.members, declaration),
          level: 3 as const,
        })),
      ]),
    ];
  });
  return outline.length < API_OUTLINE_MIN_ITEMS ? [] : outline;
}
