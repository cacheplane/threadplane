import {
  ChangeDetectionStrategy,
  Component,
  computed,
  linkedSignal,
} from '@angular/core';
import { RenderElementComponent } from '@threadplane/angular/render';
import { MarkdownComponent } from '@threadplane/angular/markdown';
import { createA2uiTextSnapshot } from '@threadplane/content/markdown';
import { FoundationView, commonStyles, Glyph, size, records } from './shared';

@Component({
  selector: 'a2ui-foundation-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [commonStyles],
  template: `<span
    [attr.role]="label() ? 'img' : null"
    [attr.aria-label]="label() || null"
    [attr.aria-description]="description()"
    [style.color]="color('iconColor')"
  >
    <a2ui-foundation-glyph
      [name]="prop('icon')"
      [style.font-size.px]="pixels()"
    />
  </span>`,
})
export class Icon extends FoundationView {
  readonly pixels = computed(() =>
    size(this.prop('size'), [16, 18, 24, 36, 48])
  );
}

@Component({
  selector: 'a2ui-foundation-image',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      img {
        display: block;
        max-width: 100%;
        height: auto;
        object-fit: contain;
      }
    }
    `,
  ],
  template: `@if(url(); as source) {
    <img
      #image
      [src]="source"
      [alt]="
        accessibility().hidden ? '' : label() || text('altText') || 'Image'
      "
      [attr.aria-description]="description()"
      [style.border-radius]="shape()"
      [style.width.px]="width()"
      [style.max-height.px]="pixels()"
      (load)="measure(image)"
    />
    }`,
})
export class ImageView extends FoundationView {
  readonly url = computed(() => this.media(this.prop('url')));
  readonly pixels = computed(() =>
    this.text('size') ? size(this.prop('size'), [40, 80, 160, 320, 480]) : null
  );
  private readonly ratio = linkedSignal({
    source: this.url,
    computation: () => 1,
  });
  readonly width = computed(() => {
    const edge = this.pixels();
    return edge === null ? null : edge * Math.min(1, this.ratio());
  });
  measure(image: HTMLImageElement) {
    if (image.naturalWidth && image.naturalHeight)
      this.ratio.set(image.naturalWidth / image.naturalHeight);
  }
}

@Component({
  selector: 'a2ui-foundation-text',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkdownComponent],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      threadplane-markdown {
        --tplane-chat-font-size: 1em;
        --tplane-chat-line-height: var(--a2ui-typography-body-line-height);
        --tplane-chat-text: currentColor;
      }
      .text {
        white-space: pre-line;
      }
      [data-style='sys-typescale-headline'] {
        font-size: var(--a2ui-typography-h2-size);
        font-weight: var(--a2ui-typography-h2-weight);
        line-height: var(--a2ui-typography-h2-line-height);
      }
      [data-style='sys-typescale-title'] {
        font-size: var(--a2ui-typography-h4-size);
        font-weight: var(--a2ui-typography-h4-weight);
        line-height: var(--a2ui-typography-h4-line-height);
      }
      [data-style='sys-typescale-label'] {
        font-size: var(--a2ui-typography-label-size);
        font-weight: var(--a2ui-typography-label-weight);
      }
      [data-style='sys-typescale-caption'] {
        color: var(--a2ui-caption);
        font-size: var(--a2ui-typography-caption-size);
      }
    }
    `,
  ],
  template: `<div
    [style.color]="color('textColor')"
    [attr.data-style]="text('textStyle')"
    [attr.role]="level() ? 'heading' : null"
    [attr.aria-level]="level()"
    [attr.aria-label]="label() || null"
  >
    @if(snapshot(); as markdown){<threadplane-markdown [snapshot]="markdown" />}
    @else {<span class="text">{{ text('text') }}</span
    >}
  </div>`,
})
export class TextView extends FoundationView {
  readonly level = computed(() =>
    this.text('textStyle') === 'sys-typescale-headline'
      ? 2
      : this.text('textStyle') === 'sys-typescale-title'
      ? 3
      : null
  );
  readonly snapshot = computed(() => {
    const value = this.text('text');
    return /[\r\n*_\x60[~]|^\s*(?:#{1,6}|>|[-+]|\d+[.)])\s/.test(value)
      ? createA2uiTextSnapshot(value)
      : null;
  });
}

@Component({
  selector: 'a2ui-foundation-divider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      :host {
        height: 100%;
      }
      div {
        background-color: var(--a2ui-outline);
        height: 1px;
      }
      .inset {
        margin-inline-start: var(--a2ui-spacing-4);
      }
      .middle {
        margin-inline: var(--a2ui-spacing-4);
      }
      .vertical {
        height: 100%;
        min-height: 1.5rem;
        width: 1px;
        writing-mode: vertical-rl;
      }
      .vertical.middle {
        height: calc(100% - var(--a2ui-spacing-4) * 2);
      }
      .vertical.inset {
        height: calc(100% - var(--a2ui-spacing-4));
      }
    }
    `,
  ],
  template: `<div
    role="separator"
    [attr.aria-orientation]="flag('vertical') ? 'vertical' : 'horizontal'"
    [class.vertical]="flag('vertical')"
    [class.inset]="variant() === 'inset'"
    [class.middle]="variant() === 'middle-inset'"
    [style.background-color]="color('dividerColor')"
  ></div>`,
})
export class Divider extends FoundationView {}

@Component({
  selector: 'a2ui-foundation-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RenderElementComponent, Glyph],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      .anchor {
        position: relative;
        display: flex;
        width: fit-content;
        gap: var(--a2ui-spacing-1);
        align-items: center;
      }
      .badge {
        display: inline-flex;
        align-items: center;
        gap: var(--a2ui-spacing-1);
        border-radius: 999px;
        color: var(--a2ui-danger-foreground, #fff);
        background-color: var(--a2ui-danger, #b91c1c);
        font-size: var(--a2ui-typography-caption-size);
        justify-content: center;
        min-width: 1.5em;
        padding-inline: var(--a2ui-spacing-1);
        box-sizing: border-box;
        font-weight: 600;
      }
      .label {
        color: var(--a2ui-on-surface);
        background-color: var(--a2ui-surface-variant);
        border-radius: var(--a2ui-shape-small);
        padding: 2px 6px;
      }
      .dot {
        min-width: 0;
        width: 8px;
        height: 8px;
        padding: 0;
      }
      .overlay {
        position: absolute;
        inset-block-start: -0.25em;
        inset-inline-start: 75%;
        pointer-events: none;
      }
    }
    `,
  ],
  template: ` <span class="anchor">
    @for(child of node().slots['child'];track child.key){
    <render-element [elementKey]="child.key" [spec]="spec()" />
    }
    <span
      class="badge"
      [class.overlay]="overlay()"
      [class.dot]="variant() === 'small'"
      [class.label]="variant() === 'label'"
      [style.background-color]="background()"
      [style.color]="foreground()"
      role="status"
      [attr.aria-label]="label() || null"
    >
      @if(variant()==='label'){<a2ui-foundation-glyph [name]="prop('icon')" />}
      {{ caption() }}
    </span>
  </span>`,
})
export class Badge extends FoundationView {
  readonly overlay = computed(
    () =>
      this.variant() !== 'label' &&
      ['Icon', 'IconButton'].includes(this.node().children[0]?.type)
  );
  readonly caption = computed(() => {
    const value = this.text('text');
    if (this.variant() === 'small') return '';
    if (this.variant() === 'label') return value;
    return Number(value) > 999
      ? '999+'
      : Array.from(value).slice(0, 4).join('');
  });
}

