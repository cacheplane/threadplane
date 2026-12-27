// Six tokens theme the default renderer. Each defaults to the chat theme of the
// page, React (`--tp-chat-*`) or Angular (`--tplane-chat-*`), and then to
// Threadplane's own colors. Nothing a model writes reaches a style sheet.
//
// Four more say what a thing means: `good`, `warn`, `bad` and `info`. A chat
// has no such colors to follow, so these are the host's or Threadplane's own.
// The words on one are black or white, whichever reads there.
//
// Those last colors follow the color scheme of the page: light where it names
// none, and in the dark those of a dark Threadplane chat. The amber accent is
// the same in both. This sheet reaches the page as it is and no build tool
// replaces `light-dark()`, so a browser too old for it gets the light ones.
//
// The accent of the chat colors buttons and drawings alike. Two things keep a
// drawing readable. Chat themes often make their accent black, white or navy,
// like the text: then drawings take the amber, so that one can tell them from
// words and from negative bars. And an accent too close to the paper gets
// darker or lighter, only as far as a drawing needs. The words on the accent
// are those of the chat, or black or white where those are hard to read. A
// host that sets `--tp-answer-ui-signal` gets exactly that color everywhere.
//
// The style sheet works this out itself, because only the browser knows the
// colors of the chat. In a browser without relative colors, buttons follow the
// chat and drawings are amber.

import { tones } from './color.js';

const token = (name: string, react: string, angular: string, color: string) =>
  `var(--tp-answer-ui-${name}, var(--tp-chat-${react}, var(--tplane-chat-${angular}, ${color})))`;

const amber = '#d47f00';
const onAccent = (color: string) =>
  `var(--tp-chat-on-accent, var(--a2ui-on-primary, var(--tplane-chat-on-primary, ${color})))`;
const accent = `var(--tp-chat-accent, var(--a2ui-primary, var(--tplane-chat-primary, ${amber})))`;

/** The tokens whose last color depends on the scheme. */
const schemed = (color: (light: string, dark: string) => string) => `
  --tp-answer-ui-ink-used: ${token('ink', 'text', 'text', color('#15253e', '#f5f5f5'))};
  --tp-answer-ui-paper-used: ${token('paper', 'surface', 'surface', color('#fff', '#1c1c1c'))};
  --tp-answer-ui-words-used: ${onAccent(color('#15253e', '#0a0a0a'))};
  --tp-answer-ui-muted-used: ${token('muted', 'muted', 'text-muted', color('#606e82', '#a0a0a0'))};
  --tp-answer-ui-tint-used: ${token('tint', 'surface-alt', 'surface-alt', color('#e6ebf2', '#2c2c2c'))};${Object.entries(tones)
    .map(
      ([name, [light, dark]]) => `
  --tp-answer-ui-${name}-used: var(--tp-answer-ui-${name}, ${color(light, dark)});
  --tp-answer-ui-on-${name}-used: ${color('#fff', '#0a0a0a')};`
    )
    .join('')}`;

/** 1 where a number is above zero, and 0 elsewhere. */
export const above = (n: string) => `clamp(0, (${n}) * 100000, 1)`;

type Parts = readonly (string | number)[];
/** One of some OKLCH colors, by the lightness, chroma or hue of another one: the first, or that of the condition that is 1. */
export const swap = (from: string, usual: Parts, ...others: readonly (readonly [on: string, color: Parts])[]) =>
  `oklch(from ${from} ${usual
    .map((part, i) => `calc(${[part, ...others.map(([on, color]) => `(${color[i]} - ${part}) * ${on}`)].join(' + ')})`)
    .join(' ')} / 1)`;

/** A color whose red, green and blue light come from those of another one. */
const mixed = (from: string, channel: (name: string) => string, alpha: string) =>
  `color(from ${from} srgb-linear ${['r', 'g', 'b']
    .map((name) => `calc(${channel(name)})`)
    .join(' ')} / ${alpha})`;
const light = '(0.2126 * r + 0.7152 * g + 0.0722 * b)';

// A relative color has one origin. To use two, how light the second one is
// goes into the alpha of the first: twice the alpha is then 1 + that light, and
// each channel is divided by as much.
const beside = (color: string, other: string) =>
  `color-mix(in srgb-linear, ${color}, color(from ${other} srgb-linear 0 0 0 / calc${light}))`;
const back = '(2 * alpha)';

/** These words, or black or white where they are below 4.5:1 on what is behind them. */
export const readable = (words: string, behind: string) => {
  const pair = `${light} * ${back}, ${back} - 1`;
  const good = above(`max(${pair}) - 4.5 * min(${pair}) - 0.175`);
  return mixed(
    beside(words, behind),
    (name) => `${name} * ${back} * ${good} + ${above(`1.179 - ${back}`)} * (1 - ${good})`,
    '1'
  );
};

// A paper may let the page through, and a style sheet cannot see the page. The
// ink tells whether it is dark or light. The paper is then laid on a very light
// or a very dark gray and not on white or black, so that a page that is only
// nearly white or black does as well. Mixing in the answer of the ink at four
// times the weight of the paper keeps it apart from the alpha of the paper.
const laid = (paper: string, ink: string) => {
  const sum = '(5 * alpha)';
  const day = above(`${sum} - 2`);
  const page = `(0.11 + 0.84 * ${day}) * (1 + 4 * ${day} - ${sum})`;
  return `color(from color-mix(in srgb, ${paper} 20%, color(from ${ink} srgb-linear 0 0 0 / ${above(`0.179 - ${light}`)})) srgb ${['r', 'g', 'b']
    .map((name) => `calc(${name} * ${sum} + ${page})`)
    .join(' ')} / 1)`;
};

