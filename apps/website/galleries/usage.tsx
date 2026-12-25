import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Braces, Check, ChevronDown, Code2, Copy } from 'lucide-react';
import { AngularMark, ReactMark } from './framework-marks';

export interface Usage {
  angular: string;
  react: string;
  json?: { value: object; hint: string };
}

const languages = {
  Angular: { icon: AngularMark, format: 'HTML' },
  React: { icon: ReactMark, format: 'TSX' },
  JSON: { icon: Braces, format: '' },
};
type Language = keyof typeof languages;

function Label({ language }: { language: Language }) {
  const Icon = languages[language].icon;
  return (
    <>
      <Icon aria-hidden="true" />
      {language}
    </>
  );
}

// Render tokens as text, including JSON values containing markup.
function Highlight({ source }: { source: string }) {
  return source
    .split(/("(?:\\.|[^"\\])*"|<\/?[\w-]+|[\w()[\]-]+(?==))/g)
    .map((text, i) => {
      if (i % 2 === 0) return text;
      const color = text.startsWith('"')
        ? 'string'
        : text.startsWith('<')
        ? 'tag'
        : 'attr';
      return (
        <span key={i} className={'syntax-' + color}>
          {text}
        </span>
      );
    });
}

function Snippet({
  language,
  source,
  tabs,
  panelId,
}: {
  language: Language;
  source: string;
  tabs?: ReactNode;
  panelId?: string;
}) {
  const code = useRef<HTMLElement>(null);
  const [feedback, setStatus] = useState<{
    language: Language;
    message: string;
  }>();
  const status = feedback?.language === language ? feedback.message : '';
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setStatus(undefined), 2200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setStatus({ language, message: 'Copied' });
    } catch {
      const selection = window.getSelection();
      if (!selection || !code.current) return;
      const range = document.createRange();
      range.selectNodeContents(code.current);
      selection.removeAllRanges();
      selection.addRange(range);
      setStatus({ language, message: 'Selected' });
    }
  }

  return (
    <div className="snippet">
      <div className="snippet-header">
        {tabs ?? (
          <>
            <Label language={language} />
            <small>{languages[language].format}</small>
          </>
        )}
        <button
          className="copy-code"
          onClick={(event) => {
            // WebKit leaves pointer-activated buttons unfocused. Keep Escape
            // within the panel even after copying or selecting the snippet.
            event.currentTarget.focus({ preventScroll: true });
            void copy();
          }}
          aria-label={
            language === 'JSON' ? 'Copy JSON' : 'Copy ' + language + ' snippet'
          }
        >
          {status === 'Copied' ? <Check size={15} /> : <Copy size={15} />}
          <span aria-live="polite">{status || 'Copy'}</span>
        </button>
      </div>
      <pre
        key={language}
        id={panelId}
        role={panelId ? 'tabpanel' : undefined}
        aria-labelledby={panelId ? panelId + language : undefined}
        tabIndex={0}
        aria-label={language + ' code'}
      >
        <code ref={code}>
          <Highlight source={source} />
        </code>
      </pre>
    </div>
  );
}

const narrow = window.matchMedia('(max-width: 740px)');
function subscribe(listener: () => void) {
  narrow.addEventListener('change', listener);
  return () => narrow.removeEventListener('change', listener);
}

function Examples({ angular, react, json, focus }: Usage & { focus: boolean }) {
  const mobile = useSyncExternalStore(subscribe, () => narrow.matches);
  const [selected, select] = useState<Language>('Angular');
  const [expanded, expand] = useState(false);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus)
      panel.current?.querySelector('button')?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, [focus]);

  if (!mobile) {
    return (
      <div ref={panel}>
        <div className="pair">
          <Snippet language="Angular" source={angular} />
          <Snippet language="React" source={react} />
        </div>
        {json && (
          <>
            <div className="shared-json">
              <button
                aria-expanded={expanded}
                aria-controls={id}
                onClick={() => expand(!expanded)}
              >
                <Braces size={15} /> Shared JSON <ChevronDown size={14} />
              </button>
              <span>{json.hint}</span>
            </div>
            <div id={id} hidden={!expanded}>
              {expanded && (
                <Snippet
                  language="JSON"
                  source={JSON.stringify(json.value, null, 2)}
                />
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  const choices: Language[] = json
    ? ['Angular', 'React', 'JSON']
    : ['Angular', 'React'];
  const source =
    selected === 'Angular'
      ? angular
      : selected === 'React'
      ? react
      : JSON.stringify(json?.value, null, 2);
  const tabs = (
    <div className="snippet-tabs" role="tablist" aria-label="Example language">
      {choices.map((language, index) => (
        <button
          key={language}
          role="tab"
          id={id + language}
          aria-selected={language === selected}
          tabIndex={language === selected ? 0 : -1}
          aria-controls={id}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            select(language);
          }}
          onKeyDown={(event) => {
            const count = choices.length;
            const next = {
              ArrowLeft: (index + count - 1) % count,
              ArrowRight: (index + 1) % count,
              Home: 0,
              End: count - 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            select(choices[next]);
            document.getElementById(id + choices[next])?.focus();
          }}
        >
          <Label language={language} />
        </button>
      ))}
    </div>
  );
  return (
    <div ref={panel}>
      <Snippet language={selected} source={source} tabs={tabs} panelId={id} />
      {json && (
        <div className="snippet-note">
          {selected === 'JSON' && 'Original JSON with the initial values. '}
          {json.hint}
        </div>
      )}
    </div>
  );
}

export function ExampleRow({
  name,
  hidden,
  actions,
  usage,
  children,
}: {
  name: string;
  hidden: boolean;
  actions?: ReactNode;
  usage: () => Usage;
  children: ReactNode;
}) {
  const [openedBy, setOpenedBy] = useState<'keyboard' | 'pointer' | null>(null);
  const open = openedBy !== null;
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  return (
    <section
      id={name}
      data-name={name}
      hidden={hidden}
      tabIndex={-1}
      aria-labelledby={id + '-name'}
    >
      <div className="rowtitle">
        <h2 id={id + '-name'}>{name}</h2>
        <div className="row-actions">
          {actions}
          <button
            className="tool code"
            ref={toggle}
            aria-expanded={open}
            aria-controls={id}
            aria-label={'View ' + name + ' code'}
            onClick={(event) => {
              setOpenedBy(
                open ? null : event.detail === 0 ? 'keyboard' : 'pointer'
              );
            }}
          >
            <Code2 size={16} /> Code <ChevronDown size={14} />
          </button>
        </div>
      </div>
      {children}
      <div
        id={id}
        className="usage"
        hidden={!open}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpenedBy(null);
            toggle.current?.focus();
          }
        }}
      >
        {open && <Examples {...usage()} focus={openedBy === 'keyboard'} />}
      </div>
    </section>
  );
}
