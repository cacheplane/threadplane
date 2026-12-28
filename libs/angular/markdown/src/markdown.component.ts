import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, inject, input, Pipe, type PipeTransform } from '@angular/core';
import { createMarkdownTable } from '@threadplane/answer-ui/tables';
import {
  codeBlockTitle,
  markdownUrl,
  type MarkdownNode,
  type MarkdownSnapshot,
} from '@threadplane/content/markdown';
import { MarkdownImageComponent } from './markdown-image.component';
import {
  MarkdownNodesDirective,
  MarkdownOutletDirective,
} from './markdown-template.directive';

type TableRow = Extract<MarkdownNode, { type: 'table-row' }>;

/** Each instance of the recursive table template owns its own row model. */
@Pipe({ name: 'markdownTable', standalone: true })
class MarkdownTablePipe implements PipeTransform {
  private readonly table = createMarkdownTable<TableRow>();

  constructor() {
    afterNextRender(() => { void this.table.connect(); });
    inject(DestroyRef).onDestroy(this.table.dispose);
  }

  transform(rows: readonly TableRow[]) {
    return this.table.rows(rows);
  }
}

/**
 * Renders an owned Markdown snapshot as Angular elements, filtering URLs and displaying raw HTML as
 * text. A fenced code block whose info string names a title (```` ```ts title="a.ts" ````) is
 * wrapped in `.tp-markdown__code` and headed by a `.tp-markdown__code-title` row; other blocks stay
 * a bare `<pre>`.
 */
