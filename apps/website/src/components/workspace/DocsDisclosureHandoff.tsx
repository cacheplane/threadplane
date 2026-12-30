'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

interface DisclosureState {
  readonly summary: string | null;
  readonly open: boolean;
}

export interface DocsDisclosureSnapshot {
  readonly pending: Map<number, DisclosureState>;
  readonly choices: Map<string, string>;
}

/** Both trees render the same docsSlot, so document order identifies disclosures. */
export function captureDocsDisclosures(
  host: HTMLElement
): DocsDisclosureSnapshot | null {
  const disclosures = Array.from(host.querySelectorAll('details'));
  // Only opt-in, uncontrolled radio groups can be restored via the DOM.
  const choices = new Map<string, string>();
  for (const input of host.querySelectorAll<HTMLInputElement>(
    'fieldset[data-docs-choice] input[type="radio"]:checked'
  )) {
    const key = input.closest('fieldset')?.dataset.docsChoice;
    if (key && !input.defaultChecked) choices.set(key, input.value);
  }
  if (!disclosures.length && !choices.size) return null;
  return {
    choices,
    pending: new Map(
      disclosures.map((element, index) => [
        index,
        {
          summary: element.querySelector('summary')?.textContent ?? null,
          open: element.open,
        },
      ])
    ),
  };
}

/** Consume each native state once; later user toggles must remain authoritative. */
export function DocsDisclosureHandoff({
  snapshot,
  children,
}: {
  readonly snapshot: DocsDisclosureSnapshot;
  readonly children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = hostRef.current;
    const pending = () => snapshot.pending.size || snapshot.choices.size;
    if (!host || !pending()) return undefined;
    let observer: MutationObserver | undefined;
    const restore = () => {
      const disclosures = host.querySelectorAll('details');
      for (const [index, state] of snapshot.pending) {
        const element = disclosures[index];
        // Do not apply an old choice to different content at the same position.
        if (
          !element ||
          (element.querySelector('summary')?.textContent ?? null) !==
            state.summary
        )
          continue;
        element.open = state.open;
        snapshot.pending.delete(index);
      }
      if (snapshot.choices.size) {
        for (const input of host.querySelectorAll<HTMLInputElement>(
          'fieldset[data-docs-choice] input[type="radio"]'
        )) {
          const key = input.closest('fieldset')?.dataset.docsChoice;
          if (!key || snapshot.choices.get(key) !== input.value) continue;
          input.checked = true;
          snapshot.choices.delete(key);
        }
      }
      if (!pending()) observer?.disconnect();
    };
    restore();
    if (pending()) {
      // Streamed MDX can reveal its article after the workspace itself mounts.
      observer = new MutationObserver(restore);
      observer.observe(host, { childList: true, subtree: true });
    }
    return () => observer?.disconnect();
  }, [snapshot]);

  return (
    <div ref={hostRef} className="docs-disclosure-handoff">
      {children}
    </div>
  );
}
