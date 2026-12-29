export const libraryMarks = {
  a2ui: '/logos/providers/google.svg',
  'answer-ui': '/brand/logo-180.png',
  render: '/logos/surface/vercel.svg',
} as const;

export type LibraryId = keyof typeof libraryMarks;
