'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createA2uiMessageReader,
  type A2uiSurfaces,
} from '@threadplane/content/a2ui';
import type { RuntimeOptions } from '@threadplane/a2ui';
import { A2uiSurface, type SurfaceOptions } from './surface.js';

/**
 * The A2UI content of one assistant message. `MessageA2uiContent` from
 * `@threadplane/react/chat`, which `renderA2ui` receives, fits as it is.
 */
export interface A2uiMessageContent {
  /** Identifies the message. A different ID starts over with empty surfaces. */
  readonly messageId?: string;
  /**
   * Newline-delimited A2UI envelopes: the message content after its
   * `---a2ui_JSON---` marker. It may grow while the message streams.
   */
  readonly source: string;
  /** True while the message is still streaming, when the last line may be incomplete. */
  readonly streaming: boolean;
  /** Shown while the message streams and no surface is live yet. */
  readonly skeleton?: ReactNode;
}

/** A cumulative chat message, runtime configuration and callbacks for its surfaces. */
export interface A2uiMessageSurfacesProps extends SurfaceOptions {
  readonly content: A2uiMessageContent;
  readonly runtime?: RuntimeOptions;
}
function Surfaces({
  content: { source, streaming, skeleton },
  runtime,
  ...view
}: A2uiMessageSurfacesProps) {
  const reader = useRef<ReturnType<typeof createA2uiMessageReader> | null>(
    null
  );
  const [result, setResult] = useState<{
    store: A2uiSurfaces;
    rejected: boolean;
  }>(() =>
    createA2uiMessageReader({
      ...runtime,
      readOnly: true,
      send: undefined,
    }).read(source, streaming)
  );
  useEffect(() => {
    const current = createA2uiMessageReader();
    reader.current = current;
    return () => {
      current.dispose();
      reader.current = null;
    };
  }, []);
  useEffect(() => {
    if (reader.current)
      setResult(reader.current.read(source, streaming, runtime ?? {}));
  }, [source, streaming, runtime]);
  if (result?.rejected)
    return <span role="status">This interactive message is unavailable.</span>;
  const surfaces = result?.store.getSnapshot().surfaces;
  if (!surfaces?.length) return streaming ? <>{skeleton}</> : null;
  return (
    <>
      {surfaces.map((surface) => (
        <A2uiSurface
          key={surface.surfaceId}
          {...view}
          surface={surface}
          surfaces={result?.store}
        />
      ))}
    </>
  );
}
/** Process completed JSONL frames in order. Changing the message ID releases the previous session. */
export function A2uiMessageSurfaces(props: A2uiMessageSurfacesProps) {
  return <Surfaces key={props.content.messageId} {...props} />;
}
