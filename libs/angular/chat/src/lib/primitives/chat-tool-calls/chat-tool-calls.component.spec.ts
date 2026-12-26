import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Component, viewChildren } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { STOPPED_TOOL_RESULT } from '@threadplane/core';
import { mockAgent } from '../../testing/mock-agent';
import type { Agent, AgentPlanStep, Message, PlainValue, ToolCall } from '../../agent';
import { completeDelivery, staticDelivery } from '../../agent';
import { ChatToolCallsComponent } from './chat-tool-calls.component';
import { ChatToolCallTemplateDirective } from './chat-tool-call-template.directive';
import { ChatToolResultTemplateDirective } from './chat-tool-result-template.directive';
import type { ToolActivityInfo, ToolActivityOutcome } from '../chat-tool-activity/chat-tool-activity.component';

describe('ToolCallsComponent — toolCalls computed', () => {
  function component(agent: Agent, message?: Message) {
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('message', message);
    return { fixture, instance: fixture.componentInstance };
  }

  it('returns agent.toolCalls() when no message is provided', () => {
    const mockToolCalls: ToolCall[] = [
      { id: 'call_1', name: 'get_weather', args: { city: 'NYC' }, status: 'complete', result: 'sunny' },
    ];
    const agent = mockAgent({ toolCalls: mockToolCalls });
    const { instance } = component(agent);

    expect(instance.toolCalls()).toHaveLength(1);
    expect(instance.toolCalls()[0].id).toBe('call_1');
    expect(instance.toolCalls()).toBe(agent.toolCalls());
  });

  it('returns agent.toolCalls() when message is a user message (no tool_use blocks)', () => {
    const agent = mockAgent();
    const msg: Message = {
      id: '1',
      role: 'user',
      content: 'hello',
      delivery: staticDelivery('1'),
    };
    const { instance } = component(agent, msg);

    expect(instance.toolCalls()).toHaveLength(0);
    agent.toolCalls.set([{ id: 'call_1', name: 'get_weather', args: {}, status: 'pending' }]);
    expect(instance.toolCalls()).toBe(agent.toolCalls());
  });

  it('returns matched ToolCalls when message has tool_use content blocks', () => {
    const mockToolCalls: ToolCall[] = [
      { id: 'call_other', name: 'lookup', args: {}, status: 'complete', result: 'other' },
      { id: 'call_2', name: 'search', args: { query: 'test' }, status: 'complete', result: 'results' },
    ];
    const agent = mockAgent({ toolCalls: mockToolCalls });

    const msg: Message = {
      id: '2',
      role: 'assistant',
      content: '',
      blocks: [{ type: 'tool_use', id: 'call_2', name: 'search', args: { query: 'test' } }],
      delivery: staticDelivery('2'),
    };
    const { instance } = component(agent, msg);

    expect(instance.toolCalls()).toHaveLength(1);
    expect(instance.toolCalls()[0].id).toBe('call_2');
    expect(instance.toolCalls()[0].name).toBe('search');
  });

  it('toolCalls updates reactively when agent changes', () => {
    const emptyAgent = mockAgent();
    const loadedAgent = mockAgent({
      toolCalls: [{ id: 'call_3', name: 'calculator', args: {}, status: 'pending' }],
    });
    const { fixture, instance } = component(emptyAgent);

    expect(instance.toolCalls()).toHaveLength(0);
    fixture.componentRef.setInput('agent', loadedAgent);
    expect(instance.toolCalls()).toHaveLength(1);
  });

  it('lists a call the model is still writing as running, and renders it', () => {
    const agent = mockAgent({
      status: 'running',
      streamingToolCalls: [{ id: 'call_4', name: 'search', argsText: '{"query":"te', args: { query: 'te' } }],
    });
    const { fixture, instance } = component(agent);
    fixture.detectChanges();

    expect(instance.toolCalls()).toEqual([{ id: 'call_4', name: 'search', args: { query: 'te' }, status: 'running' }]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('chat-tool-activity')).toHaveLength(1);
  });
});

@Component({
  standalone: true,
  imports: [ChatToolCallsComponent, ChatToolCallTemplateDirective],
  template: `
    <chat-tool-calls [agent]="agent" [grouping]="grouping" [groupRelated]="groupRelated">
      @if (registerSearchWeb) {
        <ng-template chatToolCallTemplate="search_web" let-call>
          <span data-tpl="search_web">{{ call.name }}-{{ call.id }}</span>
        </ng-template>
      }
      @if (registerWildcard) {
        <ng-template chatToolCallTemplate="*" let-call>
          <span data-tpl="wildcard">{{ call.name }}-{{ call.id }}</span>
        </ng-template>
      }
    </chat-tool-calls>
  `,
})
class GroupingHost {
  agent!: Agent;
  grouping: 'auto' | 'none' = 'auto';
  groupRelated = false;
  registerSearchWeb = false;
  registerWildcard = false;
}

describe('ChatToolCallsComponent — grouping + per-tool templates', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GroupingHost] });
  });

  it('groups three sequential search_web calls into one strip', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'search_web', args: {}, status: 'complete', result: 'r' },
        { id: 'b', name: 'search_web', args: {}, status: 'complete', result: 'r' },
        { id: 'c', name: 'search_web', args: {}, status: 'complete', result: 'r' },
      ],
    });
    fixture.detectChanges();
    const strips = fixture.nativeElement.querySelectorAll('[data-group="true"]');
    expect(strips.length).toBe(1);
    expect(strips[0].textContent).toContain('Used 3 tools');
  });

  it('does not group when names differ', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'search_web', args: {}, status: 'complete', result: null },
        { id: 'b', name: 'read_file', args: {}, status: 'complete', result: null },
        { id: 'c', name: 'search_web', args: {}, status: 'complete', result: null },
      ],
    });
    fixture.detectChanges();
    const strips = fixture.nativeElement.querySelectorAll('[data-group="true"]');
    expect(strips.length).toBe(0);
    const cards = fixture.nativeElement.querySelectorAll('chat-tool-activity');
    expect(cards.length).toBe(3);
  });

  it('keeps custom templates between separate compact built-in groups', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.groupRelated = true;
    fixture.componentInstance.registerSearchWeb = true;
    fixture.componentInstance.agent = mockAgent({ toolCalls: [
      { id: 'a', name: 'read_file', args: {}, status: 'running' },
      { id: 'custom', name: 'search_web', args: {}, status: 'running' },
      { id: 'b', name: 'read_file', args: {}, status: 'running' },
    ] });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('[data-group="true"]')).toHaveLength(2);
    expect(root.querySelector('[data-tpl="search_web"]')!.closest('.ctc__group')).toBeNull();
  });


  it('does not group when [grouping]="none"', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.grouping = 'none';
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'search_web', args: {}, status: 'complete', result: null },
        { id: 'b', name: 'search_web', args: {}, status: 'complete', result: null },
      ],
    });
    fixture.detectChanges();
    const strips = fixture.nativeElement.querySelectorAll('[data-group="true"]');
    expect(strips.length).toBe(0);
  });

  it('routes each call through a per-tool template when registered', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.registerSearchWeb = true;
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'search_web', args: {}, status: 'complete', result: null },
        { id: 'b', name: 'search_web', args: {}, status: 'complete', result: null },
      ],
    });
    fixture.detectChanges();
    const tplNodes = fixture.nativeElement.querySelectorAll('[data-tpl="search_web"]');
    expect(tplNodes.length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('[data-group="true"]').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('chat-tool-activity').length).toBe(0);
  });

  it('falls back to wildcard "*" template when no per-tool template matches', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.registerWildcard = true;
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'read_file', args: {}, status: 'complete', result: null },
      ],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-tpl="wildcard"]').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('chat-tool-activity').length).toBe(0);
  });

  it('per-tool template wins over wildcard for matching name', () => {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.registerSearchWeb = true;
    fixture.componentInstance.registerWildcard = true;
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'search_web', args: {}, status: 'complete', result: null },
        { id: 'b', name: 'read_file', args: {}, status: 'complete', result: null },
      ],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-tpl="search_web"]').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('[data-tpl="wildcard"]').length).toBe(1);
  });
});

