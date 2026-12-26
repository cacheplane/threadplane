// A chat with one restored block, with every file the block needs in its own
// request. `failures.ts` takes them away.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { answerUi } from '../src/react-chat';
import type { AnswerUiPart } from '../src/part-feed';

const { render } = answerUi({ accepts: () => true });
// The second one compiles, and stops when it runs.
const value = location.hash === '#stops' ? '[n].filter((x) => x > 5)[0].size' : 'n';
const part: AnswerUiPart = {
  type: 'answer-ui',
  key: '0:0',
  index: 0,
  position: 0,
  epoch: 0,
  phase: 'complete',
  source:
    'function Answer() {\n  const [n, setN] = useState(2)\n  return (\n    <stack>\n      <input label="Count" type="range" min={0} max={10} value={n} onChange={setN} />\n      <text>{"at " + ' +
    value +
    ' * 3}</text>\n    </stack>\n  )\n}',
};
const root = document.createElement('main');
document.body.append(root);
createRoot(root).render(
  createElement(
    'div',
    null,
    render({
      part,
      message: { id: 'a' },
      labels: { incomplete: 'Unfinished', unavailable: 'Broken', retry: 'Retry' },
    })
  )
);
