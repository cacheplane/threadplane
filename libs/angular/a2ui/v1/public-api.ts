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
  reflectComponentType,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { MarkdownComponent } from '@threadplane/angular/markdown';
import { createA2uiTextSnapshot } from '@threadplane/content/markdown';
import type { Spec } from '@json-render/core';
import { a2uiBasicCatalog } from '@threadplane/angular/a2ui';
import {
  RENDER_HOST,
  RenderSpecComponent,
  toRenderRegistry,
  type ViewRegistry,
  type RenderHost,
} from '@threadplane/angular/render';
import {
  bindA2uiAttributes,
  type A2uiRuntime,
  type A2uiNode,
  type Json,
} from '@threadplane/a2ui/v1';

@Component({
  selector: 'a2ui-v1-markdown',
  standalone: true,
  imports: [MarkdownComponent],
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
  host: { style: 'display:contents' },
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
  readonly key = input.required<string>();
  readonly spec = input.required<Spec>();
  readonly node = computed(() => this.parent.tree()?.nodes.get(this.key()));
  readonly hints = computed(() => {
    const hints = this.node()?.props['hints'];
    return Array.isArray(hints)
      ? hints.filter((h) => typeof h === 'string')
      : [];
  });
  readonly view = computed(() => {
    const node = this.node();
    if (!node?.occupiesLayout) return null;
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
    const bindings = node.editable ? { value: 'value' } : {};
    // Don't create an empty render-element for pending flow children.
    // Tabs, modals and custom views can depend on exact slot positions.
    const children =
      flowContainers.has(node.type) && view === nativeViews[node.type]
        ? node.children.filter((child) => child.occupiesLayout)
        : node.children;
    const values: Record<string, unknown> = {
      ...node.props,
      bindings,
      _bindings: bindings,
      disabled: node.type === 'ChoicePicker' ? !node.editable : node.disabled,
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
      if (node && this.view())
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
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'a2ui-surface', '[attr.data-surface-id]': 'surfaceId()' },
  template: `@for (item of tree() ? [tree()!] : []; track item.generation) {
    <render-spec [spec]="item.spec" [registry]="nodes" />
    }`,
})
export class A2uiV1SurfaceComponent {
  readonly runtime = input.required<A2uiRuntime>();
  readonly surfaceId = input.required<string>();
  readonly catalog = input<ViewRegistry>(a2uiBasicCatalog());
  readonly registry = computed(() => toRenderRegistry(this.catalog()));
  readonly nodes = toRenderRegistry({ Node: NodeView });
  private readonly revision = signal(0);
  constructor() {
    effect((cleanup) => {
      const runtime = this.runtime();
      const refresh = () => this.revision.update((n) => n + 1);
      cleanup(runtime.subscribe(refresh));
      refresh();
    });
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
