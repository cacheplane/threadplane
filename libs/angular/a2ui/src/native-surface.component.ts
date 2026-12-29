import {
  Component,
  ChangeDetectionStrategy,
  input,
  computed,
  signal,
  effect,
  inject,
  ElementRef,
  afterRenderEffect,
  DestroyRef,
  reflectComponentType,
  ViewEncapsulation,
  type Type,
  type InputSignal,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { ɵcreateRenderDevtoolsReporter } from '@threadplane/angular/chat';
import { MarkdownComponent } from '@threadplane/angular/markdown';
import { ɵinjectChatRootStyles } from '@threadplane/angular/chat/shared';
import { createA2uiTextSnapshot } from '@threadplane/content/markdown';
import type { Spec } from '@json-render/core';
import { a2uiBasicCatalog } from './catalog/index';
import { ModalTriggerDirective } from './catalog/modal-trigger.directive';
import {
  ɵRENDER_DEVTOOLS,
  type ɵRenderResolution,
  RENDER_HOST,
  RenderSpecComponent,
  toRenderRegistry,
  type ViewRegistry,
  type RenderHost,
} from '@threadplane/angular/render';
import {
  bindA2uiAttributes,
  basicCatalogId,
  type A2uiRuntime,
  type A2uiNode,
  type Json,
} from '@threadplane/a2ui/v1';

/** A catalog-specific component receives its resolved node and the spec for rendering slots. */
export interface A2uiV1View {
  readonly node: InputSignal<A2uiNode>;
  readonly spec: InputSignal<Spec>;
}
/** Native views indexed first by catalog ID and then by component name. */
export type A2uiV1Catalogs = Readonly<
  Record<string, Readonly<Record<string, Type<A2uiV1View>>>>
>;

@Component({
  selector: 'a2ui-v1-markdown',
  standalone: true,
  imports: [MarkdownComponent],
  styles: `
    @layer tplane-a2ui {
      threadplane-markdown {
        --tplane-chat-font-size: var(--a2ui-typography-body-size);
        --tplane-chat-line-height: var(--a2ui-typography-body-line-height);
        --tplane-chat-text: currentColor;
      }
      .a2ui-text-caption {
        --tplane-chat-font-size: var(--a2ui-typography-caption-size);
        --tplane-chat-line-height: var(--a2ui-typography-caption-line-height);
        --tplane-chat-text: var(--a2ui-caption);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template:
    "<threadplane-markdown [class]=\"variant()==='caption'?'a2ui-text-caption':'a2ui-text-body'\" [snapshot]=\"snapshot()\" />",
})
class FormattedText {
  readonly text = input.required<string>();
  readonly variant = input<string>();
  readonly snapshot = computed(() => createA2uiTextSnapshot(this.text()));
}
const nativeViews = a2uiBasicCatalog();
const flowContainers = new Set(['Column', 'Row', 'List', 'Card', 'Button']);

@Component({
  selector: 'a2ui-v1-node',
  standalone: true,
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Not a style attribute: a strict Content Security Policy blocks those.
  styles: ':host { display: contents; }',
  host: {
    '[attr.data-a2ui-id]': 'nativeNode()?.id',
    '[attr.aria-live]': 'nativeNode()?.accessibility?.live',
    '[attr.aria-hidden]': 'nativeNode()?.accessibility?.hidden || null',
    '[attr.inert]': 'nativeNode()?.accessibility?.hidden ? "" : null',
  },
  providers: [
    {
      provide: RENDER_HOST,
      useFactory: (): RenderHost => {
        const host = inject(NodeView);
        return {
          set: (key, value) => {
            if (key === 'value') host.node()?.edit(value as Json);
          },
          emit: () => host.press(),
          result: () => undefined,
        };
      },
    },
  ],
  template: `<ng-container *ngComponentOutlet="view(); inputs: inputs()" />
    @for (hint of hints(); track $index) {
    <span class="a2ui-text-caption">{{ hint }}</span>
    }`,
})
class NodeView {
  private readonly parent = inject(A2uiV1SurfaceComponent);
  private readonly trigger = inject(ModalTriggerDirective, { optional: true });
  readonly key = input.required<string>();
  readonly spec = input.required<Spec>();
  readonly node = computed(() => this.parent.tree()?.nodes.get(this.key()));
  readonly nativeView = computed(() => {
    const node = this.node();
    const catalogs = this.parent.catalogs();
    if (
      !node?.occupiesLayout ||
      !node.catalogId ||
      !Object.hasOwn(catalogs, node.catalogId)
    )
      return null;
    const views = catalogs[node.catalogId];
    return Object.hasOwn(views, node.type) ? views[node.type] : null;
  });
  readonly nativeNode = computed(() =>
    this.nativeView() ? this.node() : null
  );
  readonly hints = computed(() => {
    const hints = this.node()?.props['hints'];
    return Array.isArray(hints)
      ? hints.filter((h) => typeof h === 'string')
      : [];
  });
  readonly view = computed(() => {
    const node = this.node();
    if (!node?.occupiesLayout) return null;
    if (this.nativeView()) return this.nativeView();
    if (
      node.type === 'Modal' &&
      node.catalogId === basicCatalogId &&
      !node.slots['trigger']?.[0]?.occupiesLayout
    )
      return null;
    if (!node.acceptsUnqualifiedView && node.catalogId !== basicCatalogId)
      return null;
    const component = this.parent.registry().getEntry(node.type)?.component;
    if (
      node.type === 'Text' &&
      component === nativeViews['Text'] &&
      node.props['markdown']
    )
      return FormattedText;
    return component ?? null;
  });
  readonly inputs = computed(() => {
    const node = this.node(),
      view = this.view();
    if (!node || !view) return {};
    if (this.nativeView()) return { node, spec: this.spec() };
    const bindings = node.editable ? { value: 'value' } : {};
    // Don't create an empty render-element for pending flow children.
    // Tabs, modals and custom views can depend on exact slot positions.
    const children =
      flowContainers.has(node.type) && view === nativeViews[node.type]
        ? node.children.filter((child) => child.occupiesLayout)
        : node.children;
    // A local dialog can still be inspected in a replay with no event sender.
    // Its Button remains subject to validation and the runtime gates dispatch.
    const localTrigger =
      view === nativeViews['Button'] && this.trigger?.expanded() !== undefined;
    const values: Record<string, unknown> = {
      ...node.props,
      bindings,
      _bindings: bindings,
      disabled: node.type === 'ChoicePicker'
        ? !node.editable
        : localTrigger
        ? node.state !== 'resolved' ||
          node.props['disabled'] === true ||
          node.props['isValid'] === false ||
          node.errors.length > 0
        : node.disabled,
      errorText: node.errors[0] ?? '',
      spec: this.spec(),
      childKeys: children.map((child) => child.key),
      ...(node.type === 'Modal' && view === nativeViews['Modal']
        ? { triggerIsButton: children[0]?.type === 'Button' }
        : {}),
      emit: () => this.press(),
    };
    const inputs = reflectComponentType(view)?.inputs ?? [];
    return Object.fromEntries(
      inputs
        .filter(({ templateName }) => Object.hasOwn(values, templateName))
        .map(({ templateName }) => [templateName, values[templateName]])
    );
  });
  constructor() {
    const el = inject(ElementRef<HTMLElement>);
    afterRenderEffect((cleanup) => {
      const node = this.node();
      if (node && this.view() && (!this.nativeView() || node.type === 'Button'))
        cleanup(bindA2uiAttributes(el.nativeElement, node));
    });
  }
  press() {
    void this.node()?.press();
  }
}

/** Renders a live A2UI 1.0 surface in Angular. The host owns and disposes the session runtime. */
@Component({
  selector: 'a2ui-v1-surface',
  standalone: true,
  imports: [RenderSpecComponent],
  viewProviders: [{ provide: ɵRENDER_DEVTOOLS, useValue: null }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'a2ui-surface', '[attr.data-surface-id]': 'surfaceId()' },
  // Paragraphs belong to the nested Markdown component. Both catalogs use
  // the layout's gap around a Text node, including inside a chat message.
  encapsulation: ViewEncapsulation.None,
  styles: `
  @layer tplane-a2ui {
    a2ui-v1-surface {
      display: block;
      min-width: 0;
      color-scheme: var(--a2ui-internal-scheme);
      color: var(--a2ui-on-surface);
      font-family: var(--a2ui-font-family, var(--tplane-chat-font-family));
      font-size: var(--a2ui-typography-body-size);
      line-height: var(--a2ui-typography-body-line-height);
      overflow-wrap: anywhere;
    }
    /* Use the same inherited face as adjacent plain Text nodes. */
    a2ui-v1-surface :is(a2ui-v1-markdown, a2ui-foundation-text) threadplane-markdown {
      --tplane-chat-font-family: initial;
    }
    a2ui-v1-surface :is(a2ui-v1-markdown, a2ui-foundation-text) threadplane-markdown > :is(p, h1, h2, h3, h4, h5, h6) {
      margin-block: 0;
    }
    a2ui-v1-surface :is(a2ui-v1-markdown, a2ui-foundation-text) threadplane-markdown > p {
      white-space: pre-line;
    }
    a2ui-v1-surface :is(a2ui-v1-markdown, a2ui-foundation-text) threadplane-markdown > :is(p, h1, h2, h3, h4, h5, h6) + :is(p, h1, h2, h3, h4, h5, h6) {
      margin-block-start: var(--a2ui-spacing-2);
    }
  }
  `,
  template: `@for (item of tree() ? [tree()!] : []; track item.generation) {
    <render-spec [spec]="item.spec" [registry]="nodes" />
    }`,
})
export class A2uiV1SurfaceComponent {
  readonly runtime = input.required<A2uiRuntime>();
  readonly surfaceId = input.required<string>();
  readonly catalog = input<ViewRegistry>(a2uiBasicCatalog());
  readonly catalogs = input<A2uiV1Catalogs>({});
  readonly registry = computed(() => toRenderRegistry(this.catalog()));
  readonly nodes = toRenderRegistry({ Node: NodeView });
  private readonly revision = signal(0);
  constructor() {
    ɵinjectChatRootStyles();
    const reporter = ɵcreateRenderDevtoolsReporter(() => this.surfaceId());
    if (reporter) {
      inject(DestroyRef).onDestroy(() => reporter.dispose());
      afterRenderEffect(() => {
        const tree = this.tree();
        if (tree) reporter.changed(() => this.resolution(tree.nodes));
      });
    }
    effect((cleanup) => {
      const runtime = this.runtime();
      const refresh = () => this.revision.update((n) => n + 1);
      cleanup(runtime.subscribe(refresh));
      refresh();
    });
  }
  // Report authored component names instead of the internal render adapter.
  private resolution(nodes: Map<string, A2uiNode>): ɵRenderResolution {
    const registry = Object.keys(this.catalog());
    for (const views of Object.values(this.catalogs()))
      for (const name of Object.keys(views))
        if (!registry.includes(name)) registry.push(name);
    const seen = new Set<string>();
    const elements: ɵRenderResolution['elements'] = [];
    for (const node of nodes.values()) {
      const key = seen.has(node.id) ? node.key : node.id;
      seen.add(key);
      elements.push({
        key,
        type: node.type,
        state:
          node.state === 'unknown-type' || node.state === 'cyclic'
            ? 'unresolved'
            : node.state === 'pending'
            ? 'fallback'
            : node.occupiesLayout
            ? 'mounted'
            : 'hidden',
      });
    }
    return { root: elements[0]?.key ?? 'root', registry, elements };
  }
  // The render spec carries only opaque keys. Resolved data is never
  // interpreted a second time as json-render expressions or actions.
  readonly tree = computed(() => {
    this.revision();
    const surface = this.runtime().surface(this.surfaceId());
    if (!surface?.root) return null;
    const nodes = new Map<string, A2uiNode>();
    const spec: Spec = {
      root: surface.root.key,
      elements: Object.create(null),
    };
    function visit(node: A2uiNode) {
      nodes.set(node.key, node);
      spec.elements[node.key] = {
        type: 'Node',
        props: { key: node.key },
        children: node.children.map((child) => child.key),
      };
      node.children.forEach(visit);
    }
    visit(surface.root);
    return { generation: surface.generation, spec, nodes };
  });
}