describe('ChatToolCallsComponent — group summaries', () => {
  it.each([
    ['search_web', 5, 'Used 5 tools'],
    ['search_files', 1, 'Used 1 tool'],
    ['generate_image', 3, 'Used 3 tools'],
    ['foo', 4, 'Used 4 tools'],
  ] as const)('counts completed %s calls without inferring resource types', (name, count, label) => {
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const toolCalls = Array.from({ length: count }, (_, index) => mkCall(name, String(index)));
    fixture.componentRef.setInput('agent', mockAgent({ toolCalls }));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const headers = root.querySelectorAll('[data-group="true"] .ctc__group-header');
    expect(headers).toHaveLength(1);
    expect(headers[0].textContent?.trim()).toBe(label);
  });
});

function makeStubAgent(toolCalls: ToolCall[]): Agent {
  return mockAgent({ toolCalls });
}

const mkCall = (name: string, id: string): ToolCall => ({
  id,
  name,
  args: {},
  status: 'complete',
  result: null,
});

@Component({
  standalone: true,
  imports: [ChatToolCallsComponent],
  template: `<chat-tool-calls [agent]="agent" [excludeToolNames]="excluded" />`,
})
class FilterHost {
  agent = makeStubAgent([
    mkCall('generate_a2ui_schema', 'tc-1'),
    mkCall('search_documents', 'tc-2'),
    mkCall('research', 'tc-3'),
  ]);
  excluded: readonly string[] = [];
}

describe('ChatToolCallsComponent — excludeToolNames filter', () => {
  it('renders all groups when excludeToolNames is empty (default)', () => {
    TestBed.configureTestingModule({ imports: [FilterHost] });
    const fx = TestBed.createComponent(FilterHost);
    fx.detectChanges();
    const text = fx.nativeElement.textContent ?? '';
    expect(text).toContain('search_documents');
    expect(text).toContain('research');
  });

  it('omits a group whose name is in excludeToolNames', () => {
    TestBed.configureTestingModule({ imports: [FilterHost] });
    const fx = TestBed.createComponent(FilterHost);
    fx.componentInstance.excluded = ['generate_a2ui_schema'];
    fx.detectChanges();
    const text = fx.nativeElement.textContent ?? '';
    expect(text).not.toContain('generate_a2ui_schema');
    expect(text).toContain('search_documents');
    expect(text).toContain('research');
  });

  it('omits ALL groups when every tool name is excluded', () => {
    TestBed.configureTestingModule({ imports: [FilterHost] });
    const fx = TestBed.createComponent(FilterHost);
    fx.componentInstance.excluded = [
      'generate_a2ui_schema',
      'search_documents',
      'research',
    ];
    fx.detectChanges();
    const text = fx.nativeElement.textContent?.trim() ?? '';
    expect(text).not.toContain('generate_a2ui_schema');
    expect(text).not.toContain('search_documents');
    expect(text).not.toContain('research');
  });
});

describe('ChatToolCallsComponent — breathing room before downstream content', () => {
  it('uses the 16px activity gap and leaves no gap when empty', () => {
    TestBed.configureTestingModule({ imports: [FilterHost] });
    const fx = TestBed.createComponent(FilterHost);
    fx.detectChanges();
    const host = fx.nativeElement.querySelector('chat-tool-calls') as HTMLElement;
    // jsdom preserves custom properties in computed styles instead of resolving lengths.
    expect(getComputedStyle(host).marginBlockEnd).toBe('var(--tplane-chat-space-4, 16px)');
    expect(getComputedStyle(host).display).toBe('block');
    const empty = TestBed.createComponent(FilterHost);
    empty.componentInstance.agent = mockAgent();
    empty.detectChanges();
    const emptyHost = empty.nativeElement.querySelector('chat-tool-calls') as HTMLElement;
    expect(emptyHost.childElementCount).toBe(0);
    expect(getComputedStyle(emptyHost).display).toBe('none');
  });
});

import type { Message as ChatMessage } from '../../agent';
import type { AgentSubagent } from '../../agent';

@Component({
  standalone: true,
  imports: [ChatToolCallsComponent],
  template: `<chat-tool-calls [agent]="agent" [message]="message" />`,
})
class SubagentHost {
  agent!: Agent;
  message?: ChatMessage;
}

