import { FIELD_REPORT } from './field-report';
import downloads from './whitepaper-downloads.json';

/** Stable URLs; public titles and download names describe the current edition. */
export const WHITEPAPERS = {
  overview: {
    title: FIELD_REPORT.title,
    subtitle: FIELD_REPORT.subtitle,
    ...downloads.overview,
    html: 'whitepaper-preview.html',
  },
  angular: {
    title: 'Connecting Agents to Applications',
    subtitle: 'Ownership, protocols and recovery across Angular and React.',
    ...downloads.angular,
    html: 'whitepapers/angular-preview.html',
  },
  render: {
    title: 'Generative Interfaces',
    subtitle:
      'Let agents describe the interface. Keep your application in control.',
    ...downloads.render,
    html: 'whitepapers/render-preview.html',
  },
  chat: {
    title: 'Designing Agent Experiences',
    subtitle: 'Help people understand, control and recover agent work.',
    ...downloads.chat,
    html: 'whitepapers/chat-preview.html',
  },
} as const;
