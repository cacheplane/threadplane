import { startAnswerUi } from '../src/client';
import { createWorkerPool } from '../src/pool';
import { compileAnswerUi, createCompiler } from '../src/compiler-api';
import { savedAnswers } from './saved';
import { mountConversation } from './conversation';
import { originalInput, previewProposal, type Proposal } from './repair';
import { mountReview } from './review';
import { outputWarning } from '../src/output-review';
import { readLive } from '../src/live';
import type { InputValue } from '../src/api';
import type { Frame, Program, AtomTrace } from '../src/protocol';
declare const __MODEL__: string;
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const editor = $<HTMLTextAreaElement>('editor'),
  ink = $('ink');
const prompt = $<HTMLTextAreaElement>('prompt'),
  generate = $<HTMLButtonElement>('generate');
const hold = $<HTMLInputElement>('hold'),
  resume = $<HTMLButtonElement>('resume');
const params = new URLSearchParams(location.search);
const preset = params.get('example');
const fixtures =
  params.has('fixtures') ||
  !!(
    preset &&
    [
      'stepper',
      'bars',
      'bounce',
      'curve',
      'rhythm',
      'kite',
      'pad',
      'trim',
      'triangle',
    ].includes(preset)
  );
let jsx = !fixtures;
const repair = $<HTMLButtonElement>('repair'),
  restore = $<HTMLButtonElement>('restore');
const feedback = $('feedback'),
  repairInfo = $('repairInfo');
const report = $<HTMLButtonElement>('report'),
  comment = $<HTMLTextAreaElement>('comment');
const canRepair = import.meta.env.DEV && !fixtures;
let warning: string | undefined;
let repairUsed = false;
const decision = $('decision');
const compare = $<HTMLButtonElement>('compare');
let proposed: Frame | undefined;
let comparable = false;
const match = $<HTMLButtonElement>('match');
function offerInput() {
  const option =
    comparable &&
    !target.hidden &&
    previous &&
    proposed &&
    originalInput(previous, proposed);
  match.hidden = !option;
  if (option && match.textContent !== option.label)
    match.textContent = option.label;
  match.onclick = option
    ? () => candidate?.input(option.position, option.action)
    : null;
}
const display = (source: string) =>
  fixtures ? source : source.replace(/^:::jsx\n/, '').replace(/\n:::\n?$/, '');
const region = (source: string) =>
  fixtures ? source : ':::jsx\n' + source + '\n:::\n';
const replay = $<HTMLButtonElement>('replay');
const oldPrompt =
  'Build a stopwatch with lap times. Start with a Start / Pause button, then show elapsed seconds to one decimal, Lap and Reset buttons, and a list of the last 10 lap times. Tick every 100 ms.';
const sourceInfo = $('info'),
  problem = $('problem'),
  target = $('view');
const note = $('note');
const defaultNote = note.textContent;
const conversation = canRepair
  ? mountConversation(
      prompt,
      editor,
      () => previous,
      (request) => {
        if (controller) return;
        if (!comment.hidden && (!report.hidden || comment.value.trim())) {
          conversation?.notice(
            'Finish or cancel the open feedback before asking a follow-up.'
          );
          return;
        }
        void tryProposal(request);
      },
      undoChange
    )
  : undefined;
function resetReady() {
  conversation?.ready(false);
  return review?.reset();
}
function markReady(frame?: Frame) {
  review?.ready(frame);
  conversation?.ready(!!frame);
}
const review = canRepair
  ? mountReview(
      prompt,
      (message) => {
        report.click();
        comment.value = message;
        comment.dispatchEvent(new Event('input'));
        comment.select();
      },
      () =>
        !repairUsed &&
        feedback.hidden &&
        editor.value.length <= 16384 &&
        !!editor.value.trim(),
      () => conversation?.questions() ?? []
    )
  : undefined;
let renderer =
  new URLSearchParams(location.search).get('renderer') === 'react'
    ? 'react'
    : 'angular';
