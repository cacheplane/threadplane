/** Allow web resources and local relative assets, never executable or opaque schemes. */
export function safeMediaUrl(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Array.from(value).some((char) => char.charCodeAt(0) < 32 || char === '\\')
  )
    return undefined;
  const url = value.trim();
  if (
    url.startsWith('//') ||
    (/^[a-z][a-z\d+.-]*:/i.test(url) && !/^https?:\/\//i.test(url))
  )
    return undefined;
  return url;
}
