import type { RenderViewProps } from '../../render/index.js';
import { mediaUrl } from './media-url.js';

/** A2UI Video: one video URL with the browser's playback controls; it never starts by itself. */
export function A2uiVideo({ props }: RenderViewProps) {
  const url = mediaUrl(props['url'], 'video');
  if (url === undefined) return null;
  // WebKit can leave the preview blank when a ref removes and reapplies
  // the poster after the source has loaded. Match bindA2uiAttributes here.
  const poster = props['posterUrl'];
  const posterUrl =
    typeof poster === 'string' && /^(https?:\/\/|\/(?!\/))[^\s]+$/i.test(poster)
      ? poster
      : undefined;
  return (
    <video
      className="a2ui-video"
      poster={posterUrl}
      src={url}
      controls
      preload="metadata"
    />
  );
}
