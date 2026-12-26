import { followUpRequest, type FollowUpRequest } from '../src/follow-up';
import { observation } from '../src/review';
import type { Frame } from '../src/protocol';
import type { Proposal } from './repair';

export function mountConversation(
  prompt: HTMLTextAreaElement,
  editor: HTMLTextAreaElement,
  frame: () => Frame | undefined,
  propose: (request: FollowUpRequest) => void,
  load: (source: string) => void
) {
  const form = document.querySelector('#continuation') as HTMLFormElement;
  const question = document.querySelector('#question') as HTMLTextAreaElement;
  const ask = document.querySelector('#ask') as HTMLButtonElement;
  const status = document.querySelector('#continuationStatus') as HTMLElement;
  const restore = document.querySelector('#restore') as HTMLButtonElement;
  const trail = document.querySelector('#trail') as HTMLDetailsElement;
  const list = document.querySelector('#turns') as HTMLOListElement;
  let root = '';
  let turns: string[] = [];
  let prior: Pick<Proposal, 'prompt' | 'source' | 'followUps'> | undefined;
  let ready = false;

  function update() {
    form.hidden = !ready;
    const changed = prompt.value.trim() !== root;
    question.disabled = changed;
    ask.disabled = changed || !question.value.trim() || !ready;
    status.textContent = changed
      ? 'Generate a new answer or return to the original question to continue.'
      : '';
  }
  function setTurns(next: string[]) {
    turns = next;
    trail.hidden = !turns.length;
    trail.open = turns.length > 0;
    list.replaceChildren(
      ...turns.map((text) => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
      })
    );
    question.value = '';
    update();
  }
  function forgetPrevious() {
    prior = undefined;
    restore.hidden = true;
  }
  restore.onclick = () => {
    if (!prior || restore.disabled) return;
    const { prompt: previous, source, followUps } = prior;
    forgetPrevious();
    prompt.value = root = previous;
    setTurns(followUps);
    load(source);
  };
  prompt.addEventListener('input', update);
  question.oninput = update;
  form.onsubmit = (event) => {
    event.preventDefault();
    const current = frame();
    if (!ready || ask.disabled || !current || prompt.value.trim() !== root)
      return;
    const parsed = followUpRequest.safeParse({
      prompt: root,
      followUps: turns,
      source: editor.value,
      question: question.value,
      visible: observation(current),
    });
    if (!parsed.success) {
      status.textContent =
        'This answer is too large for a follow-up. Shorten the source or displayed results first.';
      return;
    }
    propose(parsed.data);
  };
  return {
    questions: () => (prompt.value.trim() === root ? turns : []),
    start() {
      root = prompt.value.trim();
      forgetPrevious();
      setTurns([]);
    },
    forgetPrevious,
    ready(value: boolean) {
      ready = value;
      update();
    },
    accepted(request: Proposal) {
      const { prompt, source, followUps } = request;
      prior = { prompt, source, followUps };
      restore.hidden = false;
      root = prompt.trim();
      if ('question' in request)
        setTurns([...followUps, request.question].slice(-4));
      else setTurns(followUps);
    },
    notice(message: string) {
      status.textContent = message;
    },
  };
}