describe('ChatToolCallsComponent — subagent cards anchored to spawning task call', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SubagentHost] });
  });

  it('renders a subagent card for the spawning task call and a tool-call card for the sibling', () => {
    const agent = mockAgent({
      
      toolCalls: [
        { id: 'call_t', name: 'task', args: {}, status: 'success' as never },
        { id: 'call_s', name: 'search', args: {}, status: 'success' as never },
      ],
    });
    const sub: AgentSubagent = {
      id: 'sub-child',
      toolCallId: 'call_t',
      name: 'research',
      status: 'running',
      messages: [{
        id: 'm1',
        role: 'assistant',
        content: 'hello from research',
        delivery: staticDelivery('m1'),
      }],
      toolCalls: [],
      state: {},
    };
    agent.subagents.set([sub]);

    const fixture = TestBed.createComponent(SubagentHost);
    fixture.componentInstance.agent = agent;
    fixture.componentInstance.message = {
      id: 'a1',
      role: 'assistant',
      content: '',
      toolCallIds: ['call_t', 'call_s'],
      delivery: staticDelivery('a1'),
    };
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('chat-subagent-card');
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain('research');

    // The sibling search call still renders a generic tool-call card.
    const toolCards = fixture.nativeElement.querySelectorAll('chat-tool-activity');
    expect(toolCards.length).toBe(1);

    // The task call does NOT render a generic tool-call card.
    const fullText = fixture.nativeElement.textContent ?? '';
    expect(fullText).toContain('search');
  });

  it('anchors the card by the AgentSubagent.toolCallId FIELD even when the child id differs', () => {
    // A backend names a child with its own id (e.g. `<toolCallId>-sub` for a
    // native subagent run) — only the child's toolCallId field is guaranteed
    // to match the spawning call.
    const agent = mockAgent({
      
      toolCalls: [
        { id: 'call_t', name: 'research_availability', args: {}, status: 'success' as never },
      ],
    });
    const sub: AgentSubagent = {
      id: 'sub-child',
      toolCallId: 'call_t',
      name: 'availability_researcher',
      status: 'running',
      messages: [{
        id: 'm1',
        role: 'assistant',
        content: 'checking calendars',
        delivery: staticDelivery('m1'),
      }],
      toolCalls: [],
      state: {},
    };
    agent.subagents.set([sub]);

    const fixture = TestBed.createComponent(SubagentHost);
    fixture.componentInstance.agent = agent;
    fixture.componentInstance.message = {
      id: 'a1',
      role: 'assistant',
      content: '',
      toolCallIds: ['call_t'],
      delivery: staticDelivery('a1'),
    };
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('chat-subagent-card');
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain('availability_researcher');
    // The spawning call renders AS the card, not as a generic tool-call chip.
    expect(fixture.nativeElement.querySelectorAll('chat-tool-activity').length).toBe(0);
  });

  it('renders two separate subagent cards for two task calls (not collapsed into one strip)', () => {
    const agent = mockAgent({
      
      toolCalls: [
        { id: 'call_t1', name: 'task', args: {}, status: 'success' as never },
        { id: 'call_t2', name: 'task', args: {}, status: 'success' as never },
      ],
    });
    const sub1: AgentSubagent = {
      id: 'sub1-child',
      toolCallId: 'call_t1',
      name: 'research_one',
      status: 'running',
      messages: [{
        id: 'm1',
        role: 'assistant',
        content: 'one',
        delivery: staticDelivery('m1'),
      }],
      toolCalls: [],
      state: {},
    };
    const sub2: AgentSubagent = {
      id: 'sub2-child',
      toolCallId: 'call_t2',
      name: 'research_two',
      status: 'running',
      messages: [{
        id: 'm2',
        role: 'assistant',
        content: 'two',
        delivery: staticDelivery('m2'),
      }],
      toolCalls: [],
      state: {},
    };
    agent.subagents.set([sub1, sub2]);

    const fixture = TestBed.createComponent(SubagentHost);
    fixture.componentInstance.agent = agent;
    fixture.componentInstance.message = {
      id: 'a1',
      role: 'assistant',
      content: '',
      toolCallIds: ['call_t1', 'call_t2'],
      delivery: staticDelivery('a1'),
    };
    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('chat-subagent-card');
    expect(cards.length).toBe(2);
    // Not collapsed into a grouped strip.
    expect(fixture.nativeElement.querySelectorAll('[data-group="true"]').length).toBe(0);
  });
});

describe('ChatToolCallsComponent — group header disclosure semantics', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GroupingHost] });
  });

  function renderTwoGroups() {
    const fixture = TestBed.createComponent(GroupingHost);
    fixture.componentInstance.agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'search_web', args: {}, status: 'complete', result: 'r' },
        { id: 'b', name: 'search_web', args: {}, status: 'complete', result: 'r' },
        { id: 'c', name: 'read_file', args: {}, status: 'complete', result: 'r' },
        { id: 'd', name: 'read_file', args: {}, status: 'complete', result: 'r' },
      ],
    });
    fixture.detectChanges();
    const headers = Array.from(
      fixture.nativeElement.querySelectorAll('.ctc__group-header'),
    ) as HTMLButtonElement[];
    return { fixture, headers };
  }

  it('reports collapsed state and controls nothing while collapsed', () => {
    const { headers } = renderTwoGroups();
    expect(headers).toHaveLength(2);
    for (const header of headers) {
      expect(header.getAttribute('aria-expanded')).toBe('false');
      expect(header.hasAttribute('aria-controls')).toBe(false);
    }
  });

  it('reports expanded state and points aria-controls at the rendered body', () => {
    const { fixture, headers } = renderTwoGroups();
    headers[0].click();
    fixture.detectChanges();

    expect(headers[0].getAttribute('aria-expanded')).toBe('true');
    const controls = headers[0].getAttribute('aria-controls');
    expect(controls).toBeTruthy();
    const body = fixture.nativeElement.querySelector(`#${controls}`) as HTMLElement | null;
    expect(body?.classList.contains('ctc__group-body')).toBe(true);
    expect(headers[1].getAttribute('aria-expanded')).toBe('false');
  });

  it('gives each group body a unique id', () => {
    const { fixture, headers } = renderTwoGroups();
    headers[0].click();
    headers[1].click();
    fixture.detectChanges();

    const ids = headers.map((header) => header.getAttribute('aria-controls'));
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) {
      expect(fixture.nativeElement.querySelector(`#${id}`)).toBeTruthy();
    }
  });

  it('gives the group header a focus ring and a target at least 24px tall', () => {
    renderTwoGroups();
    const css = Array.from(document.head.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');
    expect(css).toMatch(
      /\.tp-fold(\[[^\]]*\])?:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--tplane-chat-focus-ring\)/,
    );
    expect(css).toMatch(/\.tp-fold(\[[^\]]*\])?\s*\{[^}]*min-height:\s*26px/);
  });
});

@Component({
  standalone: true,
  imports: [ChatToolCallsComponent, ChatToolCallTemplateDirective],
  template: `
    <ng-template #supplied chatToolCallTemplate="search_web" let-call>
      <span data-tpl="input-search_web">{{ call.id }}</span>
    </ng-template>
    <ng-template #supplied chatToolCallTemplate="*" let-call>
      <span data-tpl="input-wildcard">{{ call.id }}</span>
    </ng-template>
    <chat-tool-calls [agent]="agent" grouping="none" [toolCallTemplates]="suppliedTemplates()">
      @if (registerOwnSearchWeb) {
        <ng-template chatToolCallTemplate="search_web" let-call>
          <span data-tpl="own-search_web">{{ call.id }}</span>
        </ng-template>
      }
    </chat-tool-calls>
  `,
})
class SuppliedTemplatesHost {
  agent: Agent = mockAgent({
    toolCalls: [
      { id: 'a', name: 'search_web', args: {}, status: 'complete', result: null },
      { id: 'b', name: 'read_file', args: {}, status: 'complete', result: null },
    ],
  });
  registerOwnSearchWeb = false;
  readonly suppliedTemplates = viewChildren('supplied', { read: ChatToolCallTemplateDirective });
}

