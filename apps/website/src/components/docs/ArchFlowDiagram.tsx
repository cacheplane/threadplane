'use client';
import { useState, useEffect } from 'react';

interface LogEntry {
  time: string;
  source: 'angular' | 'transport' | 'langgraph' | 'signal';
  message: string;
}

const SCENARIO: { delay: number; chatBubble?: { role: 'user' | 'assistant'; text: string; streaming?: boolean }; log: LogEntry }[] = [
  { delay: 0, chatBubble: { role: 'user', text: 'How do Angular Signals work with streaming?' }, log: { time: '0.00s', source: 'angular', message: 'agent.submit({ message: userText })' } },
  { delay: 800, log: { time: '0.02s', source: 'transport', message: 'POST /threads/t_8f3a/runs/stream → 200' } },
  { delay: 1200, log: { time: '0.04s', source: 'langgraph', message: 'Executing node: call_model' } },
  { delay: 2200, log: { time: '0.82s', source: 'langgraph', message: 'SSE event: { type: "values", messages: [...] }' } },
  { delay: 2600, log: { time: '0.84s', source: 'transport', message: 'Received chunk → session publishes a snapshot' } },
  { delay: 2800, log: { time: '0.85s', source: 'signal', message: 'messages() updated → 2 messages' } },
  { delay: 3000, chatBubble: { role: 'assistant', text: 'Angular Signals', streaming: true }, log: { time: '0.86s', source: 'signal', message: 'status() → "running"' } },
  { delay: 3400, chatBubble: { role: 'assistant', text: 'Angular Signals provide a synchronous', streaming: true }, log: { time: '1.12s', source: 'transport', message: 'Received chunk → values event' } },
  { delay: 3900, chatBubble: { role: 'assistant', text: 'Angular Signals provide a synchronous, reactive way to', streaming: true }, log: { time: '1.45s', source: 'signal', message: 'messages() updated → streaming token' } },
  { delay: 4500, chatBubble: { role: 'assistant', text: 'Angular Signals provide a synchronous, reactive way to track streaming state.', streaming: true }, log: { time: '1.82s', source: 'langgraph', message: 'SSE event: { type: "values", status: "done" }' } },
  { delay: 5200, chatBubble: { role: 'assistant', text: 'Angular Signals provide a synchronous, reactive way to track streaming state. Each token updates the Signal, and OnPush change detection re-renders automatically.' }, log: { time: '2.10s', source: 'signal', message: 'status() → "idle" ✓' } },
  { delay: 6000, log: { time: '2.12s', source: 'angular', message: 'Template re-rendered (OnPush) — 1 component' } },
];

const SOURCE_LABEL: Record<string, string> = {
  angular: 'ANGULAR',
  transport: 'TRANSPORT',
  langgraph: 'LANGGRAPH',
  signal: 'SIGNAL',
};

export function ArchFlowDiagram() {
  // Reserve the complete transcript's space, even while replaying a step.
  const [step, setStep] = useState(SCENARIO.length);
  const playing = step < SCENARIO.length;
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(
      () => setStep(step + 1),
      SCENARIO[step].delay - SCENARIO[step - 1].delay
    );
    return () => clearTimeout(timer);
  }, [playing, step]);

  const bubbles = SCENARIO.slice(0, step).flatMap(({ chatBubble }) =>
    chatBubble ? [chatBubble] : []
  );
  const reply = bubbles.length > 1 ? bubbles[bubbles.length - 1] : undefined;

  return (
    <div className="arch-flow-card">
      {/* Header bar */}
      <div className="arch-flow-header">
        <div className="arch-flow-dots">
          <div className="arch-flow-dot arch-flow-dot--red" />
          <div className="arch-flow-dot arch-flow-dot--yellow" />
          <div className="arch-flow-dot arch-flow-dot--green" />
        </div>
        <span className="arch-flow-label">injectAgent() — example stream</span>
        <button
          className="arch-flow-replay"
          type="button"
          onClick={() => setStep(playing ? SCENARIO.length : 1)}
        >
          {playing ? 'Show all' : 'Replay'}
        </button>
      </div>

      <div className="arch-flow-body">
        {/* Left: Chat simulation */}
        <div className="arch-flow-chat-panel">
          <div className="arch-flow-panel-title">Chat Interface</div>

          <div className="arch-flow-bubbles">
            {[bubbles[0], reply].map((b) => b && (
              <div key={b.role} className="arch-flow-bubble-row" data-role={b.role}>
                {b.role === 'assistant' && (
                  <div className="arch-flow-avatar">AI</div>
                )}
                <div className="arch-flow-bubble" data-role={b.role}>
                  {b.text}
                  {b.streaming && <span className="arch-flow-cursor">▊</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Console log */}
        <div className="arch-flow-console-panel">
          <div className="arch-flow-console-title">Developer Console</div>

          {SCENARIO.map(({ log }, i) => (
            <div key={i} className="arch-flow-log-row" data-pending={i >= step || undefined}>
              <span className="arch-flow-log-time">{log.time}</span>
              <span className="arch-flow-log-source" data-source={log.source}>{SOURCE_LABEL[log.source]}</span>
              <span className="arch-flow-log-message">{log.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
