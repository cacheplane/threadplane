import { createRoot } from 'react-dom/client';
import { answerUi } from '../../src/react-chat';
import { benchmark, host, labels, options } from './page';

const chat = answerUi({ options });
const root = createRoot(host());
benchmark(
  (turns) =>
    root.render(
      turns.map((turn) => (
        <article key={turn.id}>
          <p>{turn.prompt}</p>
          {turn.part && chat.render({ part: turn.part, message: turn, labels })}
        </article>
      ))
    ),
  () => root.unmount()
);