describe('ChatToolCallsComponent — [toolCallTemplates] input', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SuppliedTemplatesHost] });
  });

  function render(registerOwn: boolean): HTMLElement {
    const fixture = TestBed.createComponent(SuppliedTemplatesHost);
    fixture.componentInstance.registerOwnSearchWeb = registerOwn;
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function rendered(host: HTMLElement): string[] {
    return [...host.querySelectorAll<HTMLElement>('chat-tool-calls [data-tpl]')]
      .map((el) => `${el.dataset['tpl']}:${el.textContent?.trim()}`);
  }

  it('dispatches calls to supplied named and wildcard templates', () => {
    expect(rendered(render(false))).toEqual(['input-search_web:a', 'input-wildcard:b']);
  });

  it('lets its own content-child templates override supplied ones by name', () => {
    expect(rendered(render(true))).toEqual(['own-search_web:a', 'input-wildcard:b']);
  });
});

describe('ChatToolCallsComponent — readable activity evidence', () => {
  it('lets groupSummary replace both the running label and the settled tool count', () => {
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const call = { id: 'a', name: 'read', args: {} };
    const agent = mockAgent({ toolCalls: [{ ...call, status: 'running' }] });
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('toolLabel', () => 'Checking references');
    fixture.componentRef.setInput('groupSummary', (_name: string, count: number) => `${count} reference`);
    fixture.detectChanges();
    const header: HTMLElement = fixture.nativeElement.querySelector('.ctc__group-header');
    expect(header.textContent?.trim()).toBe('1 reference');
    agent.toolCalls.set([{ ...call, status: 'complete', result: 'ok' }]);
    fixture.detectChanges();
    expect(header.textContent?.trim()).toBe('1 reference');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('1 complete');
  });

  it('defaults to one collapsed cross-name group and preserves label overrides and mixed active cues', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({
      toolCalls: [{ id: 'a', name: 'read', args: {}, status: 'running' }],
    });
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('toolLabel', () => 'Checking references');
    fixture.detectChanges();
    const header: HTMLButtonElement =
      fixture.nativeElement.querySelector('.ctc__group-header');
    expect(header.hidden).toBe(false);
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(header.textContent!.trim()).toBe('Checking references');
    expect(
      fixture.nativeElement.querySelector('.tp-tool-activity__progress')
    ).toBeNull();
    agent.toolCalls.update((calls) => [
      ...calls,
      {
        id: 'b',
        name: 'save',
        args: {},
        status: 'error',
        error: 'private diagnostic',
      },
    ]);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-group="true"]')
    ).toHaveLength(1);
    expect(header.querySelector('.tp-tool-activity__cue')!.textContent).toBe(
      'Failed'
    );
    expect(
      header
        .querySelector('.tp-tool-activity__label')!
        .getAttribute('data-active')
    ).toBe('true');
    fixture.componentRef.setInput('groupSummary', () => 'Preparing report');
    fixture.detectChanges();
    expect(header.querySelector('.tp-tool-activity__label')!.textContent).toBe(
      'Preparing report'
    );
    expect(header.querySelector('.tp-tool-activity__cue')!.textContent).toBe(
      'Failed'
    );
    const status = fixture.nativeElement.querySelector('[role="status"]');
    expect(status.classList.contains('tp-tool-activity__status')).toBe(true);
    expect(status.closest('[hidden]')).toBeNull();
    fixture.componentRef.setInput('groupRelated', false);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-group="true"]')
    ).toHaveLength(0);
  });

  it('projects authored outcomes once per call instead of invoking app callbacks for status counting', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({ toolCalls: ['a', 'b'].map(id => ({ id, name: 'read', args: {}, status: 'complete' as const, result: 'ok' })) });
    const outcome = vi.fn(() => ({ text: 'Reference checked' }));
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('toolOutcome', outcome);
    fixture.detectChanges();
    fixture.detectChanges();
    expect(outcome).toHaveBeenCalledTimes(2);
    agent.toolCalls.update(calls => calls.map(call => ({ ...call, result: 'new' })));
    fixture.detectChanges();
    expect(outcome).toHaveBeenCalledTimes(4);
  });
  it('retains group/member Details and focus when the first call changes through reordering', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const a: ToolCall = { id: 'a', name: 'query', status: 'running', args: {} }, b: ToolCall = { id: 'b', name: 'query', status: 'running', args: {} };
    const agent = mockAgent({ toolCalls: [a, b] });
    fixture.componentRef.setInput('agent', agent); fixture.detectChanges();
    fixture.nativeElement.querySelector('.ctc__group-header').click(); fixture.detectChanges();
    const group = fixture.nativeElement.querySelector('.ctc__group');
    const details: HTMLDetailsElement = fixture.nativeElement.querySelector('[data-tool-id="a"] details');
    details.open = true; const summary = details.querySelector('summary')!; summary.focus();
    agent.toolCalls.set([b, a]); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ctc__group')).toBe(group);
    expect(fixture.nativeElement.querySelector('[data-tool-id="a"] details')).toBe(details);
    expect(details.open).toBe(true);
    expect(document.activeElement).toBe(summary);
  });
  it('keeps opted-in related grouping consistent for one call and exposes concise progress', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput('agent', mockAgent({ toolCalls: [{ id: 'a', name: 'read', args: {}, status: 'running' }] }));
    fixture.componentRef.setInput('groupRelated', true);
    fixture.detectChanges();
    const header: HTMLButtonElement = fixture.nativeElement.querySelector('.ctc__group-header');
    expect(header.hidden).toBe(false);
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('1 running');
  });
  it('retains the first disclosure and focus when one related call grows to two', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({
      toolCalls: [{ id: 'a', name: 'query', status: 'running', args: {} }],
    });
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('groupRelated', true);
    fixture.detectChanges();
    const header: HTMLButtonElement = fixture.nativeElement.querySelector('.ctc__group-header');
    if (!header.hidden) { header.click(); fixture.detectChanges(); }
    const details: HTMLDetailsElement = fixture.nativeElement.querySelector(
      'chat-tool-activity details'
    );
    const summary = details.querySelector('summary')!;
    summary.focus();
    details.open = true;
    agent.toolCalls.update((calls) => [
      ...calls,
      { id: 'b', name: 'layout', status: 'running', args: {} },
    ]);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('chat-tool-activity details')
    ).toBe(details);
    expect(details.open).toBe(true);
    expect(document.activeElement).toBe(summary);
    expect(fixture.nativeElement.querySelector('.ctc__group-body').hidden).toBe(
      false
    );
  });
  it('renders the generic failure copy as a div alert with one paragraph in the inline group alert', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput(
      'agent',
      mockAgent({
        toolCalls: [
          { id: 'a', name: 'read', status: 'complete', args: {}, result: null },
          { id: 'b', name: 'save', status: 'error', args: {}, error: 'private' },
        ],
      })
    );
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const alerts = root.querySelectorAll<HTMLElement>('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].tagName).toBe('DIV');
    expect(alerts[0].closest('.ctc__group-body')).toBeNull();
    expect(alerts[0].classList.contains('tp-tool-activity__error')).toBe(true);
    expect(
      Array.from(alerts[0].querySelectorAll('p')).map((p) => p.textContent!.trim())
    ).toEqual(['Some tools could not finish.']);
    expect(root.querySelector('.ctc__group-header')!.textContent).toContain(
      'Used 2 tools · 1 failed'
    );
  });
  it('keeps an error-only diagnostic in Details and a safe failure outside', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput(
      'agent',
      mockAgent({
        toolCalls: [
          {
            id: 'bad',
            name: 'query_private',
            status: 'error',
            args: {},
            error: 'diagnostic only',
          },
        ],
      })
    );
    fixture.detectChanges();
    const details = fixture.nativeElement.querySelector('details');
    expect(details?.textContent).toContain('diagnostic only');
    expect(details?.open).toBe(false);
    expect(
      fixture.nativeElement.querySelector('[role=alert]')?.closest('details')
    ).toBeNull();
  });
  it('opts into mixed-name grouping, keeps expansion by first call id and preserves none', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({
      toolCalls: [
        { id: 'a', name: 'query', status: 'running', args: {} },
        { id: 'b', name: 'layout', status: 'running', args: {} },
      ],
    });
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('groupRelated', true);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-group=true]')
    ).toHaveLength(1);
    const button = fixture.nativeElement.querySelector('.ctc__group-header');
    button.click();
    fixture.detectChanges();
    const inner = fixture.nativeElement.querySelector(
      'chat-tool-activity details'
    );
    inner.open = true;
    agent.toolCalls.update((calls) => [
      ...calls,
      { id: 'c', name: 'other', status: 'complete', args: {}, result: null },
    ]);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('chat-tool-activity details')
    ).toBe(inner);
    expect(inner.open).toBe(true);
    fixture.componentRef.setInput('grouping', 'none');
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelectorAll('[data-group=true]')
    ).toHaveLength(0);
  });
});

