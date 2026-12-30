import { useEffect, useState } from 'react';
import { createWeatherSession, question } from '../public/quickstart/weather';
import {
  Chat,
  type ChatProps,
  type RenderInterrupt,
} from '@threadplane/react/chat';
import { Forecast } from './Forecast';

const result: ChatProps['renderToolResult'] = ({ name, phase, resultText }) => {
  if (name !== 'get_weather' || phase !== 'complete') return null;
  if (!resultText?.trim()) return null;
  const high = Number(resultText);
  return Number.isFinite(high) ? <Forecast high={high} /> : null;
};

const call: ChatProps['renderToolCall'] = (tool) => {
  if (tool.name !== 'get_weather' || tool.status !== 'complete') return;
  if (typeof tool.result !== 'number' || !Number.isFinite(tool.result)) return;
  return <Forecast high={tool.result} />;
};

const activity: ChatProps['renderMessageActivity'] = ({ toolCalls }) => {
  if (!toolCalls.length) return;
  return <small>{toolCalls.map((tool) => tool.name).join(' → ')}</small>;
};

const chooseCity: RenderInterrupt = (interrupt, respond) => (
  <fieldset
    className="trip-cities"
    disabled={
      interrupt.resumable === false || respond.sending || respond.answered
    }
  >
    <legend>{interrupt.message}</legend>
    {['Portland', 'Bend'].map((city) => (
      <button key={city} type="button" onClick={() => respond.resolve(city)}>
        {city}
      </button>
    ))}
  </fieldset>
);

const waiting = () => <span>Checking the forecast…</span>;

// Only the props on Chat change. The transcript is the same in every view.
export default function RenderPropsChat({
  view,
  replay,
}: {
  view: string;
  replay: boolean;
}) {
  const decision = view === 'decision';
  const [session] = useState(() =>
    createWeatherSession({ askCity: decision, replay })
  );
  useEffect(() => {
    if (replay) void session.submit(question);
    return () => void session.dispose();
  }, [replay, session]);

  return (
    <div className="native react">
      <Chat
        session={session}
        messageActions
        renderToolResult={view === 'result' || decision ? result : undefined}
        renderToolCall={view === 'call' ? call : undefined}
        renderMessageActivity={view === 'activity' ? activity : undefined}
        renderRunActivity={decision ? waiting : undefined}
        renderInterrupt={decision ? chooseCity : undefined}
      />
    </div>
  );
}
