// libs/angular/chat/citations/src/markdown-citation-reference.component.spec.ts
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CitationsResolverService } from '@threadplane/angular/chat/shared';
import { staticDelivery } from '@threadplane/core';
import { MarkdownCitationReferenceComponent } from './markdown-citation-reference.component';
import type { MarkdownCitationReferenceNode } from '@cacheplane/partial-markdown';

function makeNode(refId: string, index: number, resolved: boolean): MarkdownCitationReferenceNode {
  return {
    id: 1, type: 'citation-reference', status: 'complete',
    parent: null, index, refId, resolved,
  } as MarkdownCitationReferenceNode;
}

@Component({
  standalone: true,
  imports: [MarkdownCitationReferenceComponent],
  providers: [CitationsResolverService],
  template: `<chat-md-citation-reference [node]="node()" />`,
})
class HostComponent {
  node = signal<MarkdownCitationReferenceNode>(makeNode('src1', 1, false));
}

describe('MarkdownCitationReferenceComponent', () => {
  it('uses the resolved source number even when the first reference is to a later source', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const resolver = fixture.debugElement.injector.get(CitationsResolverService);
    resolver.message.set({
      id: 'm1', role: 'assistant', content: 'x', delivery: staticDelivery('m1'),
      citations: [{ id: 'src1', index: 4, title: 'Fourth source' }],
    });
    fixture.detectChanges();
    const marker = fixture.nativeElement.querySelector('.chat-citation-marker');
    expect(marker.textContent.trim()).toBe('4');
    expect(marker.getAttribute('aria-label')).toContain('Source 4');
  });

  it('renders a non-interactive unresolved pill when no citation is found', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const span = fixture.nativeElement.querySelector('span.chat-citation-marker');
    expect(span).toBeTruthy();
    expect(span.classList.contains('chat-citation-marker--unresolved')).toBe(true);
    expect(fixture.nativeElement.querySelector('a.chat-citation-marker')).toBeNull();
    expect(span.textContent).toContain('1');
  });

  it('renders an <a> pill with href when the citation has a url', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const svc = fixture.debugElement.injector.get(CitationsResolverService);
    svc.message.set({
      id: 'm1', role: 'assistant', content: 'x', delivery: staticDelivery('m1'),
      citations: [{ id: 'src1', index: 1, title: 'Source', url: 'https://example.com' }],
    });
    fixture.componentInstance.node.set(makeNode('src1', 1, true));
    fixture.detectChanges();
    const a = fixture.nativeElement.querySelector('a.chat-citation-marker');
    expect(a).toBeTruthy();
    expect(a.getAttribute('href')).toBe('https://example.com');
    expect(a.getAttribute('aria-label')).toContain('opens in new tab');
    expect(a.classList.contains('chat-citation-marker--no-url')).toBe(false);
    expect(a.textContent).toContain('1');
  });

  it('allows Tab into the preview and Escape back to the same marker without reopening', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.debugElement.injector.get(CitationsResolverService).message.set({
      id: 'm1', role: 'assistant', content: 'x', delivery: staticDelivery('m1'),
      citations: [{ id: 'src1', index: 1, url: 'https://example.com' }],
    });
    fixture.detectChanges();
    const marker = fixture.nativeElement.querySelector('.chat-citation-marker');
    marker.focus();
    fixture.detectChanges();
    marker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const link = document.querySelector('.chat-citation-preview__open')!;
    expect(document.activeElement).toBe(link);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    link.dispatchEvent(escape);
    fixture.detectChanges();
    expect(escape.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(marker);
    expect(marker.getAttribute('aria-expanded')).toBe('false');
    expect(link.isConnected).toBe(false);
  });

  it('consumes Escape when hovering a marker with focus elsewhere in the drawer', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.debugElement.injector.get(CitationsResolverService).message.set({
      id: 'm1', role: 'assistant', content: 'x', delivery: staticDelivery('m1'),
      citations: [{ id: 'src1', index: 1, url: 'https://example.com' }],
    });
    fixture.detectChanges();
    const marker = fixture.nativeElement.querySelector('.chat-citation-marker');
    const other = document.createElement('button');
    fixture.nativeElement.append(other);
    other.focus();
    const parentKeydown = vi.fn();
    fixture.nativeElement.addEventListener('keydown', parentKeydown);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    try {
      marker.dispatchEvent(new MouseEvent('mouseenter'));
      await new Promise((resolve) => setTimeout(resolve, 140));
      fixture.detectChanges();
      expect(marker.getAttribute('aria-expanded')).toBe('true');
      other.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect(marker.getAttribute('aria-expanded')).toBe('false');
      expect(parentKeydown).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(other);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('renders a button-role pill without href when the citation has no url', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const svc = fixture.debugElement.injector.get(CitationsResolverService);
    svc.message.set({
      id: 'm1', role: 'assistant', content: 'x', delivery: staticDelivery('m1'),
      citations: [{ id: 'src1', index: 1, title: 'Title only, no URL' }],
    });
    fixture.componentInstance.node.set(makeNode('src1', 1, true));
    fixture.detectChanges();
    const a = fixture.nativeElement.querySelector('a.chat-citation-marker--no-url');
    expect(a).toBeTruthy();
    expect(a.getAttribute('href')).toBeNull();
    expect(a.getAttribute('role')).toBe('button');
    expect(a.getAttribute('tabindex')).toBe('0');
    expect(a.textContent).toContain('1');
  });

  it('does NOT self-close when focus is immediately followed by click (tap gesture)', () => {
    const fixture = TestBed.createComponent(HostComponent);
    const svc = fixture.debugElement.injector.get(CitationsResolverService);
    svc.message.set({
      id: 'm1', role: 'assistant', content: 'x', delivery: staticDelivery('m1'),
      citations: [{ id: 'src1', index: 1, title: 'Title only, no URL' }],
    });
    fixture.componentInstance.node.set(makeNode('src1', 1, true));
    fixture.detectChanges();
    const a = fixture.nativeElement.querySelector('a.chat-citation-marker--no-url') as HTMLElement;

    a.dispatchEvent(new FocusEvent('focus'));
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(a.getAttribute('aria-expanded')).toBe('true'); // stayed open

    // A subsequent independent click (no new focus) toggles it closed.
    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(a.getAttribute('aria-expanded')).toBe('false');
  });
});