@Component({
  standalone: true,
  imports: [ChatToolCallsComponent, ChatToolCallTemplateDirective, ChatToolResultTemplateDirective],
  template: `
    <chat-tool-calls
      [agent]="agent"
      [groupRelated]="groupRelated"
      [toolOutcome]="outcome"
      [toolResultTemplates]="suppliedList()"
    >
      @if (withResult) {
        <ng-template chatToolResultTemplate="*" let-activity>
          <span data-slot="any">{{ activity.id }}:{{ activity.phase }}</span>
          @if (activity.phase === 'error') {
            <button type="button">Retry {{ activity.id }}</button>
          }
        </ng-template>
      }
      @if (withNamed) {
        <ng-template chatToolResultTemplate="read_reference" let-activity>
          <span data-slot="named">{{ activity.id }}</span>
        </ng-template>
      }
      @if (withCallTemplate) {
        <ng-template chatToolCallTemplate="read_reference" let-call>
          <span data-slot="call">{{ call.id }}</span>
        </ng-template>
      }
    </chat-tool-calls>
    <ng-template #supplied chatToolResultTemplate="read_reference" let-activity>
      <span data-slot="supplied">{{ activity.id }}</span>
    </ng-template>
  `,
})
class ResultSlotHost {
  agent: Agent = mockAgent();
  groupRelated = true;
  withResult = true;
  withNamed = false;
  withCallTemplate = false;
  outcome: ((activity: ToolActivityInfo) => ToolActivityOutcome | undefined) | undefined;
  readonly suppliedTemplates = viewChildren('supplied', { read: ChatToolResultTemplateDirective });
  suppliedList() {
    return this.withSupplied ? this.suppliedTemplates() : [];
  }
  withSupplied = false;
}

