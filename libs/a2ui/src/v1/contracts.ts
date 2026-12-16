import type { Json, Model } from './protocol.js';
/** Declares a trusted catalog function, permitted callers, and host checks for its arguments and result. */
export interface FunctionContract {
  readonly catalogId: string;
  readonly name: string;
  readonly requiresUserActivation?: boolean;
  readonly allowedCallers?: 'agentOnly' | 'rendererOnly' | 'rendererOrAgent';
  acceptArgs(args: Model): boolean;
  acceptResult(value: Json): boolean;
}
/** Implements a local function that an authorized agent may call. The host validates inputs and results before delivery. */
export interface RendererFunction extends FunctionContract {
  run(args: Model): Json | Promise<Json>;
}
/** Configures allowed agent and renderer calls for one session. Calls time out after 30 seconds by default. */
export interface RpcOptions {
  readonly rendererFunctions?: readonly RendererFunction[];
  readonly agentFunctions?: readonly FunctionContract[];
  readonly timeoutMs?: number;
}
/** A resolved view of one component instance. Use its key for rendering, edit for bound inputs and press for actions. */
export interface A2uiNode {
  readonly state: 'resolved' | 'pending' | 'unknown-type' | 'cyclic';
  readonly occupiesLayout: boolean;
  readonly catalogId?: string;
  readonly metadata?: Model;
  readonly key: string;
  readonly id: string;
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly A2uiNode[];
  readonly accessibility: {
    label?: string;
    description?: string;
    hidden?: boolean;
    live?: 'polite' | 'assertive' | 'off';
  };
  readonly errors: readonly string[];
  readonly disabled: boolean;
  readonly editable: boolean;
  edit(value: Json): void;
  press(): Promise<void>;
}
