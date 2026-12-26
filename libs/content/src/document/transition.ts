/** What a JSON and a Markdown document have in common: all of it. */
export interface OwnedDocument {
  readonly generation: string;
  readonly phase: 'streaming' | 'complete';
  readonly content: string;
}

export type Transition =
  | { readonly kind: 'noop' }
  | { readonly kind: 'replace' }
  | {
      readonly kind: 'append';
      readonly suffix: string;
      readonly finish: boolean;
    }
  | {
      readonly kind: 'violation';
      readonly reason:
        | 'complete-to-streaming'
        | 'post-completion-content-mutation'
        | 'content-shrink'
        | 'content-divergence';
    };

export function classify(
  prior: OwnedDocument,
  next: OwnedDocument
): Transition {
  if (prior.generation !== next.generation) return { kind: 'replace' };
  if (prior.phase === next.phase && prior.content === next.content)
    return { kind: 'noop' };
  if (prior.phase === 'complete')
    return {
      kind: 'violation',
      reason:
        next.phase === 'streaming'
          ? 'complete-to-streaming'
          : 'post-completion-content-mutation',
    };
  if (next.content.length < prior.content.length)
    return { kind: 'violation', reason: 'content-shrink' };
  if (!next.content.startsWith(prior.content))
    return { kind: 'violation', reason: 'content-divergence' };
  return {
    kind: 'append',
    suffix: next.content.slice(prior.content.length),
    finish: next.phase === 'complete',
  };
}
