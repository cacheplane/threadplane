import type { AgentDecision } from '@threadplane/core';

/** Plain, app-owned JSON; no SDK objects or runtime capabilities. */
export type DebugValue =
  | null
  | boolean
  | number
  | string
  | readonly DebugValue[]
  | { readonly [key: string]: DebugValue };

/** Identifies an inspectable checkpoint row within a specific application context and page generation. */
export interface DebugSelection {
  readonly contextKey: string;
  readonly pageGeneration: number;
  readonly rowKey: string;
}

/** Refresh intent scoped to the current context; pageGeneration is null when no matching page is displayed. */
export interface DebugRefreshRequest {
  readonly contextKey: string;
  readonly pageGeneration: number | null;
}

/** Display metadata only. The app privately maps opaque row keys to reads.
 * The app supplies a bounded page (first slice: at most ten rows, as received).
 * Missing/duplicate identities remain visible with inspectable=false.
 */
export interface DebugCheckpointRow {
  readonly rowKey: string;
  readonly label: string;
  readonly createdAt?: string;
  readonly parentLabel?: string;
  readonly next?: readonly string[];
  readonly inspectable: boolean;
}

/** App-supplied checkpoint rows scoped to a context and generation, with a flag indicating omitted rows. */
export interface DebugCheckpointPage {
  readonly contextKey: string;
  readonly pageGeneration: number;
  readonly rows: readonly DebugCheckpointRow[];
  readonly truncated: boolean;
}

/** Unknown/unavailable must never become an observed empty object. */
export type DebugCurrentObservation = { readonly contextKey: string } & (
  | { readonly status: 'unknown' }
  | { readonly status: 'unavailable'; readonly message?: string }
  | { readonly status: 'ready'; readonly values: DebugValue }
);

/** App-owned checkpoint read state; every active result carries the selection that produced it. */
export type DebugInspection =
  | { readonly status: 'idle' }
  | { readonly status: 'loading'; readonly selection: DebugSelection }
  | {
      readonly status: 'ready';
      readonly selection: DebugSelection;
      readonly values: DebugValue;
    }
  | {
      readonly status: 'error';
      readonly selection: DebugSelection;
      readonly message: string;
    }
  | {
      readonly status: 'unavailable';
      readonly selection: DebugSelection;
      readonly message?: string;
    };

/** Passive view requests are synchronous notifications, never readers. The app
 * owns SDK calls, cancellation, stale-result checks and snapshot lifetimes.
 */
export interface ChatDebugProps {
  readonly contextKey: string;
  readonly current: DebugCurrentObservation;
  readonly checkpointPage?: DebugCheckpointPage;
  readonly selection?: DebugSelection;
  readonly inspection?: DebugInspection;
  readonly activity?: { readonly busy: boolean; readonly status?: string };
  readonly onInspect?: (selection: DebugSelection) => undefined;
  readonly onRefresh?: (request: DebugRefreshRequest) => undefined;
  /**
   * Adds a Replay button to each inspectable row. A notification like
   * `onInspect`: it carries the row's ownership token and starts nothing.
   */
  readonly onReplay?: (selection: DebugSelection) => undefined;
  /** Adds a Fork button to each inspectable row, in the same way. */
  readonly onFork?: (selection: DebugSelection) => undefined;
  /**
   * The snapshot's `decisions`: recorded model decisions, oldest first. The
   * Decisions tab appears when this is not `undefined`; an empty array shows
   * the tab with an empty-state message.
   */
  readonly decisions?: readonly AgentDecision[];
  readonly defaultOpen?: boolean;
  /** Where the panel docks until the user picks another edge. Defaults to `right`. */
  readonly defaultDock?: 'left' | 'right' | 'bottom';
  /** First tab in the strip, selected unless a saved preference exists. Defaults to `state`. */
  readonly defaultTab?: 'state' | 'timeline';
  /** Measured border box on the active edge. Zero releases the previous edge. */
  readonly onDockSizeChange?: (
    dock: 'left' | 'right' | 'bottom',
    pixels: number
  ) => void;
  /** Set false when the host reserves room for continued interaction beside the panel. */
  readonly closeOnOutsideClick?: boolean;
  /**
   * Makes the owner control visibility. While set, the panel shows exactly this
   * value and reports each request to open or close through `onOpenChange`.
   */
  readonly open?: boolean;
  /** Reports a request to open or close, from the launcher, Close button, Escape or an outside click. */
  readonly onOpenChange?: (open: boolean) => void;
  /** `none` omits the built-in launcher button, for an owner that supplies its own. */
  readonly launcher?: 'default' | 'none';
  readonly storageKey?: string;
  readonly className?: string;
}
