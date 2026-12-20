'use client';
import { Figure } from '../Figure';
import { TraceTimeline } from '../TraceTimeline';
import { tracesScenario as s } from './scenario';

/** Figure 2 of the traces post: inside c7, two requests for one search. */
export function RetryTraceFigure() {
  return (
    <Figure
      number={2}
      width="wide"
      caption="The model asked for one search. Our airline client sent two, and five of the 6.5 seconds went to the first one timing out."
    >
      <TraceTimeline label={`Inside ${s.toolCall.name} · ${s.toolCall.id}`} spans={s.attempts} pins={s.accessLog} playable />
    </Figure>
  );
}
