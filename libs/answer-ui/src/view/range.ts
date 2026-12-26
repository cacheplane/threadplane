/**
 * What a range override receives, and all it receives: the data of one range
 * control and a callback for its value. It cannot reach guest functions or
 * application commands.
 */
export interface RangeControl {
  /** The accessible name. Give it to the control you render. */
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** The last value the guest acknowledged. */
  readonly value: number;
  /** The value as the reader should see it, such as "$6.40". */
  readonly display?: string;
  readonly disabled: boolean;
  /**
   * Send a value. It is clamped to the range and snapped to the step. The
   * callback does nothing once its control is replaced or disabled.
   */
  readonly change: (value: number) => void;
}
/** What a framework wrapper returns for one mounted range override. */
export interface RangeMount {
  /** The same control with new data. `change` keeps its identity. */
  update(control: RangeControl): void;
  destroy(): void;
}
/** Called once per range item, with the element to fill. */
export type MountRange = (slot: HTMLElement, control: RangeControl) => RangeMount;

/** One range item handed to a framework wrapper. */
export function createRangeSlot(slot: HTMLElement, mount: MountRange) {
  let live = true;
  let data: Omit<RangeControl, 'change'> | undefined;
  let send: (value: number) => void = () => undefined;
  let mounted: RangeMount | undefined;
  function change(value: number) {
    if (!live || !data || data.disabled || !Number.isFinite(value)) return;
    const { min, max, step } = data;
    const snapped = min + Math.round((value - min) / step) * step;
    send(Math.min(max, Math.max(min, snapped)));
  }
  return {
    update(
      next: Omit<RangeControl, 'change'>,
      receive: (value: number) => void
    ) {
      if (!live) return;
      data = next;
      send = receive;
      const control: RangeControl = Object.freeze({ ...next, change });
      if (mounted) mounted.update(control);
      else mounted = mount(slot, control);
    },
    destroy() {
      if (!live) return;
      live = false;
      mounted?.destroy();
    },
  };
}
export type RangeSlot = ReturnType<typeof createRangeSlot>;
