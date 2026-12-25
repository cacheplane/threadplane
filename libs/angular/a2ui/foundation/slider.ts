import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { commonStyles, FoundationView, Glyph, size } from './shared';

@Component({
  selector: 'a2ui-foundation-slider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Glyph],
  styles: [
    commonStyles,
    `
    @layer tplane-a2ui {
      .a2ui-foundation-range {
        font-variant-numeric: tabular-nums;
      }
      .header,
      .limits,
      .control {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--a2ui-spacing-2);
      }
      .header {
        font-weight: 600;
        flex-wrap: wrap;
      }
      .limits {
        font-size: var(--a2ui-typography-caption-size);
        color: var(--a2ui-on-surface-variant);
      }
      .control {
        margin-block: var(--a2ui-spacing-1);
        min-height: 28px;
      }
      .a2ui-foundation-track {
        position: relative;
        height: var(--track-size);
        flex: 1;
        margin-inline: 10px;
        border-radius: 999px;
        background: linear-gradient(
          to right,
          var(--a2ui-outline) var(--start),
          var(--accent) var(--start) var(--end),
          var(--a2ui-outline) var(--end)
        );
      }
      .a2ui-foundation-track:dir(rtl) {
        transform: scaleX(-1);
      }
      .a2ui-foundation-track:dir(rtl) input {
        transform: scaleX(-1);
      }
      .vertical {
        flex-direction: column-reverse;
        min-height: 200px;
      }
      .vertical .a2ui-foundation-track {
        transform: none;
        width: var(--track-size);
        margin: 10px 0;
        background: linear-gradient(
          to top,
          var(--a2ui-outline) var(--start),
          var(--accent) var(--start) var(--end),
          var(--a2ui-outline) var(--end)
        );
      }
      .a2ui-foundation-track input {
        position: absolute;
        appearance: none;
        max-inline-size: none;
        background: transparent;
        margin: 0;
        top: 50%;
        left: -10px;
        translate: 0 -50%;
        width: calc(100% + 20px);
        height: 28px;
        cursor: pointer;
      }
      input:focus-visible::-webkit-slider-thumb {
        outline: 2px solid var(--a2ui-focus-ring-color, var(--accent));
        outline-offset: 2px;
      }
      input:focus-visible::-moz-range-thumb {
        outline: 2px solid var(--a2ui-focus-ring-color, var(--accent));
        outline-offset: 2px;
      }
      .range input {
        pointer-events: none;
      }
      .a2ui-foundation-track input:focus-visible {
        z-index: 1;
        outline: none;
      }
      .vertical .a2ui-foundation-track input {
        writing-mode: vertical-lr;
        direction: rtl;
        transform: none;
        top: -10px;
        left: 50%;
        translate: -50% 0;
        height: calc(100% + 20px);
        width: 28px;
      }
      .discrete::before {
        content: '';
        position: absolute;
        inset: 0;
        background: radial-gradient(
            circle closest-side,
            var(--a2ui-on-surface-variant) 45%,
            transparent 50%
          )
          center / var(--stop) 100%;
      }
      .vertical .discrete::before {
        background-size: 100% var(--stop);
      }
      input::-webkit-slider-thumb {
        box-sizing: border-box;
        appearance: none;
        border: 2px solid var(--accent);
        background: var(--a2ui-surface);
        box-shadow: var(--a2ui-elevation-1);
        border-radius: 50%;
        width: 20px;
        height: 20px;
        pointer-events: auto;
        cursor: grab;
      }
      input::-moz-range-thumb {
        box-sizing: border-box;
        border: 2px solid var(--accent);
        background: var(--a2ui-surface);
        box-shadow: var(--a2ui-elevation-1);
        border-radius: 50%;
        width: 20px;
        height: 20px;
        pointer-events: auto;
        cursor: grab;
      }
      @media (forced-colors: active) {
        .control .a2ui-foundation-track {
          background: CanvasText;
        }
      }
    }
    `,
  ],
  template: `
    <div
      class="a2ui-foundation-range"
      [style.--accent]="color('activeTrackColor') || 'var(--a2ui-primary)'"
    >
      <div class="header">
        {{ name() }}<span>{{ start() }}@if(range()){ – {{ end() }}}</span>
      </div>
      <div class="control" [class.vertical]="vertical()">
        <a2ui-foundation-glyph [name]="prop('leadingIcon')" />{{
          text('leadingText')
        }}
        <div
          class="a2ui-foundation-track"
          [class.range]="range()"
          [class.discrete]="variant() === 'discrete'"
          [style.--start]="trackStart()"
          [style.--end]="trackEnd()"
          [style.--track-size]="thickness()"
          [style.--stop]="stop()"
        >
          @for(field of fields();track field){
          <input
            #thumb
            type="range"
            [min]="min()"
            [max]="max()"
            [step]="step()"
            [value]="field === 'value' ? start() : end()"
            [attr.aria-label]="
              range()
                ? (field === 'value' ? 'Minimum ' : 'Maximum ') + suffix()
                : name()
            "
            [attr.aria-orientation]="vertical() ? 'vertical' : 'horizontal'"
            [attr.aria-description]="description()"
            [attr.aria-invalid]="error() ? true : null"
            [disabled]="!node().canEdit(field)"
            (input)="change($event, field, thumb)"
          />
          }
        </div>
        {{ text('trailingText')
        }}<a2ui-foundation-glyph [name]="prop('trailingIcon')" />
      </div>
      <div class="limits">
        {{ min() }} <span>{{ max() }}</span>
      </div>
      @if(error()){<span role="alert">{{ error() }}</span
      >}
    </div>
  `,
})
export class Slider extends FoundationView {
  readonly name = computed(() => this.label() || 'Value');
  readonly suffix = computed(
    () => this.name()[0].toLowerCase() + this.name().slice(1)
  );
  readonly vertical = computed(() => this.text('orientation') === 'vertical');
  readonly range = computed(() => this.variant() === 'range');
  readonly fields = computed(() =>
    this.range() ? ['value', 'endValue'] : ['value']
  );
  readonly min = computed(() => this.number('min', 0));
  readonly max = computed(() => Math.max(this.min(), this.number('max', 100)));
  readonly step = computed(() =>
    this.number('step', 1) > 0 ? this.number('step', 1) : 1
  );
  readonly start = computed(() => this.clamp(this.number('value', this.min())));
  readonly end = computed(() =>
    this.clamp(this.number('endValue', this.max()))
  );
  readonly baseline = computed(() =>
    this.variant() === 'centered' ? (this.min() + this.max()) / 2 : this.min()
  );
  readonly trackStart = computed(() =>
    this.position(
      this.range() ? this.start() : Math.min(this.start(), this.baseline())
    )
  );
  readonly trackEnd = computed(() =>
    this.position(
      this.range() ? this.end() : Math.max(this.start(), this.baseline())
    )
  );
  readonly stop = computed(() => this.position(this.min() + this.step()));
  readonly thickness = computed(
    () => size(this.text('size') || 'extra-small', [4, 6, 8, 12, 16]) + 'px'
  );
  private clamp(value: number) {
    return Math.max(this.min(), Math.min(this.max(), value));
  }
  private position(value: number) {
    return ((value - this.min()) / (this.max() - this.min() || 1)) * 100 + '%';
  }
  change(event: Event, field: string, thumb: HTMLInputElement) {
    if (this.range())
      thumb.valueAsNumber =
        field === 'value'
          ? Math.min(thumb.valueAsNumber, this.end())
          : Math.max(thumb.valueAsNumber, this.start());
    this.update(event, field, thumb.valueAsNumber);
  }
}
