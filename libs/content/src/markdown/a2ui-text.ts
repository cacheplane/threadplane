import { createMarkdown } from './create-markdown.js';
import type { MarkdownNode, MarkdownSnapshot } from './types.js';

// A2UI text is passive. Flatten links before the renderer sees them so
// neither native view creates a navigation target or starts a media request.
type Inline = Extract<MarkdownNode, { type: 'paragraph' }>['children'][number];

function inline(nodes: readonly Inline[]): readonly Inline[] {
  const children: Inline[] = [];
  for (const node of nodes) {
    const text = (value: string): Inline =>
      Object.freeze({
        type: 'text',
        id: node.id,
        parent: null,
        index: node.index,
        status: node.status,
        text: value,
      });
    switch (node.type) {
      case 'link':
        children.push(...inline(node.children));
        break;
      case 'image':
        children.push(text(node.alt));
        break;
      case 'link-reference':
        // A compact JSON array such as ["opt_a"] is also syntactically
        // a shortcut reference. With no definition its brackets are text.
        children.push(
          text(
            !node.resolved && node.form === 'shortcut'
              ? '[' + node.label + ']'
              : node.label
          )
        );
        break;
      case 'autolink':
        children.push(text(node.text));
        break;
      case 'html-inline':
        children.push(text(node.raw));
        break;
      case 'citation-reference':
        children.push(text('[^' + node.refId + ']'));
        break;
      default:
        children.push(
          'children' in node
            ? Object.freeze({ ...node, children: inline(node.children) })
            : node
        );
    }
  }
  return Object.freeze(children);
}

function project<T extends MarkdownNode>(node: T): T {
  switch (node.type) {
    case 'heading':
    case 'paragraph':
    case 'table-cell':
      return Object.freeze<T>({ ...node, children: inline(node.children) });
    case 'document':
    case 'blockquote':
    case 'list':
    case 'list-item':
    case 'table':
    case 'table-row':
      return Object.freeze<T>({
        ...node,
        children: Object.freeze(node.children.map(project)),
      });
    default:
      return node;
  }
}

/** Parse one complete Basic Text value using the passive A2UI Markdown subset. */
export function createA2uiTextSnapshot(content: string): MarkdownSnapshot {
  const owner = createMarkdown({
    generation: 'text',
    phase: 'complete',
    content,
  });
  try {
    const snapshot = owner.getSnapshot();
    const { root } = snapshot;
    if (!root) return snapshot;
    return Object.freeze({ ...snapshot, root: project(root) });
  } finally {
    owner.dispose();
  }
}