document
  .querySelector('a[href="?renderer=' + renderer + '"]')
  ?.setAttribute('aria-current', 'page');
const pooled = !new URLSearchParams(location.search).has('dedicated');
const pool = pooled
  ? createWorkerPool({ size: 2, mode: 'compact' })
  : undefined;
type Session = ReturnType<typeof startAnswerUi>;
const inspectors = new WeakMap<Session, () => void>();
let parked: { answer: Session; frame: Frame } | undefined;
function forgetSession() {
  parked?.answer.dispose();
  parked = undefined;
}
function undoChange(source: string) {
  resetFeedback();
  resetReady();
  if (target.hidden) $('hide').click();
  editor.value = source;
  editor.scrollTop = 0;
  paint();
  if (parked) {
    const { answer, frame } = parked;
    parked = undefined;
    active?.dispose();
    active = answer;
    previous = undefined;
    $('progress').textContent = 'Change undone';
    inspectors.get(answer)?.();
    show(frame);
    markReady(frame);
    answer.setPaused(false);
  } else {
    // A draft with a compiler error has source but no session to resume.
    edit();
  }
  target.scrollIntoView({ block: 'nearest' });
}
let active: Session | undefined,
  candidate: Session | undefined,
  previous: Frame | undefined;
let controller: AbortController | undefined,
  editTimer: ReturnType<typeof setTimeout>;
