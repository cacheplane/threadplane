// Six tokens theme the default renderer. Each defaults to the chat theme of the
// page, React (`--tp-chat-*`) or Angular (`--tplane-chat-*`), and then to
// Threadplane's own colors. Nothing a model writes reaches a style sheet.
//
// Four more say what a thing means: `good`, `warn`, `bad` and `info`. A chat
// has no such colors to follow, so these are the host's or Threadplane's own.
// The words on one are black or white, whichever reads there.
//
// Those last colors follow the color scheme of the page: light where it names
// none, and in the dark those of a dark Threadplane chat. On their own,
// actions use navy on light pages and amber in the dark. No build tool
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

import { palette, tones } from './color.js';

const token = (name: string, react: string, angular: string, role: string, color: string) =>
  `var(--tp-answer-ui-${name}, var(--tp-chat-${react}, var(--tplane-chat-${angular}, var(--ds-${role}, ${color}))))`;

const amber = palette.signal;
const navy = '#15253e';
const yellow = '#ffaf00';
const onAccent = (color: string) =>
  `var(--tp-chat-on-accent, var(--a2ui-on-primary, var(--tplane-chat-on-primary, var(--ds-accent-contrast, var(--ds-text-inverted, ${color})))))`;
const accent = (color: string) =>
  `var(--tp-chat-accent, var(--a2ui-primary, var(--tplane-chat-primary, var(--ds-accent, ${color}))))`;

