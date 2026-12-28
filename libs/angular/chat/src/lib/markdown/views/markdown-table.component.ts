// libs/angular/chat/src/lib/markdown/views/markdown-table.component.ts
import { afterNextRender, Component, ChangeDetectionStrategy, DestroyRef, inject, input, computed } from '@angular/core';
import type { MarkdownTableNode, MarkdownTableRowNode } from '@cacheplane/partial-markdown';
import { createMarkdownTable } from '@threadplane/answer-ui/tables';
import { MarkdownChildrenComponent } from '../markdown-children.component';

/** Renders a markdown table with separate header and body rows and per-cell alignment. */
@Component({
  selector: 'chat-md-table',
  standalone: true,
  imports: [MarkdownChildrenComponent],
  host: { role: 'group', 'aria-label': 'Table', tabindex: '0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="chat-md-table">
      <thead>
        @for (row of rows().head; track row.id) {
          <tr class="chat-md-table-row chat-md-table-row--header">
            @for (cell of row.children; track $index) {
              <th scope="col" class="chat-md-table-cell" [style.text-align]="cell.alignment ?? null">
                <chat-md-children [parent]="cell" />
              </th>
            }
          </tr>
        }
      </thead>
      <tbody>
        @for (row of rows().body; track row.id) {
          <tr class="chat-md-table-row">
            @for (cell of row.children; track $index) {
              <td class="chat-md-table-cell" [style.text-align]="cell.alignment ?? null">
                <chat-md-children [parent]="cell" />
              </td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class MarkdownTableComponent {
  readonly node = input.required<MarkdownTableNode>();

  private readonly table = createMarkdownTable<MarkdownTableRowNode>();
  protected readonly rows = computed(() => this.table.rows(this.node().children));

  constructor() {
    afterNextRender(() => { void this.table.connect(); });
    inject(DestroyRef).onDestroy(this.table.dispose);
  }
}
