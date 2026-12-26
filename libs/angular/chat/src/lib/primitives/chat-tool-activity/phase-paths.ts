/** Shared 16 × 16 status glyphs for activities and compact tool calls. */
export const phasePaths = {
  complete: 'M2.8 8.2 6.4 12 13.4 4.4',
  error: 'M8 4v5M8 12h.01',
  stopped: 'M5 5h6v6H5z',
  waiting: 'M6 4v8M10 4v8',
  pending: 'M8 2a6 6 0 1 0 0 12 6 6 0 1 0 0-12M8 4v4l3 1',
  unknown: 'M5 6a3 3 0 1 1 4 3l-1 1M8 13h.01',
} as const;
