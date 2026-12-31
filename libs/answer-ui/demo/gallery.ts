import { createComponent, provideZonelessChangeDetection } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { AnswerUiPart, AnswerUiSources } from '../src/api';
import type { AnswerUiSource } from '../src/binding';
import { AnswerUiBlockComponent } from '../src/view/angular';
import { AnswerUiBlock } from '../src/view/react';
import { entries, galleryPrograms } from './gallery-data';

function get<T extends HTMLElement = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw Error('Missing gallery element ' + selector);
  return node;
}

// Local proof sheets. No external image requests or user attachments.
async function proofs(): Promise<AnswerUiSources> {
  const canvas = document.createElement('canvas');
  const width = (canvas.width = 400);
  const height = (canvas.height = 500);
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Map();
  const images = new Map();
  for (const [i, alt] of ['Studio hours', 'Open studio hours'].entries()) {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#212936';
    ctx.font = 'bold 30px system-ui';
    ctx.fillText(alt, 32, 82);
    ctx.font = '20px system-ui';
    ctx.fillText('Monday through Friday', 32, 190);
    ctx.fillText('10 am to 6 pm', 32, 230);
    ctx.fillText('Read more', 32, 386);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve)
    );
    if (blob)
      images.set('newsletter@' + (i + 1), {
        kind: 'image',
        blob,
        alt,
        width,
        height,
        viewport: [width, height],
        crop: [0, 0],
        scale: 1,
        scrollX: 0,
        scrollY: 0,
      });
  }
  return images;
}

function sourceFor(source: string, mode: string): AnswerUiSource {
  const programs = galleryPrograms(source);
  if (mode === 'ready') return programs;
  let first = true;
  return {
    async open(receive, signal) {
      // A failed delivery recovers on Retry. Changing examples cancels the wait.
      if (mode === 'error' && first) {
        first = false;
        throw Error('Simulated stream interruption');
      }
      const delay = (ms: number) =>
        new Promise<void>((resolve) => {
          function stop() {
            clearTimeout(timer);
            signal.removeEventListener('abort', stop);
            resolve();
          }
          const timer = window.setTimeout(stop, ms);
          signal.addEventListener('abort', stop, { once: true });
        });
      if (mode === 'waiting') await delay(5000);
      for (const program of programs) {
        if (signal.aborted) return;
        receive({ type: 'program', program });
        if (mode === 'partial') {
          // Hold the first usable revision until another playback is chosen.
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else
              signal.addEventListener('abort', () => resolve(), { once: true });
          });
          return;
        }
        if (mode === 'stream') await delay(600);
      }
      if (!signal.aborted) receive({ type: 'done', revision: programs.length });
    },
  };
}

async function main() {
  const app = await createApplication({
    providers: [provideZonelessChangeDetection()],
  });
  const react = createRoot(get('#react'));
  const angular = createComponent(AnswerUiBlockComponent, {
    environmentInjector: app.injector,
    hostElement: get('#angular'),
  });
  app.attachView(angular.hostView);
  const components = { sources: await proofs() };
  angular.setInput('components', components);
  const search = get<HTMLInputElement>('#search');
  const phase = get<HTMLSelectElement>('#phase');
  const theme = get<HTMLSelectElement>('#theme');
  const nav = get('nav');
  let active =
    entries.find(
      (e) => e.title === new URL(location.href).searchParams.get('example')
    ) ?? entries[0];
  let activation = 0;
  function display() {
    get('#name').textContent = active.title;
    get('pre').textContent = active.source;
    const url = new URL(location.href);
    url.searchParams.set('example', active.title);
    history.replaceState(null, '', url);
    // A message without its closing fence is different from a failed delivery.
    const epoch = ++activation;
    const part: AnswerUiPart | undefined =
      phase.value === 'interrupted'
        ? {
            type: 'answer-ui',
            key: '0:' + epoch,
            epoch,
            index: 0,
            position: 0,
            source: active.source,
            phase: 'incomplete',
            reason: 'unclosed',
          }
        : undefined;
    angular.setInput('part', part);
    angular.setInput(
      'source',
      part ? null : sourceFor(active.source, phase.value)
    );
    angular.changeDetectorRef.detectChanges();
    react.render(
      createElement(AnswerUiBlock, {
        key: epoch,
        ...(part
          ? { part }
          : { source: sourceFor(active.source, phase.value) }),
        components,
      })
    );
  }
  const buttons = entries.map((entry) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = entry.title;
    button.title = entry.tags.join(', ');
    button.addEventListener('click', () => {
      active = entry;
      mark();
      display();
    });
    nav.append(button);
    return button;
  });
  function mark() {
    buttons.forEach((button, i) => {
      if (entries[i] === active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
  }
  search.oninput = () => {
    const query = search.value.trim().toLowerCase();
    buttons.forEach((button, i) => {
      button.hidden = ![entries[i].title, ...entries[i].tags].some((s) =>
        s.toLowerCase().includes(query)
      );
    });
    nav.querySelector('p')?.remove();
    if (buttons.every((button) => button.hidden)) {
      const empty = document.createElement('p');
      empty.textContent = 'No matching examples';
      nav.append(empty);
    }
  };
  phase.onchange = display;
  theme.onchange = () => {
    document.documentElement.dataset.theme = theme.value;
  };
  get('#reset').onclick = display;
  mark();
  buttons[entries.indexOf(active)].scrollIntoView({ block: 'nearest' });
  display();
}
main().catch((e) => {
  const error = get('[role=alert]');
  error.hidden = false;
  error.textContent =
    e instanceof Error ? e.message : 'Unable to start the gallery.';
});
