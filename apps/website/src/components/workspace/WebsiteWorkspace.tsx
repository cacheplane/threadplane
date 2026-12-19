'use client';

import {
  Activity,
  startTransition,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { isDocsReadingRoute } from '../../lib/docs-presentation';
import {
  deferDocsLinkHandoff,
  hasBusyDocsLink,
  watchDocsActivation,
} from './docs-link-handoff';
import {
  captureDocsDisclosures,
  DocsDisclosureHandoff,
  type DocsDisclosureSnapshot,
} from './DocsDisclosureHandoff';
import { WebsiteWorkspaceLayoutContext } from './WebsiteWorkspaceRoot';
import {
  WebsiteWorkspaceSurface,
  type WebsiteWorkspaceProps,
} from './WebsiteWorkspaceSurface';

/*
 * The docs-route registrar. Imported by docs pages only, so the static import
 * of the surface above is what keeps the capability catalog in docs bundles and
 * out of the root layout's. It hands the surface to the root shell through
 * `register` rather than the shell importing it.
 */

export function WebsiteWorkspace(props: WebsiteWorkspaceProps) {
  const layout = useContext(WebsiteWorkspaceLayoutContext);
  const tokenRef = useRef<object | null>(null);
  if (!tokenRef.current) tokenRef.current = {};
  const token = tokenRef.current;
  const fallbackRef = useRef<HTMLDivElement>(null);
  const [interacting, setInteracting] = useState(false);
  const disclosureHandoffRef = useRef<{
    routePath: string;
    snapshot: DocsDisclosureSnapshot;
  } | null>(null);

  // Input interrupts the pending registration via the layout effect cleanup.
  // Keep listening across prop changes until activation finishes, then take
  // a new disclosure snapshot and retry with the latest article.
  useLayoutEffect(() => {
    const host = fallbackRef.current;
    if (!host) return undefined;
    return interacting
      ? deferDocsLinkHandoff(host, () => setInteracting(false))
      : watchDocsActivation(host, () => setInteracting(true));
  }, [interacting, layout?.activeToken]);

  useLayoutEffect(() => {
    if (!layout || interacting) return undefined;
    const host = fallbackRef.current;
    if (host && hasBusyDocsLink(host)) {
      setInteracting(true);
      return undefined;
    }
    if (host) {
      const snapshot = captureDocsDisclosures(host);
      disclosureHandoffRef.current = snapshot
        ? { routePath: props.routePath, snapshot }
        : null;
    }
    const handoff = disclosureHandoffRef.current;
    const registration =
      handoff?.routePath === props.routePath
        ? {
            ...props,
            docsSlot: (
              <DocsDisclosureHandoff snapshot={handoff.snapshot}>
                {props.docsSlot}
              </DocsDisclosureHandoff>
            ),
          }
        : props;
    const register = () =>
      layout.register(token, registration, WebsiteWorkspaceSurface);
    // The server article is already usable. Yield during the initial mount,
    // but keep later navigation in sync with the existing shell.
    if (host) startTransition(register);
    else register();
    return () => layout.unregister(token);
  }, [
    layout?.register,
    layout?.unregister,
    interacting,
    token,
    props.resolution,
    props.presentation,
    props.contentBundle,
    props.navigationTree,
    props.routePath,
    props.requestedMode,
    props.docsSlot,
    props.runFallbackSlot,
    props.apiSlot,
    props.defaultMode,
    props.framework,
    props.docsContext,
    props.contextTrail,
    props.pageActions,
  ]);

  if (!layout) return <WebsiteWorkspaceSurface {...props} />;

  // Only the first load needs the server-rendered article. On navigation the
  // existing shell takes the new slot in the layout effect above. Mounting it
  // here too makes the router measure a whole article it immediately removes.
  if (layout.activeToken !== null) return null;

  return (
    <div
      ref={fallbackRef}
      className="website-workspace-fallback"
      data-docs-reading={isDocsReadingRoute(props.routePath) || undefined}
    >
      {/* Keep the article inline and visible without JavaScript. A visible
          Activity lets React hydrate it on input or skip the temporary
          widgets entirely when the workspace takes over first. */}
      <Activity mode="visible">{props.docsSlot ?? null}</Activity>
    </div>
  );
}
