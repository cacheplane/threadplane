import { Component, computed, type ElementRef, input, type OnChanges, signal, viewChild } from '@angular/core';
import type { Spec } from '@json-render/core';
import { RenderElementComponent } from '@threadplane/angular/render';

/** Renders A2UI tab titles and the child content for the locally selected tab. */
@Component({
  selector: 'a2ui-tabs',
  standalone: true,
  imports: [RenderElementComponent],
  template: `
    @if (visibleTitles().length) {
      <div class="a2ui-tabs">
        <div #list class="a2ui-tabs__tablist" role="tablist">
          @for (title of visibleTitles(); track $index) {
            <button
              role="tab"
              type="button"
              [id]="prefix + '-tab-' + $index"
              [attr.aria-controls]="prefix + '-panel'"
              [tabIndex]="$index === activeIndex() ? 0 : -1"
              [class]="$index === activeIndex() ? 'a2ui-tabs__tab a2ui-tabs__tab--active' : 'a2ui-tabs__tab'"
              [attr.aria-selected]="$index === activeIndex()"
              (click)="selectTab($index)"
              (keydown)="move($event, list)"
            >{{ title }}</button>
          }
        </div>
        <div class="a2ui-tabs__panel" role="tabpanel" tabindex="0"
          [id]="prefix + '-panel'"
          [attr.aria-labelledby]="prefix + '-tab-' + activeIndex()">
          @if (activeChildKey(); as key) {
            <render-element [elementKey]="key" [spec]="spec()" />
          }
        </div>
      </div>
    }
  `,
  styles: [`
  @layer tplane-a2ui {
    .a2ui-tabs { display: flex; flex-direction: column; }
    .a2ui-tabs__tablist {
      display: flex;
      overflow-x: auto;
      border-bottom: 1px solid var(--a2ui-outline);
    }
    .a2ui-tabs__tab {
      flex: none;
      font: inherit;
      padding: var(--a2ui-spacing-2) var(--a2ui-spacing-4);
      font-size: var(--a2ui-typography-body-size);
      font-weight: 500;
      cursor: pointer;
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      color: var(--a2ui-label);
      transition: color var(--a2ui-motion-duration-short) var(--a2ui-motion-easing-standard),
                  border-color var(--a2ui-motion-duration-short) var(--a2ui-motion-easing-standard);
      margin-bottom: -1px;
    }
    .a2ui-tabs__tab:focus-visible, .a2ui-tabs__panel:focus-visible {
      outline: var(--a2ui-focus-ring-width) solid var(--a2ui-focus-ring-color);
      outline-offset: -2px;
    }
    .a2ui-tabs__tab:hover { color: var(--a2ui-on-surface); }
    .a2ui-tabs__tab--active {
      border-bottom-color: var(--a2ui-primary);
      color: var(--a2ui-on-surface);
    }
    .a2ui-tabs__panel { padding-top: var(--a2ui-spacing-3); }
  }
  `],
})
export class A2uiTabsComponent implements OnChanges {
  /** Resolved tab titles from tabs[*].title — produced by surface-to-spec. */
  readonly tabTitles = input<string[]>([]);
  /** 1.0: each child key corresponds to a tab's child (childKeys[i] ↔ tabTitles[i]). */
  readonly childKeys = input<string[]>([]);
  readonly spec = input.required<Spec>();
  // Framework inputs required by the render harness.
  readonly bindings = input<Record<string, string>>({});
  readonly emit = input<(event: string) => void>(() => { /* noop */ });
  readonly loading = input<boolean>(false);

  private static nextId = 0;
  protected readonly prefix = 'a2ui-tabs-' + ++A2uiTabsComponent.nextId;
  protected readonly activeIndex = signal(0);
  protected readonly visibleTitles = computed(() => this.tabTitles().slice(0, this.childKeys().length));
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  ngOnChanges(): void {
    if (this.activeIndex() < this.visibleTitles().length) return;
    // Move focus before Angular removes the selected button from the DOM.
    const list = this.list()?.nativeElement;
    if (list?.querySelector('[role="tab"][aria-selected="true"]:focus')) {
      list.querySelector<HTMLButtonElement>('[role="tab"]')?.focus();
    }
    this.activeIndex.set(0);
  }

  protected readonly activeChildKey = computed(() => {
    const idx = this.activeIndex();
    const keys = this.childKeys();
    return idx >= 0 && idx < keys.length ? keys[idx] : null;
  });

  protected move(event: KeyboardEvent, list: HTMLElement): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const tabs = list.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    const count = tabs.length;
    if (!count) return;
    let index: number;
    switch (event.key) {
      case 'Home': index = 0; break;
      case 'End': index = count - 1; break;
      case 'ArrowRight':
      case 'ArrowLeft': {
        const rtl = getComputedStyle(list).direction === 'rtl';
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        index = (this.activeIndex() + count + step) % count;
        break;
      }
      default: return;
    }
    event.preventDefault();
    this.selectTab(index);
    tabs[index].focus();
  }

  selectTab(index: number): void {
    this.activeIndex.set(index);
  }
}
