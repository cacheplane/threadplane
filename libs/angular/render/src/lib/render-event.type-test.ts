import type {
  RenderEvent,
  RenderHandlerEvent,
  RenderLifecycleEvent,
  RenderResultEvent,
  RenderStateChangeEvent,
} from '../public-api';

export const accepted = [
  { type: 'handler', action: 'save', params: { id: '123' } },
  { type: 'handler', action: 'compute', params: { x: 1 }, result: 42 },
  { type: 'stateChange', path: '/user/name', value: 'Alice', snapshot: { user: { name: 'Alice' } } },
  { type: 'lifecycle', event: 'mounted', scope: 'spec' },
  { type: 'lifecycle', event: 'destroyed', scope: 'element', elementKey: 'card_1', elementType: 'Card' },
  { type: 'result', value: { ok: true }, elementKey: 'btn1' },
] satisfies RenderEvent[];

export function discriminate(event: RenderEvent) {
  switch (event.type) {
    case 'handler':
      return event satisfies RenderHandlerEvent;
    case 'stateChange':
      return event satisfies RenderStateChangeEvent;
    case 'lifecycle':
      return event satisfies RenderLifecycleEvent;
    case 'result':
      return event satisfies RenderResultEvent;
    default:
      return event satisfies never;
  }
}

export function resultEvent(result: RenderResultEvent): RenderEvent {
  return result;
}
