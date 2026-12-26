/** True when focus fell to the page: its element left, and nothing else has it. */
export function focusLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || !active.isConnected;
}
