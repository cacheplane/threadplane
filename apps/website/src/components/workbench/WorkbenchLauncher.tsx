'use client';

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { ArrowUpRight, ChevronDown, X } from 'lucide-react';
import { LiveLearningWorkbench } from './LiveLearningWorkbench';
import {
  exercises,
  WorkbenchExercise,
  type Exercise,
} from './WorkbenchExercises';
import trip from './trip-recording.json';
import './workbench-guide.css';

const Launch = createContext<(() => void) | null>(null);

export function WorkbenchOpen({ children }: { children: ReactNode }) {
  const launch = useContext(Launch);
  return (
    <button
      type="button"
      className="wb-open"
      aria-haspopup="dialog"
      disabled={!launch}
      onClick={launch ?? undefined}
    >
      {children}
      <ArrowUpRight size={18} aria-hidden="true" />
    </button>
  );
}

const prompts = {
  reply: 'Compare the last two steps. What changed after the final word?',
  cafe: 'Start at step 1. Which request carries the price back to the model?',
  answer: 'Set Coffees to 5. Which values change without another message?',
  picker: 'Choose 10:30 AM and watch the selection at /time.',
  itinerary: 'Switch the café. Does the component type change?',
};

function Preview() {
  const [index, select] = useState(13);
  const frame = trip.frames[index];
  const reply = frame.messages[1]?.text;
  const status = frame.state ? (frame.state.busy ? 'Busy' : 'Idle') : 'Start';
  const fragment =
    reply?.split('\n').filter(Boolean).at(-1) ??
    (frame.messages.length
      ? frame.messages[0].text.split(':')[0] + '…'
      : frame.label);
  const longest = trip.frames.at(-1)?.messages[1]?.text.length ?? 1;
  return (
    <div className="wb-preview">
      <div className="wb-preview-label">
        <span>
          Observation {index + 1} / {trip.frames.length}
        </span>
        <span data-busy={frame.state?.busy}>{status}</span>
      </div>
      <div className="wb-fragment">{fragment}</div>
      <div className="wb-timeline">
        <div aria-hidden="true">
          {trip.frames.map((item, i) => (
            <span
              key={item.id}
              data-active={i === index}
              data-past={i < index}
              style={
                {
                  '--reply-fraction':
                    (item.messages[1]?.text.length ?? 0) / longest,
                } as CSSProperties
              }
            />
          ))}
        </div>
        <input
          type="range"
          aria-label="Preview a recorded observation"
          aria-valuetext={`${index + 1} of ${
            trip.frames.length
          }. ${status}. ${fragment}`}
          min={1}
          max={trip.frames.length}
          value={index + 1}
          onChange={(event) => select(event.currentTarget.valueAsNumber - 1)}
        />
      </div>
    </div>
  );
}

export function WorkbenchLauncher({
  children,
  ...props
}: ComponentProps<typeof LiveLearningWorkbench> & { children: ReactNode }) {
  const [modal, setModal] = useState<HTMLDialogElement | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  // The docs shell replaces the temporary article on first load. Only its
  // persistent dialog can keep an open session through that handoff.
  const registerDialog = useCallback((node: HTMLDialogElement | null) => {
    setModal(node?.closest('.website-workspace-fallback') ? null : node);
  }, []);
  const [active, setActive] = useState<Exercise>('stream');
  const [started, setStarted] = useState(false);
  function launch() {
    if (!modal) return;
    setStarted(true);
    setActive('stream');
    modal.showModal();
    if (canvas.current) canvas.current.scrollTop = 0;
  }
  return (
    <Launch.Provider value={modal ? launch : null}>
      <div className="wb-launch">
        <div>
          <strong>When is a reply done?</strong>
          <p>
            Replay a recorded turn or send your own message. Watch the
            conversation and the app state change together.
          </p>
          <WorkbenchOpen>Open workbench</WorkbenchOpen>
        </div>
        <Preview />
      </div>
      <dialog ref={registerDialog} className="wb-full" aria-label="Workbench">
        <div className="wb-toolbar">
          <strong>Workbench</strong>
          <div className="wb-switch">
            <select
              aria-label="Exercise"
              value={active}
              onChange={(event) => setActive(event.target.value as Exercise)}
            >
              {(Object.keys(exercises) as Exercise[]).map((key) => (
                <option key={key} value={key}>
                  {exercises[key]}
                </option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={() => modal?.close()}
            aria-label="Close workbench"
          >
            <X size={22} />
          </button>
        </div>
        {started && (
          <div className="wb-canvas" ref={canvas}>
            {/* Keep the running session and its playback cursor when comparing exercises. */}
            <div hidden={active !== 'stream'}>
              <LiveLearningWorkbench {...props} />
            </div>
            {active !== 'stream' && (
              <div className="wb-focused">
                <h2>{exercises[active]}</h2>
                <p>{prompts[active]}</p>
                <WorkbenchExercise
                  key={active}
                  example={active}
                  framework={props.framework}
                />
              </div>
            )}
          </div>
        )}
      </dialog>
      {children}
    </Launch.Provider>
  );
}