describe('ChatToolCallsComponent — app-declared tool failures and result slot', () => {
  const calls = (results: readonly PlainValue[]): ToolCall[] =>
    results.map((result, i) => ({
      id: `c${i}`,
      name: 'read_reference',
      args: {},
      status: 'complete' as const,
      result,
    }));
  const failB = (activity: ToolActivityInfo): ToolActivityOutcome | undefined =>
    activity.id === 'c1' ? { status: 'failed', text: 'Reference B is unavailable.' } : undefined;
  function setup(
    results: readonly PlainValue[],
    configure: (host: ResultSlotHost) => void = () => undefined
  ) {
    TestBed.configureTestingModule({ imports: [ResultSlotHost] });
    const fixture = TestBed.createComponent(ResultSlotHost);
    const host = fixture.componentInstance;
    host.agent = mockAgent({ toolCalls: calls(results) });
    configure(host);
    fixture.detectChanges();
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement, host };
  }

  it('partial failure shows one Complete and one Failed row', () => {
    const { root } = setup(['ok', { recoverable: true, error: 'x' }], (h) => {
      h.withResult = false;
      h.outcome = failB;
    });
    expect(root.querySelector('.ctc__group-header')!.textContent).toContain('Used 2 tools · 1 failed');
    expect(root.querySelector('[role="status"]')!.textContent!.trim()).toBe(
      'Used 2 tools · 1 failed. 1 complete · 1 failed.'
    );
    const alert = root.querySelector('div[role="alert"].tp-tool-activity__error')!;
    expect(alert.textContent!.trim()).toBe('Reference B is unavailable.');
    expect(alert.closest('.ctc__group-body')).toBeNull();
    const rowB = root.querySelector('chat-tool-activity [data-tool-id="c1"], [data-tool-id="c1"]')!;
    expect(rowB.getAttribute('data-phase')).toBe('error');
    expect(root.querySelector('[data-tool-id="c0"]')!.getAttribute('data-phase')).toBe('complete');
    expect(rowB.querySelector('details')!.textContent).toContain('"recoverable": true');
  });

  it.each([
    ['a single call with groupRelated off', ['ok'], false, 'auto', 'c0'],
    ['grouping none', ['ok', { recoverable: true, error: 'x' }], true, 'none', 'c1'],
  ] as const)('ungrouped failure (%s) shows exactly one alert with the failure text', (_, results, groupRelated, grouping, failedId) => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput('agent', mockAgent({ toolCalls: calls(results) }));
    fixture.componentRef.setInput('groupRelated', groupRelated);
    fixture.componentRef.setInput('grouping', grouping);
    fixture.componentRef.setInput('toolOutcome', (activity: ToolActivityInfo): ToolActivityOutcome | undefined =>
      activity.id === failedId ? { status: 'failed', text: 'Reference B is unavailable.' } : undefined
    );
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const alerts = root.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent!.trim()).toBe('Reference B is unavailable.');
    expect(root.textContent).not.toContain('Some tools could not finish');
  });

  it('a throwing toolOutcome leaves the call complete', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { root } = setup(['ok', 'ok2'], (h) => {
      h.withResult = false;
      h.outcome = (activity) => {
        if (activity.id === 'c1') throw new Error('boom');
        return undefined;
      };
    });
    expect(root.querySelector('.ctc__group-header')!.textContent).toContain('Used 2 tools');
    expect(root.querySelector('.ctc__group-header')!.textContent).not.toContain('failed');
    expect(
      [...root.querySelectorAll('.tp-tool-activity')].map((el) => el.getAttribute('data-phase'))
    ).toEqual(['complete', 'complete']);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('falsy literal results stay complete', () => {
    const { root } = setup([false, 0, '', [], null], (h) => {
      h.withResult = false;
      h.outcome = () => undefined;
    });
    expect(root.querySelector('.ctc__group-header')!.textContent).toContain('Used 5 tools');
    expect(
      [...root.querySelectorAll('.tp-tool-activity')].map((el) => el.getAttribute('data-phase'))
    ).toEqual(['complete', 'complete', 'complete', 'complete', 'complete']);
    expect(
      [...root.querySelectorAll('.tp-tool-activity details dd:last-of-type pre')].map((el) => el.textContent)
    ).toEqual(['false', '0', '', '[]', 'null']);
  });

  it('chatToolResultTemplate renders outside the collapsed group with the resolved activity', () => {
    const { root } = setup(['ok', { recoverable: true, error: 'x' }], (h) => {
      h.outcome = failB;
    });
    const body = root.querySelector('.ctc__group-body') as HTMLElement;
    expect(body.hidden).toBe(true);
    const buttons = root.querySelectorAll('button');
    const retry = [...buttons].filter((b) => b.textContent!.trim() === 'Retry c1');
    expect(retry).toHaveLength(1);
    expect(body.contains(retry[0])).toBe(false);
    expect(retry[0].closest('[data-tool-id]')!.getAttribute('data-tool-id')).toBe('c1');
    expect(retry[0].closest('.tp-tool-activity__results')).toBeTruthy();
    const seen = [...root.querySelectorAll('[data-slot="any"]')].map((el) => el.textContent);
    expect(seen).toEqual(['c0:complete', 'c1:error']);
  });

  it('renders no results container without a matching template', () => {
    const { root } = setup(['ok'], (h) => {
      h.withResult = false;
    });
    expect(root.querySelector('.tp-tool-activity__results')).toBeNull();
  });

  it('chatToolResultTemplate renders inside the call row when ungrouped', () => {
    const { root } = setup(['ok', 'bad'], (h) => {
      h.groupRelated = false;
      h.agent = mockAgent({
        toolCalls: [
          { id: 'c0', name: 'other_tool', args: {}, status: 'complete', result: 'ok' },
          { id: 'c1', name: 'read_reference', args: {}, status: 'complete', result: 'bad' },
        ],
      });
      h.outcome = failB;
    });
    const button = [...root.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Retry c1')!;
    expect(button.closest('.tp-tool-activity')!.getAttribute('data-tool-id')).toBe('c1');
  });

  it('a name template beats "*" for that tool', () => {
    const { root } = setup(['ok'], (h) => {
      h.withNamed = true;
    });
    expect(root.querySelector('[data-slot="named"]')).toBeTruthy();
    expect(root.querySelector('[data-slot="any"]')).toBeNull();
  });

  it('content-child result templates beat supplied ones for the same name', () => {
    const { root } = setup(['ok'], (h) => {
      h.withResult = false;
      h.withNamed = true;
      h.withSupplied = true;
    });
    expect(root.querySelector('[data-slot="named"]')).toBeTruthy();
    expect(root.querySelector('[data-slot="supplied"]')).toBeNull();
  });

  it('supplied result templates render when no content child matches', () => {
    const { root } = setup(['ok'], (h) => {
      h.withResult = false;
      h.withSupplied = true;
    });
    expect(root.querySelector('[data-slot="supplied"]')).toBeTruthy();
  });

  it('tools with a chatToolCallTemplate keep full replacement and get no result template', () => {
    const { root } = setup(['ok'], (h) => {
      h.withCallTemplate = true;
    });
    expect(root.querySelector('[data-slot="call"]')).toBeTruthy();
    expect(root.querySelector('[data-slot="any"]')).toBeNull();
    expect(root.querySelector('.tp-tool-activity__results')).toBeNull();
  });

  it('renders identical failure text from two failed calls once in the group alert', () => {
    const { root } = setup(['a', 'b'], (h) => {
      h.withResult = false;
      h.outcome = () => ({ status: 'failed', text: 'Reference is unavailable.' });
    });
    const paragraphs = root.querySelectorAll('div[role="alert"].tp-tool-activity__error > p');
    expect([...paragraphs].map((p) => p.textContent!.trim())).toEqual(['Reference is unavailable.']);
  });

  it('does not re-run toolOutcome on repeated change detection', () => {
    const outcome = vi.fn(failB);
    const { fixture } = setup(['ok', 'bad'], (h) => {
      h.withResult = false;
      h.outcome = outcome;
    });
    const before = outcome.mock.calls.length;
    const root = fixture.nativeElement as HTMLElement;
    // Toggling a signal the template reads re-renders the OnPush view
    // without changing the tool calls.
    (root.querySelector('.ctc__group-header') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('.ctc__group-header')!.getAttribute('aria-expanded')).toBe('true');
    (root.querySelector('.ctc__group-header') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(outcome.mock.calls.length).toBe(before);
  });
});

describe('ChatToolCallsComponent — call-specific labels', () => {
  it('passes each call its own arguments so repeated calls get distinct labels', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const toolLabel = vi.fn((name: string, args?: unknown) =>
      name === 'read' ? `Read ${(args as { ref: string }).ref}` : undefined
    );
    fixture.componentRef.setInput('agent', mockAgent({
      toolCalls: [
        { id: 'a', name: 'read', args: { ref: 'toSorted' }, status: 'complete', result: 'ok' },
        { id: 'b', name: 'read', args: { ref: 'toReversed' }, status: 'complete', result: 'ok' },
      ],
    }));
    fixture.componentRef.setInput('toolLabel', toolLabel);
    fixture.detectChanges();
    expect(toolLabel).toHaveBeenCalledWith('read', { ref: 'toSorted' });
    const headings = Array.from(
      fixture.nativeElement.querySelectorAll('.tp-tool-activity__heading > .tp-tool-activity__label') as NodeListOf<HTMLElement>
    ).map((el) => el.textContent);
    expect(headings).toEqual(['Read toSorted', 'Read toReversed']);
  });
  it('keeps the failure message out of grouped rows', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput('agent', mockAgent({
      toolCalls: [
        { id: 'a', name: 'read', args: { ref: 'A' }, status: 'complete', result: 'ok' },
        { id: 'b', name: 'read', args: { ref: 'B' }, status: 'error', error: 'boom' },
      ],
    }));
    fixture.detectChanges();
    const body: HTMLElement = fixture.nativeElement.querySelector('.ctc__group-body');
    expect(body.querySelector('[role="alert"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[role="alert"]')).toHaveLength(1);
  });
});

