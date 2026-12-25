/** Leave IME confirmation and cancellation to the input method. */
export function inlineEditAction(event: KeyboardEvent): 'commit' | 'cancel' | undefined {
  if (event.key !== 'Enter' && event.key !== 'Escape') return undefined;
  event.stopPropagation();
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return undefined;
  event.preventDefault();
  return event.key === 'Enter' ? 'commit' : 'cancel';
}
