/**
 * The provider sessions whose backend sends its own DevTools reports. The
 * provider marks them and `useAgentDevtools`, in the `/debug` entry, reads the
 * marks: both import this one module, since the package is built file by file.
 */
const selfReporting = new WeakSet<object>();

/** @internal */
export function ɵmarkSelfReporting(source: object): void {
  selfReporting.add(source);
}

/** @internal */
export function ɵreportsItself(source: object): boolean {
  return selfReporting.has(source);
}
