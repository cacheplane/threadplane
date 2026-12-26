import type { Message } from '@threadplane/core';
import type { FakeMessageInput } from '@threadplane/core/testing';

/** One saved answer, as a server would store it. No model is called. */
export const answer = `A run of 40 copies costs $80 at $2 each. Move the control to try another run.

\`\`\`answer-ui-v1
function Answer() {
  const [copies, setCopies] = useState(40)
  return (
    <stack>
      <input type="range" label="Copies" min={10} max={100} step={10} value={copies} onChange={setCopies} />
      <metric label="Printing" value={"$" + copies * 2} />
    </stack>
  )
}
\`\`\`

Delivery is not included.
`;

/** The answer in the small pieces a model sends. */
export const pieces = answer.match(/[\s\S]{1,12}/g) ?? [];

const markdown = `## Paper sizes

A4 is the usual size. **Letter** is common in North America.

\`\`\`js
const sheets = copies * pages
\`\`\`
`;

const line = (message: object) =>
  JSON.stringify({ version: '1.0', ...message }) + '\n';
const a2ui =
  '---a2ui_JSON---\n' +
  line({
    createSurface: {
      surfaceId: 'guest',
      catalogId:
        'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json',
    },
  }) +
  line({
    updateComponents: {
      surfaceId: 'guest',
      components: [
        { id: 'root', component: 'Column', children: ['name', 'badge'] },
        {
          id: 'name',
          component: 'TextField',
          label: 'Guest name',
          value: { '@path': '/name' },
        },
        { id: 'badge', component: 'Text', text: { '@path': '/name' } },
      ],
    },
  }) +
  line({
    updateDataModel: { surfaceId: 'guest', path: '/name', value: 'Ada' },
  });

const spec = JSON.stringify({
  root: 'card',
  elements: {
    card: {
      type: 'Card',
      props: { title: 'Boarding at 09:40' },
      children: [],
    },
  },
});

const turn = (id: string, content: string): FakeMessageInput[] => [
  { id: 'ask-' + id, role: 'user', content: 'Show me ' + id },
  { id, role: 'assistant', content },
];

/** The conversations a page can open with, chosen by `?show=`. */
const conversations: Record<string, FakeMessageInput[]> = {
  saved: turn('saved', answer),
  markdown: turn('markdown', markdown),
  formats: [
    ...turn('markdown', markdown),
    ...turn('a2ui', a2ui),
    ...turn('spec', spec),
  ],
};

const query = new URLSearchParams(location.search);
export const messages = conversations[query.get('show') ?? ''] ?? [];
/** Whether to name the files that `answer-ui assets` copied, and use those. */
export const staged = query.get('runtime') === 'staged';
/** Whether to turn Answer UI off. */
export const off = query.get('answers') === 'off';
/**
 * The registration's own rule, for its three cases: none, one that refuses
 * every message, and one that takes them all. Every message comes from this
 * page's own scripted session.
 */
export const accepts: ((message: Message) => boolean) | undefined =
  query.get('accepts') === 'unset'
    ? undefined
    : (message) =>
        message.role === 'assistant' && query.get('accepts') !== 'none';
