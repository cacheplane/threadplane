import type { LayoutMode } from './layout-data';

// The frame is the layout's viewport. Switching shells keeps the active
// session alive and isolates fixed panels and their shortcuts from the docs.
async function start(host: HTMLElement) {
  const frame = window.frameElement as HTMLIFrameElement | null;
  const framework = frame?.dataset.framework === 'react' ? 'react' : 'angular';
  const readMode = () => (frame?.dataset.layout as LayoutMode) ?? 'sidebar';
  const { mount } =
    framework === 'react'
      ? await import('./layout-react')
      : await import('./layout-angular');

  host.className = 'native ' + framework;
  // A panel opened by the preview should not move focus off the page or
  // interrupt keyboard navigation between the layout controls.
  host.inert = true;
  const initial = readMode();
  const variant = frame?.dataset.variant;
  const switchMode = await mount(host, initial, variant);
  const releaseFocus = () =>
    requestAnimationFrame(() => {
      host.inert = false;
    });
  releaseFocus();
  if (!frame) return;
  const update = () => {
    host.inert = true;
    switchMode(readMode(), frame.dataset.variant);
    releaseFocus();
  };
  new MutationObserver(update).observe(frame, {
    attributeFilter: ['data-layout', 'data-variant'],
  });
  if (readMode() !== initial || frame.dataset.variant !== variant) update();
}

const host = document.getElementById('app');
if (host) {
  start(host).catch(() => {
    host.inert = false;
    host.textContent =
      'The chat could not load. Reset the preview to try again.';
  });
}
