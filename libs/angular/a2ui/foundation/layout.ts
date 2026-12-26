import { Component, ChangeDetectionStrategy, computed } from '@angular/core';
import { RenderElementComponent } from '@threadplane/angular/render';
import { commonStyles, FoundationView, size } from './shared';

const flowStyles = `
@layer tplane-a2ui {
  .flow { display:flex; flex-direction:column; min-width:0; }
  .flow > render-element { display:block; min-width:0 }
}
`;
abstract class Container extends FoundationView {
  readonly padding = computed(
    () =>
      this.text('padding') || (this.node().type === 'Card' ? 'compact' : 'none')
  );
  readonly inset = computed(() =>
    this.padding() === 'roomy'
      ? 'var(--a2ui-spacing-5)'
      : this.padding() === 'compact'
      ? 'var(--a2ui-spacing-3)'
      : '0'
  );
  readonly gap = computed(() => {
    const token =
      this.text('spacing') ||
      (this.node().type === 'Row' ? 'extra-small' : 'small');
    const index = [
      'none',
      'extra-extra-small',
      'extra-small',
      'small',
      'medium',
      'large',
      'extra-large',
      'extra-extra-large',
    ].indexOf(token);
    return index > 0 ? 'var(--a2ui-spacing-' + index + ')' : '0';
  });
  readonly children = computed(() =>
    this.node().children.filter(
      (child) => child.occupiesLayout && child.props['visible'] !== false
    )
  );
}

@Component({
  selector: 'a2ui-foundation-flow',
  standalone: true,
  imports: [RenderElementComponent],
  host: {
    '[style.container-type]': "overflow() === 'stack' ? 'inline-size' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    flowStyles,
    `
    @layer tplane-a2ui {
      .row {
        flex-direction: row;
      }
      .wrap {
        flex-wrap: wrap;
      }
      .scroll {
        overflow-x: auto;
      }
      .scroll > render-element {
        flex-shrink: 0;
      }
      @container (max-width: 28rem) {
        .stack {
          flex-direction: column;
        }
      }
      .connected {
        gap: 2px;
      }
      .connected > render-element {
        --connected-padding: var(--a2ui-spacing-3);
        --button-shape: var(--a2ui-shape-extra-small);
      }
      .connected > render-element:focus-within {
        z-index: 1;
      }
      .connected > render-element:first-child {
        --button-start: 999px;
      }
      .connected > render-element:last-child {
        --button-end: 999px;
      }
    }
    `,
  ],
  template: `
    <div
      class="flow"
      [class.row]="row()"
      [class.wrap]="overflow() === 'wrap'"
      [class.stack]="overflow() === 'stack'"
      [class.scroll]="overflow() === 'scroll'"
      [class.connected]="connected()"
      [style.gap]="connected() ? null : gap()"
      [style.padding]="inset()"
      [style.align-items]="text('align') || 'stretch'"
      [style.justify-content]="justify()"
      [style.--group-size]="groupSize()"
      [attr.role]="group() || label() ? 'group' : null"
      [attr.aria-label]="label() || null"
      [attr.aria-description]="description()"
    >
      @for(child of children(); track child.key){
      <render-element
        [elementKey]="child.key"
        [spec]="spec()"
        [style.flex]="child.props['weight']"
      />
      }
    </div>
  `,
})
export class Flow extends Container {
  readonly row = computed(() => this.node().type !== 'Column');
  readonly group = computed(() => this.node().type === 'ButtonGroup');
  readonly connected = computed(
    () => this.group() && this.variant() === 'connected'
  );
  readonly groupSize = computed(() =>
    this.group() ? size(this.prop('size'), [28, 34, 40, 48, 56]) + 'px' : null
  );
  readonly overflow = computed(
    () => this.text('overflow') || (this.group() ? 'wrap' : 'none')
  );
  readonly justify = computed(
    () =>
      this.text('justify').replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()) ||
      'start'
  );
}

@Component({
  selector: 'a2ui-foundation-card',
  standalone: true,
  imports: [RenderElementComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    commonStyles,
    flowStyles,
    `
    @layer tplane-a2ui {
      .flow {
        position: relative;
        background: var(--a2ui-card-bg);
        border-radius: var(--a2ui-shape-large);
        box-shadow: var(--a2ui-elevation-1);
      }
      .outlined {
        border: 1px solid var(--a2ui-outline);
        box-shadow: none;
      }
      .filled {
        background: var(--a2ui-surface-variant);
        box-shadow: none;
      }
      button {
        position: absolute;
        inset: 0;
        border-radius: inherit;
        width: 100%;
        height: 100%;
      }
      /* Keep the action clickable through static content while nested
         controls receive their own pointer events. */
      button ~ render-element:has(button, input, textarea, select, a, [tabindex]) {
        position: relative;
      }
      header {
        display: grid;
      }
    }
    `,
  ],
  template: `
    <div
      class="flow"
      [class.outlined]="variant() === 'outlined'"
      [class.filled]="variant() === 'filled'"
      [style.padding]="inset()"
      [style.gap]="gap()"
      [style.border-radius]="shape()"
      [style.background-color]="background()"
      [style.color]="foreground()"
    >
      @if(text('title') || text('subtitle')){
      <header>
        <strong>{{ text('title') }}</strong
        ><small>{{ text('subtitle') }}</small>
      </header>
      } @if(node().hasAction()){
      <button
        type="button"
        [attr.aria-label]="label() || text('title') || 'Open card'"
        [attr.aria-description]="description()"
        [disabled]="node().disabled"
        (click)="node().press($event)"
      ></button>
      } @for(child of children(); track child.key){
      <render-element
        [elementKey]="child.key"
        [spec]="spec()"
        [style.flex]="child.props['weight']"
      />
      }
    </div>
  `,
})
export class Card extends Container {}