// As far from the paper as the amber is from white, 3.07:1. On a light paper
// all channels shrink alike, which keeps the hue. On a dark one they grow until
// one is full, and then white does the rest. The track of a slider or a bar lies
// on the tint, where it can be less than 3:1. It is still measured on the paper,
// because all drawings of a block have one color and the amber is that of the
// buttons. The ring of the thumb and the length of the bar show the value.
const apart = (color: string, paper: string) => {
  const day = above(`${back} - 1.18`);
  const most = `((${back} - 0.95) / 3.07 - 0.05)`;
  const least = `((${back} - 0.95) * 3.07 - 0.05)`;
  const scale = `(${day} * min(${back}, ${most} / ${light}) + (1 - ${day}) * max(${back}, min(${least} / ${light}, 1 / max(r, g, b))))`;
  const white = `(1 - ${day}) * max(0, (${least} - ${light}) / (1 - ${light}))`;
  const scaled = mixed(beside(color, paper), (name) => `${name} * ${scale}`, 'alpha');
  return mixed(scaled, (name) => `${name} + (1 - ${name}) * ${white}`, '1');
};

// More than a hint of color, and not so dark that it passes for black.
const colored = above('min(c - 0.06, l - 0.33)');
// What is worked out from the colors of the chat. Each goes into a property
// registered as a color: a block then does it once, and not for every mark that
// moves. Firefox only does so if the colors it starts from are registered too,
// and can get a wrong color from a `light-dark()` that is not.
const own = (name: string) => `var(--tp-answer-ui-${name}-color)`;
/** The first color where a condition on the second is 1, and else a trace of it with alpha 0. */
const when = (color: string, other: string, on: string) =>
  `color(from color-mix(in srgb, ${color}, oklch(from ${other} 0 0 0 / ${on})) srgb ${['r', 'g', 'b']
    .map((name) => `calc(${name} * ${back})`)
    .join(' ')} / calc(${back} - 1))`;
/** The first color, or the second where the alpha of the first is 0. */
const either = (color: string, other: string) =>
  `rgb(from color-mix(in srgb, ${color} 99.9%, ${other}) r g b / 1)`;
const worked = {
  ink: 'var(--tp-answer-ui-ink-used)',
  surface: 'var(--tp-answer-ui-paper-used)',
  paper: laid(own('surface'), own('ink')),
  // The accent of an Angular chat has two names, and its A2UI name keeps a
  // color of its own when a host sets the other one. The first with a color
  // counts: it covers the second, of which a trace is left where it has none.
  chat: 'var(--tp-chat-accent, var(--tplane-chat-primary, #000))',
  accent,
  // The words go with that accent, so they have the same two names.
  'chat-words': 'var(--tp-chat-on-accent, var(--tplane-chat-on-primary, var(--tp-answer-ui-words-used)))',
  'other-words': 'var(--tp-answer-ui-words-used)',
  words: either(when(own('chat-words'), own('chat'), colored), own('other-words')),
  signal: `var(--tp-answer-ui-signal, ${either(`oklch(from ${own('chat')} l c h / ${colored})`, own('accent'))})`,
  'on-signal': `var(--tp-answer-ui-on-signal, ${readable(own('words'), own('signal'))})`,
  mark: `var(--tp-answer-ui-signal, ${apart(swap(own('signal'), ['l', 'c', 'h'], [`(1 - ${colored})`, [0.6728, 0.151, 65]]), own('paper'))})`,
  'on-mark': `var(--tp-answer-ui-on-signal, ${readable(own('words'), own('mark'))})`,
  // A host may give a tone any color. The words on it follow.
  ...Object.fromEntries(
    Object.keys(tones).flatMap((name) => [
      [name, `var(--tp-answer-ui-${name}-used)`],
      [`on-${name}`, readable(own('words'), own(name))],
    ])
  ),
};
const each = (names: readonly string[], rule: (name: string) => string) => names.map(rule).join('\n');
const accents = ['signal', 'on-signal', 'mark', 'on-mark', ...Object.keys(tones).map((name) => `on-${name}`)];

/** Asks for a browser that can work out one color from another. */
export const relative = `(color: color(from color-mix(in srgb-linear, red, blue) srgb-linear calc(r * alpha) g b)) and (color: oklch(from red calc(l - 0.1) c calc(h + 1)))`;
/** The colors that every other rule of the renderer uses. */
export const tokenStyles = `.tp-answer-ui, .tp-answer-ui-view {${schemed((light) => light)}
  --tp-answer-ui-signal-used: var(--tp-answer-ui-signal, ${accent});
  --tp-answer-ui-on-signal-used: var(--tp-answer-ui-on-signal, var(--tp-answer-ui-words-used));
  --tp-answer-ui-mark-used: var(--tp-answer-ui-signal, ${amber});
  --tp-answer-ui-on-mark-used: var(--tp-answer-ui-on-signal, #15253e);
}
@supports (color: light-dark(#000, #fff)) {
  .tp-answer-ui, .tp-answer-ui-view {${schemed((light, dark) => `light-dark(${light}, ${dark})`)} }
}
${each(
  Object.keys(worked),
  (name) => `@property --tp-answer-ui-${name}-color { syntax: '<color>'; inherits: true; initial-value: ${amber}; }`
)}
@supports ${relative} {
  .tp-answer-ui, .tp-answer-ui-view {
${Object.entries(worked)
  .map(([name, color]) => `    --tp-answer-ui-${name}-color: ${color};`)
  .join('\n')}
${each(accents, (name) => `    --tp-answer-ui-${name}-used: ${own(name)};`)}
  }
}
`;
