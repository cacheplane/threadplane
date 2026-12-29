/** Renderer input for one literal declaration during streaming. */
export type EarlyControl =
  | { type: 'slider'; label: string; value: number; min: number; max: number }
  | { type: 'toggle'; label: string; value: 0 | 1 }
  | { type: 'select'; label: string; value: number; options: string[] };

/** A trusted compiler revision. The source is executable only inside the guest. */
export type Program = { revision: number; source: string } & (
  | {
      kind: 'init';
      selective: true;
      hooks?: true;
      atoms?: true;
      early?: true | EarlyControl;
      continuation?: never;
    }
  | {
      kind: 'append';
      selective?: never;
      early?: EarlyControl;
      continuation?: string;
      controlCount?: number;
    }
);

/** Compiles one streaming Answer UI block into successive program revisions. */
export interface Compiler {
  /** Supply successive text deltas from one explicitly designated UI region. */
  push(chunk: string): void;
  /** Require a closed nonempty stack. A compiler is single-use. */
  finish(): void;
}