@Component({
  selector: 'threadplane-markdown',
  host: { dir: 'auto' },
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MarkdownNodesDirective,
    MarkdownOutletDirective,
    MarkdownImageComponent,
    MarkdownTablePipe,
  ],
  template: `
    @for (document of [snapshot().document]; track document.generation) { @if
    (snapshot().root; as root) {
    <ng-container
      [markdownOutlet]="nodesView"
      [markdownContext]="{
        $implicit: root.children,
        root,
        anchor: false,
        header: false
      }"
    />
    } }
    <ng-template
      #nodesView
      markdownNodes
      let-nodes
      let-root="root"
      let-anchor="anchor"
      let-header="header"
    >
      @for (node of nodes; track node.type + ':' + node.id) { @switch
      (node.type) { @case ('document') {
      <ng-container
        [markdownOutlet]="nodesView"
        [markdownContext]="{
          $implicit: node.children,
          root: node,
          anchor,
          header
        }"
      />
      } @case ('paragraph') {
      <p>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </p>
      } @case ('heading') { @switch (node.level) { @case (1) {
      <h1>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </h1>
      } @case (2) {
      <h2>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </h2>
      } @case (3) {
      <h3>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </h3>
      } @case (4) {
      <h4>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </h4>
      } @case (5) {
      <h5>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </h5>
      } @case (6) {
      <h6>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </h6>
      } } } @case ('blockquote') {
      <blockquote>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </blockquote>
      } @case ('list') { @if (node.ordered) {
      <ol [attr.start]="node.start">
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </ol>
      } @else {
      <ul>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </ul>
      } } @case ('list-item') {
      <li [class.task]="!!node.task">
        @if (node.task; as task) {
        <input
          type="checkbox"
          disabled
          [checked]="task.checked"
          [attr.aria-label]="
            task.checked ? 'Completed task' : 'Incomplete task'
          "
        />
        }
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </li>
      } @case ('code-block') { @if (codeTitle(node); as title) {
      <div class="tp-markdown__code">
        <div class="tp-markdown__code-title" dir="auto" [title]="title">{{ title }}</div>
        <pre dir="ltr"><code [attr.class]="languageClass(node.language)">{{ node.text }}</code></pre>
      </div>
      } @else {
      <pre dir="ltr"><code [attr.class]="languageClass(node.language)">{{ node.text }}</code></pre>
      }
      } @case ('thematic-break') {
      <hr />
      } @case ('text') {<ng-container>{{ node.text }}</ng-container
      >} @case ('emphasis') {
      <em
        ><ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{
            $implicit: node.children,
            root,
            anchor,
            header
          }"
      /></em>
      } @case ('strong') {
      <strong
        ><ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{
            $implicit: node.children,
            root,
            anchor,
            header
          }"
      /></strong>
      } @case ('strikethrough') {
      <del
        ><ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{
            $implicit: node.children,
            root,
            anchor,
            header
          }"
      /></del>
      } @case ('inline-code') {
      <code class="inline-code">{{ node.text }}</code> } @case ('link') { @if
      (!anchor && url(node.url, 'link'); as destination) {
      <a [href]="destination" [title]="node.title"
        ><ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{
            $implicit: node.children,
            root,
            anchor: true,
            header
          }"
      /></a>
      } @else {
      <ng-container
        [markdownOutlet]="nodesView"
        [markdownContext]="{ $implicit: node.children, root, anchor, header }"
      />
      } } @case ('autolink') { @if (!anchor && url(node.url, 'link'); as
      destination) { <a [href]="destination">{{ node.text }}</a> } @else
      {<ng-container>{{ node.text }}</ng-container
      >} } @case ('link-reference') { @if (node.resolved) { @if (!anchor &&
      url(node.url, 'link'); as destination) {
      <a [href]="destination" [title]="node.title"
        ><ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{
            $implicit: node.children,
            root,
            anchor: true,
            header
          }"
      /></a>
      } @else {
      <ng-container
        [markdownOutlet]="nodesView"
        [markdownContext]="{ $implicit: node.children, root, anchor, header }"
      />
      } } @else {<ng-container>[</ng-container
      ><ng-container
        [markdownOutlet]="nodesView"
        [markdownContext]="{ $implicit: node.children, root, anchor, header }"
      /><ng-container>{{ ']' + referenceSuffix(node) }}</ng-container
      >} } @case ('image') { @for (image of [node]; track image.url) {
      <threadplane-markdown-image [image]="image" /> } } @case ('soft-break')
      {<ng-container>{{ '\\n' }}</ng-container
      >} @case ('hard-break') { <br />
      } @case ('table') {
      @let rows = node.children | markdownTable;
      <div
        class="tp-markdown__table-scroll"
        role="group"
        aria-label="Table"
        tabindex="0"
      >
        <table>
          <thead>
            <ng-container
              [markdownOutlet]="nodesView"
              [markdownContext]="{
                $implicit: rows.head,
                root,
                anchor,
                header: true
              }"
            />
          </thead>
          <tbody>
            <ng-container
              [markdownOutlet]="nodesView"
              [markdownContext]="{
                $implicit: rows.body,
                root,
                anchor,
                header: false
              }"
            />
          </tbody>
        </table>
      </div>
      } @case ('table-row') {
      <tr>
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{
            $implicit: node.children,
            root,
            anchor,
            header: node.isHeader
          }"
        />
      </tr>
      } @case ('table-cell') { @if (header) {
      <th scope="col" [style.text-align]="node.alignment">
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </th>
      } @else {
      <td [style.text-align]="node.alignment">
        <ng-container
          [markdownOutlet]="nodesView"
          [markdownContext]="{ $implicit: node.children, root, anchor, header }"
        />
      </td>
      } } @case ('citation-reference') { @if (root.citations.get(node.refId); as
      citation) {
      <sup [attr.aria-label]="'Citation ' + citation.index">{{
        '[' + citation.index + ']'
      }}</sup>
      } @else {
      <sup [attr.aria-label]="'Unresolved citation ' + node.refId">{{
        '[^' + node.refId + ']'
      }}</sup>
      } } @case ('math-inline') {<ng-container>{{
        mathSource(node)
      }}</ng-container
      >} @case ('math-display') {
      <pre>{{ mathSource(node) }}</pre>
      } @case ('html-inline') {<ng-container>{{ node.raw }}</ng-container
      >} @case ('html-block') {
      <pre>{{ node.raw }}</pre>
      } } }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      color: var(--tplane-chat-text, var(--ds-text-primary, CanvasText));
      font-family: var(--tplane-chat-font-family, inherit);
      font-size: var(--tplane-chat-font-size, inherit);
      line-height: var(--tplane-chat-line-height, inherit);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; }
    li.task { position: relative; }
    ul > li.task { list-style: none; }
    ul > li.task > input { inset-inline-end: calc(100% + 0.5em); }
    ol > li.task { padding-inline-start: 1.5em; }
    ol > li.task > input { inset-inline-start: 0; }
    li.task > input {
      position: absolute;
      inset-block-start: 0.5lh;
      transform: translateY(-50%);
      font: inherit;
      margin: 0;
    }
    li.task > input + p { margin-block: 0; }
    .inline-code { white-space: pre-wrap; }
    .tp-markdown__code-title { font-family: var(--tplane-chat-font-mono, ui-monospace, monospace); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tp-markdown__table-scroll { max-width: 100%; overflow-x: auto; }
    .tp-markdown__table-scroll:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
  `,
})
export class MarkdownComponent {
  readonly snapshot = input.required<MarkdownSnapshot>();
  protected readonly url = markdownUrl;
  /**
   * The conventional `language-*` class for a fenced block, so an application's highlighter can
   * find it. The language is the author's text, so only its first word is used, and only when it
   * is a plain identifier.
   */
  protected languageClass(language: unknown): string | null {
    if (typeof language !== 'string') return null;
    const name = /^[A-Za-z0-9_+#.-]{1,32}$/.exec(
      language.trim().split(/\s/, 1)[0]
    )?.[0];
    return name === undefined ? null : `language-${name}`;
  }
  protected codeTitle(
    node: Extract<MarkdownNode, { type: 'code-block' }>
  ): string | undefined {
    return codeBlockTitle(node.meta);
  }
  protected referenceSuffix(
    node: Extract<MarkdownNode, { type: 'link-reference' }>
  ): string {
    return node.form === 'full'
      ? '[' + node.label + ']'
      : node.form === 'collapsed'
      ? '[]'
      : '';
  }
  protected mathSource(
    node: Extract<MarkdownNode, { type: 'math-inline' | 'math-display' }>
  ) {
    if (node.type === 'math-inline')
      return node.delimiter === '$'
        ? '$' + node.text + '$'
        : '\\(' + node.text + '\\)';
    return node.delimiter === '$$'
      ? '$$\n' + node.text + '\n$$'
      : '\\[' + node.text + '\\]';
  }
}
