/**
 * The traces post's client figures, in one module so the post loads them as
 * one chunk (see ../lazy-figures.tsx). Separate dynamic imports of each file
 * would copy their shared code (Figure, the scenario) into every chunk.
 */
export { PickerFigure } from './PickerFigure';
export { RecordsFigure } from './RecordsFigure';
export { RetryTraceFigure } from './RetryTraceFigure';
export { ServerCallFigure } from './ServerCallFigure';
export { TwoDevicesFigure } from './TwoDevicesFigure';