/** The tokens whose last color depends on the scheme. */
const schemed = (color: (light: string, dark: string) => string) => `
  --tp-answer-ui-ink-used: ${token('ink', 'text', 'text', 'text-primary', color(palette.ink, '#f5f5f5'))};
  --tp-answer-ui-paper-used: ${token('paper', 'surface', 'surface', 'surface', color(palette.paper, '#15253e'))};
  --tp-answer-ui-words-used: ${onAccent(color('#fff', '#0a0a0a'))};
  --tp-answer-ui-muted-used: ${token('muted', 'muted', 'text-muted', 'text-muted', color(palette.muted, '#a0a0a0'))};
  --tp-answer-ui-tint-used: ${token('tint', 'surface-alt', 'surface-alt', 'surface-tinted', color(palette.tint, '#1b2e4d'))};
  --tp-answer-ui-line-used: ${token('border', 'border', 'separator', 'border', color('#e7e9ed', '#ffffff1f'))};
  --tp-answer-ui-signal-used: var(--tp-answer-ui-signal, ${accent(color(navy, yellow))});
  --tp-answer-ui-base-accent: ${accent(color(navy, yellow))};
  --tp-answer-ui-mark-used: var(--tp-answer-ui-signal, ${color(amber, yellow)});${Object.entries(tones)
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

// As far from the paper as the amber is from white, 3.37:1. On a light paper
// all channels shrink alike, which keeps the hue. On a dark one they grow until
// one is full, and then white does the rest. The track of a slider or a bar lies
// on the tint, where it can be less than 3:1. It is still measured on the paper,
// because all drawings of a block have one color and the amber is that of the
// buttons. The ring of the thumb and the length of the bar show the value.
const apart = (color: string, paper: string) => {
  const day = above(`${back} - 1.18`);
  const most = `((${back} - 0.95) / 3.37 - 0.05)`;
  const least = `((${back} - 0.95) * 3.37 - 0.05)`;
  const scale = `(${day} * min(${back}, ${most} / ${light}) + (1 - ${day}) * max(${back}, min(${least} / ${light}, 1 / max(r, g, b))))`;
  const white = `(1 - ${day}) * max(0, (${least} - ${light}) / (1 - ${light}))`;
  const scaled = mixed(beside(color, paper), (name) => `${name} * ${scale}`, 'alpha');
  return mixed(scaled, (name) => `${name} + (1 - ${name}) * ${white}`, '1');
};

// More than a hint of color, and not so dark that it passes for black.
const colored = above('min(c - 0.06, l - 0.33)');
// Angular publishes both token families. Only a non-default chat primary
// takes priority over a custom A2UI primary. Compare the actual RGB bytes
// with the light navy and dark amber, including a half-byte rounding margin.
const distance = (hex: string) =>
  `max(${['r', 'g', 'b'].map((channel, index) => {
    const byte = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
    return `abs(${channel} - ${byte})`;
  }).join(', ')})`;
const customChat = above(`min(${distance(navy)}, ${distance(yellow)}) - 0.5`);
// What is worked out from the colors of the chat. Each goes into a property
// registered as a color: a block then does it once, and not for every mark that
// moves. Firefox only does so if the colors it starts from are registered too,
// and can get a wrong color from a `light-dark()` that is not.
const own = (name: string) => `var(--tp-answer-ui-${name}-color)`;
const sources = ['ink-used', 'paper-used', 'words-used', 'base-accent', ...Object.keys(tones).map((name) => `${name}-used`)];
/** The first color where a condition on the second is 1, and else a trace of it with alpha 0. */
const when = (color: string, other: string, on: string) =>
  `color(from color-mix(in srgb, ${color}, rgb(from ${other} 0 0 0 / ${on})) srgb ${['r', 'g', 'b']
    .map((name) => `calc(${name} * ${back})`)
    .join(' ')} / calc(${back} - 1))`;
/** The first color, or the second where the alpha of the first is 0. */
const either = (color: string, other: string) =>
  `rgb(from color-mix(in srgb, ${color} 99.9%, ${other}) r g b / 1)`;
const worked = {
  paper: laid('var(--tp-answer-ui-paper-used)', 'var(--tp-answer-ui-ink-used)'),
  chat: `var(--tp-chat-accent, var(--tplane-chat-primary, ${navy}))`,
  // The words go with that accent, so they have the same two names.
  'chat-words': 'var(--tp-chat-on-accent, var(--tplane-chat-on-primary, var(--tp-answer-ui-words-used)))',
  words: either(when(own('chat-words'), own('chat'), customChat), 'var(--tp-answer-ui-words-used)'),
  signal: `var(--tp-answer-ui-signal, ${either(`rgb(from ${own('chat')} r g b / ${customChat})`, 'var(--tp-answer-ui-base-accent)')})`,
  'on-signal': `var(--tp-answer-ui-on-signal, ${readable(own('words'), own('signal'))})`,
  mark: `var(--tp-answer-ui-signal, ${apart(swap(own('signal'), ['l', 'c', 'h'], [`(1 - ${colored})`, [0.64881, 0.14662, 64.11]]), own('paper'))})`,
  'on-mark': `var(--tp-answer-ui-on-signal, ${readable(own('words'), own('mark'))})`,
  // A host may give a tone any color. The words on it follow.
  ...Object.fromEntries(
    Object.keys(tones).map((name) => [
      `on-${name}`, readable(own('words'), `var(--tp-answer-ui-${name}-used)`),
    ])
  ),
};
const each = (names: readonly string[], rule: (name: string) => string) => names.map(rule).join('\n');
const accents = ['signal', 'on-signal', 'mark', 'on-mark', ...Object.keys(tones).map((name) => `on-${name}`)];

/** Asks for a browser that can work out one color from another. */
export const relative = `(color: color(from color-mix(in srgb-linear, red, blue) srgb-linear calc(r * alpha) g b)) and (color: oklch(from red calc(l - 0.1) c calc(h + 1)))`;
/** The colors that every other rule of the renderer uses. */
export const tokenStyles = `.tp-answer-ui, .tp-answer-ui-view {${schemed((light) => light)}
  --tp-answer-ui-sans-used: var(--tp-answer-ui-font-family, var(--tp-chat-font-family, var(--tplane-chat-font-family, var(--ds-font-sans, var(--font-sans, 'Hanken Grotesk', system-ui, sans-serif)))));
  --tp-answer-ui-mono-used: var(--tp-answer-ui-font-mono, var(--tplane-chat-font-mono, var(--ds-font-mono, var(--font-mono, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace))));
  --tp-answer-ui-radius-used: var(--tp-answer-ui-radius, var(--tp-chat-radius-card, var(--tplane-chat-radius-card, var(--ds-radius-lg, 12px))));
  --tp-answer-ui-on-signal-used: var(--tp-answer-ui-on-signal, var(--tp-answer-ui-words-used));
  --tp-answer-ui-on-mark-used: var(--tp-answer-ui-on-signal, ${palette.ink});
}
@supports (color: light-dark(#000, #fff)) {
  .tp-answer-ui, .tp-answer-ui-view {${schemed((light, dark) => `light-dark(${light}, ${dark})`)} }
}
${each(
  [...sources, ...Object.keys(worked).map((name) => `${name}-color`)],
  (name) => `@property --tp-answer-ui-${name} { syntax: '<color>'; inherits: true; initial-value: ${amber}; }`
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
