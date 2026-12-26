import { classify, type OwnedDocument } from './transition.js';

/** What one format does with the text. Only `prepare` starts over. */
export interface OwnerWork<TDerived, TSnapshot> {
  readonly prepare: (document: OwnedDocument) => TDerived;
  readonly append: (derived: TDerived, suffix: string, finish: boolean) => void;
  readonly read: (document: OwnedDocument, derived: TDerived) => TSnapshot;
}

export interface DocumentOwner<TSnapshot> {
  getSnapshot(): TSnapshot;
  subscribe(notify: () => void): () => void;
  update(document: OwnedDocument): void;
  dispose(): void;
}

const capture = ({ generation, phase, content }: OwnedDocument) =>
  Object.freeze({ generation, phase, content });

/**
 * The lifecycle that the JSON and the Markdown owner share: which update is
 * accepted, what is parsed again, and who hears of it. Both load up front in a
 * chat, so there is one of it.
 */
export function createOwner<
  TDerived,
  TSnapshot extends { readonly document: OwnedDocument }
>(
  name: string,
  initial: OwnedDocument,
  policy: 'throw' | 'rebuild' = 'throw',
  work: OwnerWork<TDerived, TSnapshot>
): DocumentOwner<TSnapshot> {
  const document = capture(initial);
  let derived: TDerived | null = work.prepare(document);
  let snapshot = Object.freeze(work.read(document, derived));
  let disposed = false,
    notifying = false,
    dirty = false;
  const registrations = new Set<{ notify: () => void }>();
  const assertActive = () => {
    if (disposed) throw new Error(`${name} owner is disposed`);
  };
  function publish() {
    dirty = true;
    if (notifying) return;
    notifying = true;
    try {
      while (dirty && !disposed) {
        dirty = false;
        for (const registration of [...registrations]) {
          if (disposed) break;
          if (!registrations.has(registration)) continue;
          try {
            registration.notify();
          } catch {
            /* An observer cannot reject an accepted update. */
          }
        }
      }
    } finally {
      notifying = false;
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(notify) {
      if (disposed) return () => undefined;
      const registration = { notify };
      registrations.add(registration);
      return () => {
        registrations.delete(registration);
      };
    },
    update(input) {
      assertActive();
      const document = capture(input);
      // Input getters can commit a newer document or dispose this owner.
      assertActive();
      const action = classify(snapshot.document, document);
      if (action.kind === 'noop') return;
      if (action.kind === 'violation' && policy === 'throw')
        throw new Error(
          `${name} document contract violation: ${action.reason}`
        );
      try {
        if (action.kind === 'append') {
          derived ??= work.prepare(snapshot.document);
          work.append(derived, action.suffix, action.finish);
        } else derived = work.prepare(document);
        snapshot = Object.freeze(work.read(document, derived));
      } catch (error) {
        // A parser may have advanced before throwing. Only the accepted
        // snapshot survives.
        derived = null;
        throw error;
      }
      publish();
    },
    dispose() {
      disposed = true;
      dirty = false;
      registrations.clear();
      derived = null;
    },
  };
}
