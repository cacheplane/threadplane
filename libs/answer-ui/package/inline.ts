import external from '@jitl/quickjs-wasmfile-release-sync';
import { newVariant } from 'quickjs-emscripten-core';
import { engineBytes } from './engine';

/** The engine for the command line, which has no page to send it. */
export const inlineVariant = async () =>
  newVariant(external, {
    wasmModule: await WebAssembly.compile(await engineBytes()),
  });