describe('ChatToolCallsComponent — stopped call', () => {
  it('shows a call the session answered for a stop as stopped, not failed', () => {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput('agent', mockAgent({
      toolCalls: [{ id: 'a', name: 'read', args: {}, status: 'error', error: STOPPED_TOOL_RESULT }],
    }));
    fixture.detectChanges();
    const activity: HTMLElement = fixture.nativeElement.querySelector('[data-phase]');
    expect(activity.getAttribute('data-phase')).toBe('stopped');
    expect(activity.textContent).toContain('Stopped');
    expect(activity.textContent).not.toContain('Failed');
    expect(fixture.nativeElement.querySelectorAll('[role="alert"]')).toHaveLength(0);
  });
});

describe('ChatToolCallsComponent — progress view', () => {
  const running = (): ToolCall[] => [
    { id: 'a', name: 'read', args: { ref: 'toSorted' }, status: 'complete', result: 'ok' },
    { id: 'b', name: 'read', args: { ref: 'toReversed' }, status: 'running' },
    { id: 'c', name: 'save', args: {}, status: 'pending' },
  ];
  function render(calls: ToolCall[], isLoading = true) {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({ toolCalls: calls, status: isLoading ? 'running' : 'idle' });
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('toolLabel', (name: string, args?: unknown) =>
      name === 'read' ? `Reading ${(args as { ref: string }).ref}` : 'Saving note'
    );
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    return { fixture, agent, root };
  }
  afterEach(() => vi.useRealTimers());

  it('collapsed: names the current step with the activity indicator, then elapsed time and Stop', () => {
    vi.useFakeTimers();
    const { fixture, agent, root } = render(running());
    const label = root.querySelector('.ctc__group-header .tp-tool-activity__label')!;
    expect(label.textContent!.trim()).toBe('Reading toReversed');
    expect(label.getAttribute('data-active')).toBe('true');
    expect(root.querySelector('.ctc__group-elapsed')!.textContent!.trim()).toBe('0s');
    vi.advanceTimersByTime(65_000);
    fixture.detectChanges();
    expect(root.querySelector('.ctc__group-elapsed')!.textContent!.trim()).toBe('1m 05s');
    const stop = root.querySelector<HTMLButtonElement>('.ctc__group-stop')!;
    expect(stop.textContent!.trim()).toBe('Stop');
    expect(stop.closest('.ctc__group-header')).toBeNull();
    stop.click();
    expect(agent.stopCount).toBe(1);
  });

  it('expanded: a static count heading and the activity indicator on the current row only', () => {
    const { fixture, root } = render(running());
    root.querySelector<HTMLButtonElement>('.ctc__group-header')!.click();
    fixture.detectChanges();
    const label = root.querySelector('.ctc__group-header .tp-tool-activity__label')!;
    expect(label.textContent!.trim()).toBe('Working · 1 of 3 done');
    expect(label.getAttribute('data-active')).toBe('false');
    const active = Array.from(root.querySelectorAll('.ctc__group-body [data-active="true"]'));
    expect(active.map((el) => el.textContent!.trim())).toEqual(['Reading toReversed']);
    expect(root.querySelector('.ctc__group-stop')).not.toBeNull();
  });

  it('keeps the live region on the current step while expanded', () => {
    const { fixture, root } = render(running());
    root.querySelector<HTMLButtonElement>('.ctc__group-header')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')!.textContent).toContain('Reading toReversed');
  });

  it('finished: settles to the used line with no elapsed time or Stop', () => {
    const { root } = render(
      running().map((call) => ({ ...call, status: 'complete' as const, result: 'ok' })),
      false
    );
    expect(root.querySelector('.ctc__group-header .tp-tool-activity__label')!.textContent!.trim()).toBe('Used 3 tools');
    expect(root.querySelector('.ctc__group-elapsed')).toBeNull();
    expect(root.querySelector('.ctc__group-stop')).toBeNull();
  });

  it('offers no Stop when the agent is idle', () => {
    const { root } = render(running(), false);
    expect(root.querySelector('.ctc__group-stop')).toBeNull();
  });
});

