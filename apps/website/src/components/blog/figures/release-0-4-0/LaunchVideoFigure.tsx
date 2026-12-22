import { Figure } from '../Figure';

const DIR = '/blog/2026-12-18-threadplane-0-4-0';

/**
 * Figure 1 of the 0.4.0 release post: the launch video, opening the post at
 * full width. A server component: the browser's own controls play it, so it
 * ships no JavaScript.
 */
export function LaunchVideoFigure() {
  return (
    <Figure
      number={1}
      width="full"
      caption="In 46 seconds, follow a streaming reply from a tool call to a React chart and a flight approval dialog. The booking form previews experimental A2UI Foundation controls added after 0.4.0."
    >
      <video
        className="blog-video"
        controls
        playsInline
        preload="none"
        width="1920"
        height="1080"
        poster={`${DIR}/threadplane-0.4.0-poster.png`}
        aria-label="Threadplane 0.4.0 brings agent chat to React"
      >
        <source src={`${DIR}/threadplane-0.4.0.mp4`} type="video/mp4" />
        <track kind="captions" src={`${DIR}/threadplane-0.4.0.en.vtt`} srcLang="en" label="English" default />
        <a href={`${DIR}/threadplane-0.4.0.mp4`}>Watch the launch video</a>
      </video>
    </Figure>
  );
}