let render: (frame: Frame) => void;
let highlight: number | undefined;
function paint() {
  if (highlight !== undefined) cancelAnimationFrame(highlight);
  highlight = undefined;
  const frag = document.createDocumentFragment();
  for (const line of editor.value.split('\n')) {
    const row = document.createElement('span');
    let last = 0;
    for (const match of line.matchAll(
      /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|:::\w*|<\/?\w+|\b(?:function|return|if|else|const|use\w+|clock|true|false)\b|\b\d+(?:\.\d+)?\b/g
    )) {
      row.append(line.slice(last, match.index));
      const text = match[0],
        token = document.createElement('i');
      token.className = /^["']/.test(text)
        ? 'str'
        : /^\d/.test(text)
        ? 'num'
        : /^(const|function|return|if|else|:)/.test(text)
        ? 'kw'
        : '';
      token.textContent = text;
      row.append(token);
      last = match.index + text.length;
    }
    row.append(line.slice(last));
    frag.append(row);
  }
  ink.replaceChildren(frag);
  ink.scrollTop = editor.scrollTop;
}
editor.onscroll = () => (ink.scrollTop = editor.scrollTop);
function resetFeedback() {
  repairUsed = false;
  warning = undefined;
  comment.value = '';
  comment.maxLength = 400;
  comment.hidden = true;
  report.hidden = !canRepair;
  report.textContent = 'Give feedback';
  feedback.hidden = problem.hidden = repair.hidden = true;
  problem.textContent = repairInfo.textContent = '';
}
function fail(message: string, correctable = true) {
  feedback.hidden = problem.hidden = false;
  problem.textContent = message;
  if (repairUsed) return;
  repair.hidden =
    !correctable ||
    !canRepair ||
    !editor.value.trim() ||
    editor.value.length > 16384 ||
    !prompt.value.trim();
  repairInfo.textContent = repair.hidden
    ? ''
    : 'Sends your questions, code and feedback to OpenAI for one proposed repair.';
  comment.hidden = repair.hidden;
  repair.disabled = !!controller;
  report.hidden = true;
}
report.onclick = () => {
  if (!feedback.hidden) {
    resetFeedback();
    return;
  }
  if (
    !prompt.value.trim() ||
    !editor.value.trim() ||
    editor.value.length > 16384
  ) {
    fail(
      'Enter a question and up to 16,384 characters of source for feedback.',
      false
    );
  } else {
    fail('');
    comment.maxLength = 800;
    problem.hidden = true;
    repair.disabled = true;
    comment.focus();
  }
  report.hidden = false;
  report.textContent = 'Cancel';
};
comment.oninput = () => {
  repair.disabled =
    !!controller || (!problem.textContent && !comment.value.trim());
};
repair.onclick = () => {
  if (controller || repairUsed || !prompt.value.trim()) return;
  repairUsed = true;
  void tryProposal({
    prompt: prompt.value,
    followUps: conversation?.questions() ?? [],
    source: editor.value,
    diagnostic: [
      (problem.textContent ?? '').slice(
        0,
        Math.max(0, 799 - comment.value.trim().length)
      ),
      comment.value.trim(),
    ]
      .join('\n')
      .trim(),
  });
};
async function tryProposal(request: Proposal) {
  const continuing = 'question' in request;
  const action = continuing ? 'change' : 'repair';
  const saved = {
    progress: $('progress').textContent,
    metrics: $('metrics').textContent,
    hidden: feedback.hidden,
    commentHidden: comment.hidden,
    repairHidden: repair.hidden,
    message: repairInfo.textContent,
    problemHidden: problem.hidden,
    reportHidden: report.hidden,
  };
  $('progress').textContent = 'Preparing preview…';
  $('metrics').textContent = '';
  feedback.hidden = false;
  $('apply').textContent = continuing ? 'Apply change' : 'Apply repair';
  clearTimeout(editTimer);
  candidate?.dispose();
  if (target.hidden) $('hide').click();
  const wasReady = resetReady();
  $('review').hidden = true;
  repair.hidden = comment.hidden = report.hidden = problem.hidden = true;
  const abort = new AbortController();
  controller = abort;
  lock(true);
  sourceInfo.textContent = wasReady
    ? 'Original source · You can keep using this answer.'
    : 'Original draft · Checking a replacement.';
  repairInfo.textContent = continuing
    ? 'Updating the answer…'
    : 'Preparing a repair…';
  target.scrollIntoView({ block: 'nearest' });
  const originalScroll = editor.scrollTop;
  let latest: Frame | undefined;
  const { answer, inspect } = begin(
    (frame) => {
      if (active === answer) return show(frame);
      latest = frame;
      if (proposed && candidate === answer) {
        proposed = frame;
        offerInput();
        render(frame);
      }
    },
    (reason) => {
      if (active === answer) {
        resetReady();
        fail('Worker stopped · ' + reason, false);
      } else if (candidate === answer)
        finish(false, 'Preview stopped · ' + reason);
    }
  );
  candidate = answer;
  let source = '';
  function select(useRepair: boolean) {
    proposed = useRepair ? latest : undefined;
    comparable = !!wasReady && useRepair;
    offerInput();
    editor.value = useRepair ? source : request.source;
    editor.scrollTop = useRepair ? 0 : originalScroll;
    paint();
    render(
      proposed ?? (wasReady && previous ? previous : { revision: 0, nodes: [] })
    );
    compare.textContent = useRepair ? 'Show original' : 'Show ' + action;
    $('previewTitle').textContent = useRepair
      ? 'Proposed ' + action
      : wasReady
      ? 'Original preview'
      : 'Original draft';
    sourceInfo.textContent = useRepair
      ? 'Proposed source · Read only'
      : 'Original source · Read only';
    repairInfo.textContent = useRepair
      ? continuing
        ? request.question
        : 'Try the repair before applying it.'
      : wasReady
      ? 'Your original answer is still here.'
      : 'The original draft has no working preview.';
    if (target.hidden) $('hide').click();
    feedback.scrollIntoView({ block: 'nearest' });
  }
  function finish(apply: boolean, message: string) {
    if (controller !== abort) return;
    abort.abort();
    controller = undefined;
    candidate = undefined;
    proposed = undefined;
    comparable = false;
    offerInput();
    decision.hidden = true;
    compare.onclick = $('apply').onclick = $('discard').onclick = null;
    generate.disabled = false;
    lock(false);
    $('review').hidden = $('runtime').hidden = false;
    $('previewTitle').textContent = 'Live preview';
    if (apply && latest) {
      forgetSession();
      if (wasReady && active && previous) {
        parked = { answer: active, frame: previous };
        active.setPaused(true);
      } else active?.dispose();
      active = answer;
      previous = undefined;
      selectExample();
      editor.value = source;
      editor.scrollTop = 0;
      if (continuing) resetFeedback();
      conversation?.accepted(request);
      restore.textContent = parked
        ? 'Undo last change'
        : 'Restore previous source';
      note.textContent = defaultNote;
      $('progress').textContent = continuing
        ? 'Change applied'
        : 'Repair applied';
      $('metrics').textContent = '';
      inspect();
      show(latest);
      const hint = outputWarning(latest);
      if (hint && !continuing) fail(hint);
    } else {
      answer.dispose();
      $('progress').textContent = saved.progress;
      $('metrics').textContent = saved.metrics;
      editor.value = request.source;
      editor.scrollTop = originalScroll;
      render(previous ?? { revision: 0, nodes: [] });
      problem.hidden = !problem.textContent;
    }
    paint();
    if (apply || wasReady) markReady(previous);
    if (continuing) {
      if (!apply) {
        feedback.hidden = saved.hidden;
        comment.hidden = saved.commentHidden;
        repair.hidden = saved.repairHidden;
        problem.hidden = saved.problemHidden;
        report.hidden = saved.reportHidden;
        repairInfo.textContent = saved.message;
        conversation?.notice(message);
        $('continuation').scrollIntoView({ block: 'nearest' });
      }
    } else repairInfo.textContent = message;
  }
  generate.onclick = (event) => {
    event.preventDefault();
    finish(false, 'Request stopped. Original kept.');
  };
  try {
    source = display(
      await previewProposal(request, abort.signal, answer, (message) => {
        repairInfo.textContent = message;
      })
    );
    if (controller !== abort) return;
    $('progress').textContent = 'Comparing versions';
    decision.hidden = false;
    $('runtime').hidden = true;
    generate.disabled = true;
    generate.textContent = 'Generate';
    compare.onclick = () => select(!proposed);
    $('apply').onclick = () => finish(true, 'Repair applied.');
    $('discard').onclick = () => finish(false, 'Original kept.');
    select(true);
    compare.focus({ preventScroll: true });
  } catch (error) {
    if (!abort.signal.aborted)
      finish(
        false,
        'Original kept. ' +
          (error instanceof Error ? error.message : 'Preview unavailable.')
      );
  }
}

function show(frame: Frame) {
  const changed = frame.nodes.flatMap((n, i) =>
    previous?.nodes[i] === n
      ? []
      : [
          i +
            1 +
            ' · ' +
            ('label' in n
              ? n.label
              : n.type === 'view'
              ? n.items[0].label ?? n.items[0].tag
              : n.type),
        ]
  );
  $('updated').textContent = changed.join(', ') || 'No changes';
  $('kept').textContent =
    frame.nodes.length - changed.length + ' of ' + frame.nodes.length;
  $('rev').textContent = String(frame.revision);
  previous = frame;
  if (proposed) offerInput();
  else render(frame);
  review?.update(frame);
  if (!fixtures && !controller && !repairUsed && (problem.hidden || warning)) {
    const next = outputWarning(frame);
    if (next && next !== warning) fail(next);
    else if (!next && warning && !comment.value) resetFeedback();
    warning = next;
  }
}
function begin(
  accept: (frame: Frame) => void,
  failed: (reason: string) => void
) {
  let phase = 'idle',
    clocks = 0;
  let trace: AtomTrace | undefined;
  function inspect() {
    if (active !== answer) return;
    $('phase').textContent = (pooled ? 'Pooled' : 'Dedicated') + ' · ' + phase;
    $('clocks').textContent = String(clocks);
    $('engine').textContent = trace
      ? (trace.preview ? 'Early controls · ' : 'Effect Atom · ') +
        trace.slots +
        (trace.slots === 1 ? ' state slot' : ' state slots')
      : '—';
    $('formulas').textContent = trace
      ? trace.derived + ' of ' + trace.formulas
      : '—';
    $('evaluated').textContent = trace
      ? trace.evaluated.map((i) => i + 1).join(', ') || 'None'
      : '—';
  }
  const answer = startAnswerUi(
    (frame) => {
      // A final input or clock tick can finish while suspension is in flight.
      if (parked?.answer === answer) parked.frame = frame;
      else accept(frame);
    },
    (e) => {
      if (parked?.answer === answer) {
        parked = undefined;
        restore.textContent = 'Restore previous source';
      } else failed(e.code);
    },
    {
      target,
      pool,
      mode: 'shared',
      onInputRejected: (reason) => {
        if (active === answer && reason.code === 'constraint')
          fail(
            reason.conflictIndex === undefined
              ? 'That input could not be drawn. The previous value was restored.'
              : 'That input would invalidate component ' +
                  (reason.conflictIndex + 1) +
                  '. The previous value was restored.'
          );
      },
      onTrace: (t) => {
        trace = t;
        inspect();
      },
      onPhase: (p) => {
        phase = p;
        inspect();
      },
      onClocks: (n) => {
        clocks = n;
        inspect();
      },
    }
  );
  inspectors.set(answer, inspect);
  return { answer, inspect };
}
function edit() {
  resetReady();
  candidate?.dispose();
  problem.hidden = true;
  $('progress').textContent = 'Compiling draft…';
  let programs: Program[];
  try {
    programs = compileAnswerUi(region(editor.value));
  } catch (e) {
    $('progress').textContent = 'Draft incomplete';
    fail(
      'Draft incomplete. ' +
        (e instanceof Error ? e.message : 'Check the source.')
    );
    return;
  }
  const { answer, inspect } = begin(
    (frame) => {
      if (active !== answer) {
        if (candidate !== answer || frame.revision !== programs.length) return;
        active?.dispose();
        active = answer;
        candidate = undefined;
        previous = undefined;
        inspect();
        $('progress').textContent = 'Local preview';
        markReady(frame);
      }
      show(frame);
    },
    (reason) => {
      resetReady();
      $('progress').textContent = 'Preview failed';
      fail(
        'Could not run this answer · ' +
          reason +
          '. Check input bounds, values and labels.',
        reason === 'guest-failed'
      );
    }
  );
  candidate = answer;
  $('progress').textContent = 'Waiting for preview…';
  programs.forEach((p) => answer.install(p));
}
editor.oninput = () => {
  resetReady();
  forgetSession();
  conversation?.forgetPrevious();
  selectExample();
  note.textContent = defaultNote;
  resetFeedback();
  paint();
  clearTimeout(editTimer);
  candidate?.dispose();
  $('metrics').textContent = '';
  editTimer = setTimeout(edit, 350);
};
let examples: NodeListOf<HTMLButtonElement>;
let jsxExamples: Record<
  string,
  { source: string; recording: string; prompt: string; hint: string }
> = {};
function selectExample(id?: string) {
  examples.forEach((b) => b.setAttribute('aria-pressed', String(b.id === id)));
  const preset =
    id && Object.hasOwn(jsxExamples, id)
      ? jsxExamples[id as keyof typeof jsxExamples]
      : undefined;
  replay.hidden = !preset;
  replay.onclick = preset
    ? () => {
        jsx = true;
        void stream(preset.recording);
      }
    : null;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('nav a')) {
    const url = new URL(link.href);
    if (preset && id) url.searchParams.set('example', id);
    else url.searchParams.delete('example');
    link.href = url.href;
  }
}
function loadExample(source: string, hint: string) {
  clearTimeout(editTimer);
  if (target.hidden) $('hide').click();
  note.textContent = hint;
  forgetSession();
  conversation?.start();
  resetFeedback();
  editor.value = display(source);
  editor.scrollTop = 0;
  paint();
  $('metrics').textContent = '';
  edit();
  target.scrollIntoView({ block: 'nearest' });
}
async function presets() {
  if (fixtures) {
    const suite = await import('./regression');
    suite.mountFixtures(loadExample, stream);
    jsxExamples = suite.jsxExamples;
    prompt.value = oldPrompt;
    $('runtime').setAttribute('open', '');
  } else {
    for (const [id, saved] of Object.entries(savedAnswers)) {
      const b = document.createElement('button');
      b.id = id;
      b.textContent = saved.title;
      $('examples').append(b);
      const source = ':::jsx\n' + saved.source.trim() + '\n:::\n';
      jsxExamples[id] = { ...saved, source, recording: source };
    }
  }
  examples = document.querySelectorAll<HTMLButtonElement>('.examples button');
  for (const example of examples)
    example.addEventListener('click', () => {
      selectExample(example.id);
      const preset = jsxExamples[example.id as keyof typeof jsxExamples];
      if (preset) {
        jsx = true;
        prompt.value = preset.prompt;
        loadExample(preset.source, preset.hint);
      } else if (jsx) {
        jsx = false;
        prompt.value = oldPrompt;
      }
    });
}
$('hide').onclick = () => {
  target.hidden = !target.hidden;
  if (proposed) offerInput();
  $('hidden').hidden = !target.hidden;
  $('hide').textContent = target.hidden ? 'Show preview' : 'Hide preview';
  $('hide').setAttribute('aria-expanded', String(!target.hidden));
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(editor.value);
    $('copy').textContent = 'Copied';
    setTimeout(() => ($('copy').textContent = 'Copy'), 1200);
  } catch {
    editor.focus();
    editor.select();
  }
};
function lock(locked: boolean) {
  report.disabled = locked;
  if (!locked) generate.onclick = null;
  generate.textContent = locked ? 'Stop' : 'Generate';
  examples.forEach((b) => (b.disabled = locked));
  editor.readOnly = prompt.disabled = hold.disabled = locked;
  replay.disabled = restore.disabled = repair.disabled = locked;
  sourceInfo.textContent = locked
    ? 'Receiving model source…'
    : 'Edits compile locally and restart the answer.';
}
async function stream(fixture?: string) {
  if (controller) return;
  forgetSession();
  conversation?.start();
  resetReady();
  resetFeedback();
  let source = '';
  clearTimeout(editTimer);
  candidate?.dispose();
  candidate = undefined;
  active?.dispose();
  previous = undefined;
  if (target.hidden) $('hide').click();
  const abort = new AbortController();
  controller = abort;
  lock(true);
  const recording = fixture?.startsWith(':::jsx');
  if (!recording) selectExample(fixture ? 'early' : undefined);
  note.textContent = recording
    ? 'Saved OpenAI response · Try the first component, then resume to compile the rest. No API request.'
    : fixture
    ? 'Choose copies, paper and rush delivery before the hook finishes. Resume rendering to see the quote. Matte costs $3 per copy, Gloss $4 and Rush adds $18.'
    : defaultNote;
  editor.value = '';
  paint();
  render({ revision: 0, nodes: [] });
  // A phone shows the source and preview in separate vertical sections.
  // Bring the empty preview into view so the visibility gate leases a worker.
  target.scrollIntoView({ block: 'nearest' });
  $('progress').textContent = 'Connecting…';
  $('metrics').textContent = '';
  $('rev').textContent = '0';
  $('updated').textContent = $('kept').textContent = '—';
  problem.hidden = true;
  const start = performance.now(),
    elapsed = () => Math.round(performance.now() - start);
  let first: number | undefined,
    hookEnd: number | undefined,
    done: number | undefined,
    shown = 0,
    submitted = 0,
    deltas = 0,
    paused = !!fixture || hold.checked;
  const parts: Program[] = [];
  let guestFailure: string | undefined;
  function stop(message?: string) {
    if (abort.signal.aborted) return;
    abort.abort();
    answer.dispose();
    resetReady();
    previous = undefined;
    if (!proposed) render({ revision: 0, nodes: [] });
    $('updated').textContent = $('kept').textContent = '—';
    if (controller === abort) {
      controller = undefined;
      lock(false);
      resume.hidden = true;
    }
    $('progress').textContent = message ? 'Failed' : 'Stopped';
    if (message)
      fail(
        message,
        message.startsWith('Unsupported or incomplete UI') ||
          message.includes('guest-failed')
      );
  }
  function update() {
    if (abort.signal.aborted || controller !== abort) return;
    if (guestFailure) {
      resume.hidden = true;
      if (done !== undefined) stop(guestFailure);
      else
        $('progress').textContent =
          'Preview failed. Receiving remaining source…';
      return;
    }
    const complete = done !== undefined && shown === parts.length;
    resume.hidden = !(
      paused &&
      shown >= 1 &&
      !complete &&
      (parts.length > 1 || parts[0]?.early || jsx)
    );
    $('progress').textContent = complete
      ? 'Complete'
      : !resume.hidden
      ? 'Rendering paused'
      : done !== undefined
      ? 'Rendering…'
      : 'Streaming…';
    $('metrics').textContent = [
      fixture ? 'Local replay' : deltas + ' deltas',
      shown + ' / ' + parts.length + ' revisions',
      first !== undefined ? 'First frame ' + first + ' ms' : '',
      hookEnd !== undefined && !fixture && !jsx
        ? 'Hook closed ' + hookEnd + ' ms'
        : '',
      done !== undefined && !fixture ? 'Stream ended ' + done + ' ms' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (complete) {
      controller = undefined;
      lock(false);
      editor.scrollTop = 0;
      markReady(previous);
      if (!fixtures && previous) {
        warning = outputWarning(previous);
        if (warning) fail(warning);
      }
    }
  }
  const { answer } = begin(
    (frame) => {
      first ??= elapsed();
      shown = frame.revision;
      show(frame);
      update();
    },
    (reason) => {
      if (active !== answer) return;
      const message = 'Worker stopped · ' + reason + ' after revision ' + shown;
      if (!fixture && reason === 'guest-failed' && done === undefined) {
        guestFailure = message;
        update();
      } else stop(message);
    }
  );
  active = answer;
  function flush() {
    if (guestFailure) return;
    while (
      !abort.signal.aborted &&
      submitted < parts.length &&
      (!paused || submitted === 0 || parts[submitted].early)
    )
      answer.install(parts[submitted++]);
  }
  resume.onclick = () => {
    paused = false;
    flush();
    update();
  };
  generate.onclick = (event) => {
    event.preventDefault();
    generate.onclick = null;
    stop();
  };
  try {
    if (fixture) {
      const compiler = createCompiler((p) => {
        parts.push(p);
        flush();
      });
      // Stop feeding the saved source at the first usable JSX child. The
      // very same compiler resumes against the already edited guest.
      let split = 0;
      if (recording) {
        while (!parts.length && split < fixture.length) {
          const next = fixture.indexOf('\n', split);
          if (next < 0) break;
          compiler.push(fixture.slice(split, next + 1));
          split = next + 1;
        }
        if (!parts.length) throw Error('Missing recorded first component');
      } else {
        split = fixture.indexOf('\n', fixture.lastIndexOf('useControl(')) + 1;
        compiler.push(fixture.slice(0, split));
      }
      editor.value = display(fixture.slice(0, split));
      paint();
      sourceInfo.textContent = recording
        ? 'OpenAI replay paused after the first component.'
        : 'Local stream paused after the control declarations.';
      resume.onclick = () => {
        if (abort.signal.aborted || !paused) return;
        paused = false;
        try {
          editor.value = display(fixture);
          paint();
          compiler.push(fixture.slice(split));
          compiler.finish();
          done = elapsed();
          update();
        } catch {
          stop('Could not complete local example');
        }
      };
      update();
      return;
    }
    const res = await fetch('/api/answer-ui', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: abort.signal,
      body: JSON.stringify({
        prompt: prompt.value,
        hooks: true,
        jsx,
      }),
    });
    if (!res.ok || !res.body)
      throw Error('Request rejected (' + res.status + ')');
    await readLive(
      res.body,
      (event) => {
        if (abort.signal.aborted) return;
        switch (event.type) {
          case 'delta':
            source += event.text;
            editor.value = display(source);
            if (hookEnd === undefined && /\n\s*:::\s*\n/.test(editor.value))
              hookEnd = elapsed();
            deltas++;
            highlight ??= requestAnimationFrame(paint);
            editor.scrollTop = editor.scrollHeight;
            break;
          case 'program':
            parts.push(event.program);
            flush();
            break;
          case 'done':
            done = elapsed();
            break;
          case 'error':
            stop(event.message);
            return;
        }
        update();
      },
      abort.signal
    );
  } catch (e) {
    if (!abort.signal.aborted)
      stop(e instanceof Error ? e.message : 'Disconnected');
  }
}
async function init() {
  const input = (i: number, v: InputValue) =>
    (proposed ? candidate : active)?.input(i, v);
  const views = new Map<
    string,
    { host: HTMLElement; draw: (frame: Frame) => void }
  >();
  // Keep the worker, editor and stream alive. Only the framework host changes.
  async function viewFor(name: string) {
    const existing = views.get(name);
    if (existing) return existing;
    const host = document.createElement('answer-view');
    host.hidden = true;
    // Angular bootstraps the first answer-view in the document.
    target.prepend(host);
    try {
      const draw =
        name === 'angular'
          ? await (await import('./angular')).mount(input)
          : (await import('./react')).mount(input, host);
      views.set(name, { host, draw });
      return { host, draw };
    } catch (error) {
      host.remove();
      throw error;
    }
  }
  target.replaceChildren();
  let current = await viewFor(renderer);
  current.host.hidden = false;
  render = current.draw;
  let switching = false;
  for (const link of document.querySelectorAll<HTMLAnchorElement>('nav a')) {
    link.onclick = async (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      const name = new URL(link.href).searchParams.get('renderer');
      if (switching || !name || name === renderer) return;
      switching = true;
      try {
        const next = await viewFor(name);
        const empty = { revision: 0, nodes: [] };
        next.draw(proposed ?? previous ?? empty);
        current.draw(empty);
        target.replaceChildren(next.host);
        next.host.hidden = false;
        current = next;
        render = next.draw;
        renderer = name;
        document
          .querySelector('nav a[aria-current]')
          ?.removeAttribute('aria-current');
        link.setAttribute('aria-current', 'page');
        const url = new URL(location.href);
        url.searchParams.set('renderer', name);
        history.replaceState(null, '', url);
      } catch {
        fail('Could not load the selected renderer. Try again.', false);
      } finally {
        switching = false;
      }
    };
  }
  $('request').hidden = !import.meta.env.DEV;
  $('model').textContent =
    'Generate sends your prompt to OpenAI · ' + __MODEL__;
  await presets();
  generate.disabled = false;
  $<HTMLFormElement>('request').onsubmit = (e) => {
    e.preventDefault();
    if (!controller) void stream();
  };
  $(
    preset && Object.hasOwn(jsxExamples, preset)
      ? preset
      : fixtures
      ? 'fixture'
      : Object.keys(savedAnswers)[0]
  ).click();
}
window.addEventListener(
  'pagehide',
  () => {
    clearTimeout(editTimer);
    controller?.abort();
    forgetSession();
    resetReady();
    candidate?.dispose();
    active?.dispose();
    pool?.dispose();
  },
  { once: true }
);
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
void init();
