export function a2uiActionLabel(content: string): string | null {
  if (typeof content !== 'string' || content.length === 0) return null;
  const trimmed = content.trimStart();
  if (!trimmed.startsWith('{')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const version = parsed['version'];
  if (version !== '1.0') return null;
  const action = parsed['action'];
  if (!isRecord(action)) return null;
  const name = action['name'];
  if (typeof name !== 'string' || name.length === 0) return null;

  const authoredLabel = action['userMessage'];
  if (typeof authoredLabel === 'string' && authoredLabel.length > 0) {
    return authoredLabel;
  }

  // Fallback: humanize the camelCase action name.
  return humanizeCamelCase(name);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

/** "bookingSubmit" → "Booking submit". "addToCart" → "Add to cart". */
function humanizeCamelCase(name: string): string {
  const spaced = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
  const lower = spaced.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}
