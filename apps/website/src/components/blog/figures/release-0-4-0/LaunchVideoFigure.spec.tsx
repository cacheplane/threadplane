// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { LaunchVideoFigure } from './LaunchVideoFigure';

const DIR = '/blog/2026-12-18-threadplane-0-4-0';

describe('LaunchVideoFigure', () => {
  it('is Figure 1, full width, with the launch video and its captions', () => {
    const { container } = render(<LaunchVideoFigure />);
    const figure = container.querySelector('figure.blog-figure');
    expect(figure?.getAttribute('data-width')).toBe('full');
    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video.hasAttribute('controls')).toBe(true);
    expect(video.getAttribute('preload')).toBe('none');
    expect(video.getAttribute('poster')).toBe(`${DIR}/threadplane-0.4.0-poster.png`);
    expect(video.getAttribute('aria-label')).toBe('Threadplane 0.4.0 brings agent chat to React');
    expect(container.querySelector('source')?.getAttribute('src')).toBe(`${DIR}/threadplane-0.4.0.mp4`);
    const track = container.querySelector('track');
    expect(track?.getAttribute('kind')).toBe('captions');
    expect(track?.getAttribute('src')).toBe(`${DIR}/threadplane-0.4.0.en.vtt`);
    expect(track?.hasAttribute('default')).toBe(true);
    expect(container.querySelector('video a')?.getAttribute('href')).toBe(`${DIR}/threadplane-0.4.0.mp4`);
    expect(container.querySelector('figcaption')?.textContent).toBe(
      'Figure 1. In 46 seconds, follow a streaming reply from a tool call to a React chart and a flight approval dialog. The booking form previews experimental A2UI Foundation controls added after 0.4.0.',
    );
  });
});
