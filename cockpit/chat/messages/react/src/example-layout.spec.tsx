import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout } from '../../../../shared/react-example';

describe('example layout', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  it('follows keyboard and rotation viewport changes while preserving focus and pinch zoom', () => {
    const viewport = Object.assign(new EventTarget(), { height: 714, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    const { unmount } = render(<ExampleLayout footer={<textarea aria-label="Draft" />} />);
    const host = screen.getByRole('main');
    const input = screen.getByRole('textbox');
    input.focus();
    viewport.height = 377;
    viewport.dispatchEvent(new Event('resize'));
    expect(host.style.getPropertyValue('--example-viewport-height')).toBe('377px');
    expect(document.activeElement).toBe(input);
    viewport.offsetTop = 154;
    viewport.dispatchEvent(new Event('scroll'));
    expect(host.style.getPropertyValue('--example-viewport-top')).toBe('154px');
    viewport.height = 190;
    viewport.dispatchEvent(new Event('resize'));
    expect(host.style.getPropertyValue('--example-viewport-height')).toBe('190px');
    viewport.scale = 2;
    viewport.height = 95;
    viewport.dispatchEvent(new Event('resize'));
    expect(host.style.getPropertyValue('--example-viewport-height')).toBe('190px');
    viewport.scale = 1;
    viewport.height = 714;
    viewport.dispatchEvent(new Event('resize'));
    expect(host.style.getPropertyValue('--example-viewport-height')).toBe('714px');
    unmount();
    viewport.height = 300;
    viewport.dispatchEvent(new Event('resize'));
    expect(host.style.getPropertyValue('--example-viewport-height')).toBe('714px');
  });
  it('follows the embedding parent theme while respecting an explicit example palette', () => {
    const parent = { postMessage: vi.fn() };
    vi.stubGlobal('parent', parent);
    const view = render(<ExampleLayout />);
    expect(parent.postMessage).toHaveBeenCalledWith({ type: 'tplane:theme-request' }, '*');
    const send = (theme: string, source: Window | typeof parent = parent) => {
      act(() => {
        const event = new MessageEvent('message', { data: { type: 'tplane:theme', theme } });
        Object.defineProperty(event, 'source', { value: source });
        window.dispatchEvent(event);
      });
    };
    const host = screen.getByRole('main');
    send('dark', window);
    expect(host.getAttribute('data-theme')).toBeNull();
    send('dark');
    expect(host.getAttribute('data-theme')).toBe('dark');
    send('invalid');
    expect(host.getAttribute('data-theme')).toBe('dark');
    view.rerender(<ExampleLayout data-theme="light" />);
    expect(host.getAttribute('data-theme')).toBe('light');
  });
  it('keeps guidance in the dialog and the explicit footer in the task', () => {
    render(
      <ExampleLayout
        footer={<><textarea aria-label="Message" /><p role="status">Ready.</p></>}
        about={<><h3>Primitives used</h3><p>Message list and input</p></>}
      >
        <header><h1>Messages</h1></header>
        <p>Ask a question.</p>
        <ol aria-label="Conversation" />
      </ExampleLayout>
    );
    const header = screen.getByRole('banner');
    const footer = screen.getByRole('contentinfo');
    const docs = document.querySelector('dialog');
    expect(header.closest('.ex-layout')).toBe(footer.closest('.ex-layout'));
    expect(screen.getByRole('button', { name: 'About this example' })).toBeTruthy();
    expect(docs?.open).toBe(false);
    expect(footer.contains(screen.getByRole('textbox'))).toBe(true);
    expect(footer.contains(screen.getByRole('status'))).toBe(true);
    expect(docs?.textContent).toContain('Ask a question.');
    expect(docs?.textContent).toContain('Primitives used');
  });
  it('keeps application controls and live announcements outside explanatory content', () => {
    render(
      <ExampleLayout data-theme="dark" aria-label="Messages example">
        <header><h1>Messages</h1></header>
        <p>How this example works.</p>
        <button type="button">New conversation</button>
        <p role="status">Response saved.</p>
        <p role="alert">Try again.</p>
      </ExampleLayout>
    );
    const about = document.querySelector('dialog');
    if (!about) throw new Error('Missing About dialog');
    expect(about.textContent).toContain('How this example works.');
    expect(about.contains(screen.getByRole('status'))).toBe(false);
    expect(about.contains(screen.getByRole('alert'))).toBe(false);
    expect(about.contains(screen.getByRole('button', { name: 'New conversation' }))).toBe(false);
    expect(screen.getByRole('heading', { name: 'Messages' })).toBeTruthy();
    expect(screen.getByRole('main', { name: 'Messages example' }).getAttribute('data-theme')).toBe('dark');
  });

  it('keeps the live panel and draft mounted while switching views', () => {
    render(
      <ExampleLayout example="chat/input" inspector={<input aria-label="Setting" />}>
        <header><h1>Chat input</h1></header>
        <p>Customize your composer.</p>
        <textarea aria-label="Draft" />
      </ExampleLayout>
    );
    const draft = screen.getByRole('textbox', { name: 'Draft' });
    const panel = screen.getByRole('complementary', { name: 'Composer' });
    fireEvent.change(draft, { target: { value: 'Keep this' } });
    const toggle = screen.getByRole('button', { expanded: true });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Composer', pressed: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Chat', pressed: false }));
    expect(screen.getByRole('complementary')).toBe(panel);
    expect((draft as HTMLTextAreaElement).value).toBe('Keep this');
    expect(screen.getByRole('textbox', { name: 'Draft' })).toBe(draft);
  });

  it('preserves application state across shell rerenders', () => {
    function Counter() {
      const [count, setCount] = useState(0);
      return <button onClick={() => setCount(count + 1)}>Count {count}</button>;
    }
    const { rerender } = render(<ExampleLayout><Counter /></ExampleLayout>);
    fireEvent.click(screen.getByRole('button', { name: 'Count 0' }));
    rerender(<ExampleLayout className="updated"><Counter /></ExampleLayout>);
    expect(screen.getByRole('button', { name: 'Count 1' })).toBeTruthy();
  });
});