@Component({
  selector: 'a2ui-foundation-banner',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      aside {
        display: flex;
        align-items: flex-start;
        gap: var(--a2ui-spacing-3);
        padding: var(--a2ui-spacing-3);
        border-radius: var(--a2ui-shape-medium);
        background-color: var(--a2ui-surface-variant);
      }
      img {
        width: 40px;
        height: 40px;
        object-fit: cover;
        border-radius: var(--a2ui-shape-small);
      }
      div {
        flex: 1;
      }
      strong {
        display: block;
      }
      button {
        font-weight: 600;
        min-height: 36px;
        padding: var(--a2ui-spacing-1) var(--a2ui-spacing-2);
      }
      div button {
        text-decoration: underline;
        text-underline-offset: 3px;
      }
    }
    `,
  ],
  template: `@if(!dismissed()){
    <aside
      [style.background-color]="background()"
      [style.color]="foreground()"
      [style.border-radius]="shape()"
      [attr.aria-label]="label() || null"
    >
      @if(media(prop('image'));as image){<img [src]="image" alt="" />} @else
      {<a2ui-foundation-glyph [name]="prop('icon')" />}
      <div>
        @if(text('title')){<strong>{{ text('title') }}</strong
        >}
        {{ text('text') }}
        <div>
          @for(action of actions();track $index){
          <button
            type="button"
            [disabled]="!node().hasAction('actions', $index)"
            (click)="node().press($event, 'actions', $index)"
          >
            {{ action.label }}
          </button>
          }
        </div>
      </div>
      @if(flag('closeButton')){<button
        type="button"
        aria-label="Close"
        (click)="dismiss()"
      >
        <a2ui-foundation-glyph name="sys-icon-close" /></button
      >}
    </aside>
    }`,
})
export class Banner extends FoundationView {
  readonly actions = computed(() =>
    records<{ label: string }>(this.prop('actions'))
  );
  readonly dismissed = linkedSignal({
    source: computed(() => this.text('title') + '\n' + this.text('text')),
    computation: () => false,
  });
  dismiss() {
    if (this.node().canEdit('visible')) this.node().write('visible', false);
    else this.dismissed.set(true);
  }
}

@Component({
  selector: 'a2ui-foundation-progress',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      [role='progressbar'] {
        overflow: hidden;
        border-radius: 999px;
        background-color: var(--a2ui-outline);
        height: var(--a2ui-progress-height, 4px);
      }
      .bar {
        background-color: currentColor;
        height: 100%;
      }
      .circle[role='progressbar'] {
        margin-inline: auto;
        width: 40px;
        height: 40px;
        background: none;
      }
      svg {
        transform: rotate(-90deg);
      }
      .busy svg {
        animation: spin 1s linear infinite;
      }
      .busy .bar {
        animation: travel 1.2s ease-in-out infinite alternate;
      }
      @keyframes spin {
        to {
          transform: rotate(270deg);
        }
      }
      @keyframes travel {
        to {
          margin-inline-start: 65%;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .busy svg,
        .busy .bar {
          animation: none;
        }
      }
    }
    `,
  ],
  template: `<div
    role="progressbar"
    [attr.aria-label]="label() || 'Progress'"
    [attr.aria-description]="description()"
    [attr.aria-busy]="busy()"
    aria-valuemin="0"
    aria-valuemax="100"
    [attr.aria-valuenow]="busy() ? null : value()"
    [class.circle]="variant() === 'circular'"
    [class.busy]="busy()"
    [style.color]="color('indicatorColor') || 'var(--a2ui-primary)'"
  >
    @if(variant()==='circular'){
    <svg viewBox="0 0 40 40" fill="none" stroke-width="4" aria-hidden="true">
      <circle cx="20" cy="20" r="17" stroke="var(--a2ui-outline)" />
      <circle
        cx="20"
        cy="20"
        r="17"
        stroke="currentColor"
        pathLength="100"
        [attr.stroke-dasharray]="(busy() ? 25 : value()) + ' 100'"
      />
    </svg>
    }@else {
    <div class="bar" [style.width.%]="busy() ? 35 : value()"></div>
    }
  </div>`,
})
export class ProgressIndicator extends FoundationView {
  readonly busy = computed(() => this.text('behavior') === 'indeterminate');
  readonly value = computed(() =>
    Math.max(0, Math.min(100, this.number('value', 0)))
  );
}
