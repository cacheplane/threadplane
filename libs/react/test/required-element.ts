/** Keep test failures at the lookup when a required DOM node is missing. */
export function requiredElement<T extends Element>(element: T | null): T {
  if (element === null) throw new Error('Expected a matching DOM element');
  return element;
}