describe('ChatToolCallsComponent — sources under their call', () => {
  const reads: ToolCall[] = ['signals', 'effects'].map((topic, i) => ({
    id: `c${i}`,
    name: 'read_reference',
    args: { topic },
    status: 'complete' as const,
    result: 'ok',
  }));
  const outcome = (activity: ToolActivityInfo): ToolActivityOutcome => ({
    text: `Read ${activity.id}`,
    sources: [{ title: `Guide ${activity.id}`, url: `https://angular.dev/guide/${activity.id}` }],
  });
  function render() {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    fixture.componentRef.setInput('agent', mockAgent({ toolCalls: reads }));
    fixture.componentRef.setInput('groupRelated', true);
    fixture.componentRef.setInput('toolOutcome', outcome);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const expand = () => {
      (root.querySelector('.ctc__group-header') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { root, expand };
  }
  const linksIn = (el: Element | null) => [...(el?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'));
  const belowGroup = (root: HTMLElement) => root.querySelector('.ctc__group-body')!.parentElement!.parentElement!.querySelector(':scope > chat-tool-outcomes');

  it('lists every source below a collapsed group', () => {
    const { root } = render();
    expect(linksIn(belowGroup(root))).toEqual(['https://angular.dev/guide/c0', 'https://angular.dev/guide/c1']);
  });

  it('moves each source under the row that produced it once the group is open', () => {
    const { root, expand } = render();
    expand();
    const first = root.querySelector('[data-tool-id="c0"] .tp-step-body')!;
    expect(linksIn(first)).toEqual(['https://angular.dev/guide/c0']);
    expect(getComputedStyle(first).marginInlineStart).toBe('28px');
    expect(linksIn(root.querySelector('[data-tool-id="c1"]'))).toEqual(['https://angular.dev/guide/c1']);
    // The result text stays below the group; its sources do not repeat there.
    const below = belowGroup(root);
    expect(linksIn(below)).toEqual([]);
    expect(below!.textContent).toContain('Read c0');
  });

  it('keeps result text out of the rows', () => {
    const { root, expand } = render();
    expand();
    expect(root.querySelector('[data-tool-id="c0"]')!.textContent).not.toContain('Read c0');
  });
});

describe('ChatToolCallsComponent — upcoming steps from a declared plan', () => {
  const calls: ToolCall[] = [
    { id: 'a', name: 'read', args: { ref: 'toSorted' }, status: 'complete', result: 'ok' },
    { id: 'b', name: 'read', args: { ref: 'toReversed' }, status: 'running' },
  ];
  const declared: readonly AgentPlanStep[] = [
    { label: 'Read toSorted', status: 'completed' },
    { label: 'Read toReversed', status: 'in_progress' },
    { label: 'Compare the two', status: 'pending' },
    { label: 'Write the note', status: 'pending' },
  ];
  function render(plan: readonly AgentPlanStep[] | null = declared, toolCalls = calls, isLoading = true) {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({ toolCalls, status: isLoading ? 'running' : 'idle', plan: plan ?? undefined });
    fixture.componentRef.setInput('agent', agent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    (root.querySelector('.ctc__group-header') as HTMLButtonElement).click();
    fixture.detectChanges();
    return { fixture, root, agent };
  }
  const steps = (root: HTMLElement) => [...root.querySelectorAll('.ctc__plan-step')].map((p) => p.textContent!.trim());

  it('lists the pending steps after the calls while the group runs', () => {
    const { root } = render();
    expect(steps(root)).toEqual(['Compare the two', 'Write the note']);
    const step = root.querySelector('.ctc__plan-step')!;
    expect(step.closest('.ctc__group-body')).toBeTruthy();
    expect(step.previousElementSibling?.tagName.toLowerCase()).toBe('chat-tool-activity');
  });

  it('follows the plan as steps finish', () => {
    const { fixture, root, agent } = render();
    agent.plan.update((p) => p!.map((s) => (s.label === 'Compare the two' ? { ...s, status: 'in_progress' as const } : s)));
    fixture.detectChanges();
    expect(steps(root)).toEqual(['Write the note']);
  });

  it('shows no upcoming steps without a plan', () => {
    const { root, agent } = render(null);
    expect(agent.plan()).toBeUndefined();
    expect(steps(root)).toEqual([]);
  });

  it('shows no upcoming steps once the group has finished', () => {
    const done: ToolCall[] = calls.map((c) => ({ ...c, status: 'complete' as const, result: 'ok' }));
    const { root } = render([{ label: 'Compare the two', status: 'pending' }], done, false);
    expect(steps(root)).toEqual([]);
  });
});

describe('ChatToolCallsComponent — a client tool after its message completed', () => {
  // A browser client tool runs after the model message that requested it has finished.
  const message: Message = {
    id: 'm',
    role: 'assistant',
    content: '',
    toolCallIds: ['a', 'b'],
    delivery: completeDelivery('g', 'success'),
  };
  const calls = (): ToolCall[] => [
    { id: 'a', name: 'read', args: {}, status: 'complete', result: 'ok' },
    { id: 'b', name: 'confirm', args: {}, status: 'running' },
  ];
  function render(isLoading: boolean) {
    TestBed.configureTestingModule({ imports: [ChatToolCallsComponent] });
    const fixture = TestBed.createComponent(ChatToolCallsComponent);
    const agent = mockAgent({ toolCalls: calls(), status: isLoading ? 'running' : 'idle' });
    fixture.componentRef.setInput('agent', agent);
    fixture.componentRef.setInput('message', message);
    fixture.detectChanges();
    return { fixture, agent, root: fixture.nativeElement as HTMLElement };
  }

  it('reads as running, with the progress view, while the agent works', () => {
    const { root } = render(true);
    expect(root.textContent!.toLowerCase()).not.toContain('status unavailable');
    expect(root.querySelector('.ctc__group-header .tp-tool-activity__label')!.getAttribute('data-active')).toBe('true');
    expect(root.querySelector('.ctc__group-elapsed')).not.toBeNull();
    expect(root.querySelector('.ctc__group-stop')).not.toBeNull();
  });

  it('reads Status unavailable once the agent settles with the call still running', () => {
    const { fixture, agent, root } = render(true);
    agent.status.set('idle');
    fixture.detectChanges();
    expect(root.textContent).toContain('status unavailable');
    expect(root.querySelector('.ctc__group-elapsed')).toBeNull();
  });
});

describe('ChatToolCallsComponent — a child agent that names no spawning call', () => {
  const user = (id: string): Message => ({ id, role: 'user', content: 'go', delivery: staticDelivery(id) });
  const assistant = (id: string, toolCallIds: string[] = []): Message => ({
    id, role: 'assistant', content: '', toolCallIds, delivery: staticDelivery(id),
  });
  const first = assistant('first', ['call_s']);
  const second = assistant('second');
  const earlier = assistant('earlier');

  function render(message: Message | undefined, subagents: readonly AgentSubagent[]) {
    TestBed.configureTestingModule({ imports: [SubagentHost] });
    const agent = mockAgent({
      messages: [user('u0'), earlier, user('u1'), first, second],
      toolCalls: [{ id: 'call_s', name: 'search', args: {}, status: 'complete', result: 'ok' }],
      subagents,
    });
    const fixture = TestBed.createComponent(SubagentHost);
    fixture.componentInstance.agent = agent;
    fixture.componentInstance.message = message;
    fixture.detectChanges();
    return { fixture, agent, root: fixture.nativeElement as HTMLElement };
  }
  const loose: AgentSubagent = { id: 'loose', name: 'unrelated_researcher', status: 'running', messages: [], toolCalls: [] };

  it('follows the calls of the first assistant message of the latest turn', () => {
    const { root } = render(first, [loose]);
    const cards = root.querySelectorAll('chat-subagent-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('unrelated_researcher');
    const activity = root.querySelector('chat-tool-activity')!;
    expect(activity).not.toBeNull();
    // After the message's own call, not before it.
    expect(activity.compareDocumentPosition(cards[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([
    ['a later assistant message of the same turn', second],
    ['an assistant message of an earlier turn', earlier],
  ])('is not shown under %s', (_label, message) => {
    const { root } = render(message, [loose]);
    expect(root.querySelectorAll('chat-subagent-card')).toHaveLength(0);
  });

  it('is not shown without a message, where the view lists the agent-wide calls', () => {
    const { root } = render(undefined, [loose]);
    expect(root.querySelectorAll('chat-subagent-card')).toHaveLength(0);
    expect(root.querySelectorAll('chat-tool-activity')).toHaveLength(1);
  });

  it('keeps an anchored child on its call and leaves a nested child to its parent', () => {
    const anchored: AgentSubagent = { id: 'anchored', toolCallId: 'call_s', name: 'anchored_one', status: 'running', messages: [], toolCalls: [] };
    const nested: AgentSubagent = { id: 'nested', parentId: 'anchored', name: 'nested_one', status: 'running', messages: [], toolCalls: [] };
    const { root } = render(first, [anchored, nested, loose]);
    const names = Array.from(root.querySelectorAll('chat-subagent-card .sac__name')).map((n) => n.textContent);
    expect(names).toEqual(['anchored_one', 'unrelated_researcher']);
    expect(root.querySelectorAll('chat-tool-activity')).toHaveLength(0);
  });

  it('appears on a message with no calls of its own, and leaves when the child is gone', () => {
    const { fixture, agent, root } = render(first, []);
    agent.toolCalls.set([]);
    agent.subagents.set([loose]);
    fixture.detectChanges();
    expect(root.querySelectorAll('chat-subagent-card')).toHaveLength(1);
    agent.subagents.set([]);
    fixture.detectChanges();
    expect(root.querySelectorAll('chat-subagent-card')).toHaveLength(0);
  });
});
