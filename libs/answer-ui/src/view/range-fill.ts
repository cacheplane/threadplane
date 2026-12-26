/** Tell the style sheet how much of a range input is filled. */
export function fillRange(input: HTMLInputElement) {
  const [low, high, value] = [input.min, input.max, input.value].map(Number);
  const part = high > low ? (value - low) / (high - low) : 0;
  input.style.setProperty('--filled', String(Math.min(1, Math.max(0, part))));
}

/**
 * Show the value of a range. The style sheet fits its size to the length of
 * the text, so that a longer value takes no more room than a short one. A
 * letter of a script such as Chinese is about as wide as two others.
 */
export function showValue(output: HTMLOutputElement, text: string) {
  let shown = output.querySelector('span');
  if (!shown) {
    shown = output.ownerDocument.createElement('span');
    output.append(shown);
  }
  shown.textContent = text;
  const { length } = text.replace(/[\u2e80-\uffff]/g, 'xx');
  output.style.setProperty('--length', String(Math.max(1, length)));
}
