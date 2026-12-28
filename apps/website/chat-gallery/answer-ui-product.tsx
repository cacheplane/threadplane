import { useState } from 'react';
import {
  AnswerUiBlock,
  AnswerUiView,
  useAnswerUiPart,
  type RangeControl,
  type AnswerUiPart,
} from '@threadplane/answer-ui/react';
import {
  product,
  Hero,
  Pair,
  Feature,
  Examples,
  Example,
  Gallery,
  Switch,
  Code,
  format,
  FrameworkSwitch,
  useFramework,
} from '../galleries/product';
import { answers } from './answer-examples';
import { primitives } from './primitives';
import area from './answer-area.txt';
import pancakes from './answer-pancakes.txt';
import growth from './answer-growth.txt';

function part(source: string): AnswerUiPart {
  return {
    type: 'answer-ui',
    key: '0:0',
    index: 0,
    position: 0,
    epoch: 0,
    phase: 'complete',
    source,
  };
}
const markdown = (source: string) =>
  '```answer-ui-v1\n' + source.trim() + '\n```';

function Answer({ source }: { source: string }) {
  return <AnswerUiBlock part={part(source)} />;
}

const demos = [
  answers.savings,
  answers.chart,
  answers.compass,
  answers.sequence,
];
function display(source: string) {
  return (
    <Pair sources={{ Markdown: markdown(source) }}>
      <div className="pd-card">
        <Answer source={source} />
      </div>
    </Pair>
  );
}

const savings = part(answers.savings);
function Stepper({
  label,
  value,
  display,
  min,
  max,
  disabled,
  step,
  change,
}: RangeControl) {
  return (
    <div className="answer-stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button
        type="button"
        aria-label="Decrease deposit"
        disabled={disabled || value <= min}
        onClick={() => change(value - step)}
      >
        −
      </button>
      <output>{display ?? value}</output>
      <button
        type="button"
        aria-label="Increase deposit"
        disabled={disabled || value >= max}
        onClick={() => change(value + step)}
      >
        +
      </button>
    </div>
  );
}
const controls = { range: Stepper };
function Runtime() {
  const [control, select] = useState(0);
  const { frame, input, rejection, status, retry } = useAnswerUiPart(savings);
  const items =
    frame?.nodes.flatMap((node) => (node.type === 'view' ? node.items : [])) ??
    [];
  const deposit = items.find((item) => item.tag === 'input');
  const metric = items.find((item) => item.tag === 'metric');
  const edit = deposit?.value;
  return (
    <Feature title="What runs when I move the slider?">
      <div className="pd-cols">
        <div className="pd-view preview-frame pd-card">
          <Switch
            names={['Slider', 'Stepper']}
            index={control}
            onChange={select}
          />
          {status === 'error' ? (
            <button onClick={retry}>Retry calculation</button>
          ) : (
            <AnswerUiView
              frame={frame}
              input={input}
              rejection={rejection}
              components={control === 1 ? controls : undefined}
            />
          )}
        </div>
        <div className="pd-trace">
          <div>
            <b>Control</b>
            <code>{edit === undefined ? '…' : 'setMonthly(' + edit + ')'}</code>
          </div>
          <div>
            <b>QuickJS worker</b>
            <code>
              {edit === undefined
                ? '…'
                : 'Math.ceil((2500 - 650) / ' + edit + ')'}
            </code>
          </div>
          <div>
            <b>Validated frame</b>
            <code>
              {metric ? format({ tag: metric.tag, text: metric.text }) : '…'}
            </code>
          </div>
        </div>
      </div>
      <div className="answer-boundaries">
        <div>
          <h3>Your app</h3>
          <p>
            Swap the slider for a stepper. Both send a value through the same
            range binding. The answer keeps its state.
          </p>
        </div>
        <div>
          <h3>Inside the worker</h3>
          <p>
            Each block runs restricted JSX in its own QuickJS instance. The
            program can update local state. It has no DOM or network access.
          </p>
        </div>
        <div>
          <h3>Back in the UI</h3>
          <p>
            The host validates the frame before rendering it. Check the math
            separately. At $150 a month, the remaining $1,850 takes 13 deposits.
          </p>
        </div>
      </div>
    </Feature>
  );
}

const chat = {
  angular: `import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';

@Component({
  selector: 'app-conversation',
  imports: [ChatComponent],
  template: \`<chat [agent]="agent" />\`,
})
export class ConversationComponent {
  protected readonly agent = injectAgent();
}`,
  react: `import type { AgentSession } from '@threadplane/core';
import { Chat } from '@threadplane/react/chat';

export function Conversation(
  { session }: { session: AgentSession }
) {
  return <Chat session={session} />;
}`,
};
const compiler = `import {
  messageInstructions,
  compileMessage,
} from '@threadplane/answer-ui/compiler';

export const systemPrompt = messageInstructions();

export function validateReply(markdown: string) {
  compileMessage(markdown);
  return markdown;
}`;

function Integration() {
  const fw = useFramework();
  const path = '/docs/' + fw + '/render/guides/answer-ui';
  return (
    <section className="pd-wrap answer-integration">
      <div className="pd-line">
        <h2>From prompt to chat</h2>
        <FrameworkSwitch />
      </div>
      <div className="pd-cols">
        <div>
          <h3>Prompt the model</h3>
          <p>
            Include <code>messageInstructions()</code> in your system prompt.
            The model writes a top-level <code>answer-ui-v1</code> fence
            starting in column one. Everything around it stays Markdown.
          </p>
          <h3>Check the reply</h3>
          <p>
            Pass the complete message to <code>compileMessage()</code> before
            saving it. Invalid blocks throw. Plain Markdown passes through.
          </p>
          <h3>Render the message</h3>
          <p>
            Send the assistant’s Markdown through your existing agent session.
            Chat handles the block. For a custom view, use{' '}
            <code>
              {fw === 'angular' ? 'injectAnswerUiPart' : 'useAnswerUiPart'}
            </code>{' '}
            to read frames directly.
          </p>
          <a href={path + '#choose-a-level'}>Customize the renderer ↗</a>
        </div>
        <Code
          sources={{
            Server: compiler,
            [fw]: chat[fw],
            CLI: 'npx @threadplane/answer-ui instructions --message\nnpx @threadplane/answer-ui check-message reply.md',
          }}
        />
      </div>
    </section>
  );
}

function Page() {
  return (
    <>
      <Hero
        names={['Savings', 'Bar chart', 'Compass', 'Sequence']}
        framework={false}
      >
        {(i) => display(demos[i])}
      </Hero>
      <Runtime />
      <Examples title="Interactive answers">
        {[
          [
            'How much of a 32,000-token context window is left?',
            answers.context,
          ],
          ['Does sliding the top of a triangle change its area?', area],
          ['How much flour and how many eggs do we need?', pancakes],
          ['How does compounding frequency change the return?', growth],
        ].map(([title, source]) => (
          <Example key={title} title={title}>
            {display(source)}
          </Example>
        ))}
      </Examples>
      <Integration />
    </>
  );
}
const items = Object.entries(primitives).flatMap(([group, values]) =>
  Object.entries(values).map(([name, source]) => ({ group, name, source }))
);
product('answer-ui', Page, () => (
  <Gallery
    framework={false}
    title="Primitive gallery"
    items={items}
    render={({ source }) => <Answer source={source} />}
    code={({ source }) => ({ Markdown: markdown(source), JSX: source })}
  />
));
