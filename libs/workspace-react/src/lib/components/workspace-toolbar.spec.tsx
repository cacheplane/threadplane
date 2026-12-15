import { createRef, useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import type { WorkspaceModeAvailabilityMap } from '../workspace-contracts';
import {
  WorkspaceToolbar,
  useWorkspaceToolbarMenu,
} from './workspace-toolbar';

const MENU_NAME = 'Page and workspace tools';

const availability: WorkspaceModeAvailabilityMap = {
  Docs: { available: true },
  Run: { available: true },
  Code: { available: true },
  API: { available: true },
};

function renderToolbar({
  pageActions,
  unseenProblems = 0,
}: { pageActions?: ReactNode; unseenProblems?: number } = {}) {
  const onUtilityChange = vi.fn();
  const view = render(
    <>
      <WorkspaceToolbar
        activeMode="Docs"
        availability={availability}
        modeLabel="Workspace modes"
        onModeChange={vi.fn()}
        onUtilityChange={onUtilityChange}
        utilityTriggerRef={createRef<HTMLButtonElement>()}
        unseenProblems={unseenProblems}
        navigationTriggers={null}
        pageActions={pageActions}
      />
      <button type="button">Outside</button>
    </>
  );
  const trigger = screen.getByRole('button', { name: MENU_NAME });
  return { ...view, trigger, onUtilityChange };
}

const itemLabels = () =>
  screen.getAllByRole('menuitem').map((item) => item.textContent?.trim());

/** A link that finishes on activation, and two rows that keep working in place. */
function PageItems({ onFocusElsewhere }: { onFocusElsewhere?: () => void }) {
  const menu = useWorkspaceToolbarMenu();
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button type="button" role="menuitem" onClick={() => setExpanded(true)}>
        On this page
      </button>
      {expanded ? (
        <a role="menuitem" href="#overview" onClick={() => menu?.close()}>
          Overview
        </a>
      ) : null}
      <a
        role="menuitem"
        href="/page.md"
        onClick={(event) => {
          event.preventDefault();
          menu?.close();
        }}
      >
        View as Markdown
      </a>
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          menu?.close({ restoreFocus: false });
          onFocusElsewhere?.();
        }}
      >
        Jump to contents
      </button>
    </>
  );
}

describe('WorkspaceToolbar menu', () => {
  afterEach(cleanup);

  it('keeps only Activity and Settings, with no separator, when the page has no actions', () => {
    const { trigger } = renderToolbar();
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: MENU_NAME });
    expect(itemLabels()).toEqual(['Activity', 'Settings']);
    expect(menu.querySelector('[role="separator"]')).toBeNull();
    expect(menu.querySelector('[data-workspace-toolbar-page-actions]')).toBeNull();
    expect(Array.from(menu.children).map((child) => child.tagName)).toEqual([
      'DIV',
    ]);
    expect(
      screen.getByRole('group', { name: 'Workspace' }).children
    ).toHaveLength(2);
    expect(document.activeElement).toBe(
      screen.getByRole('menuitem', { name: 'Activity' })
    );
  });

  it.each([null, false, undefined])(
    'treats an absent slot (%s) as no page actions',
    (pageActions) => {
      const { trigger } = renderToolbar({ pageActions });
      fireEvent.click(trigger);
      expect(screen.getByRole('menu').querySelector('[role="separator"]')).toBeNull();
    }
  );

  it('shows page actions first, then one separator, then the workspace tools', () => {
    const { trigger } = renderToolbar({ pageActions: <PageItems /> });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: MENU_NAME });
    expect(itemLabels()).toEqual([
      'On this page',
      'View as Markdown',
      'Jump to contents',
      'Activity',
      'Settings',
    ]);
    const separators = menu.querySelectorAll('[role="separator"]');
    expect(separators).toHaveLength(1);
    const separator = separators[0];
    const before = Node.DOCUMENT_POSITION_PRECEDING;
    const after = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(
      separator.compareDocumentPosition(
        screen.getByRole('menuitem', { name: 'Jump to contents' })
      ) & before
    ).toBeTruthy();
    expect(
      separator.compareDocumentPosition(
        screen.getByRole('menuitem', { name: 'Activity' })
      ) & after
    ).toBeTruthy();
    expect(
      screen.getByRole('group', { name: 'Page actions' }).contains(
        screen.getByRole('menuitem', { name: 'View as Markdown' })
      )
    ).toBe(true);
    // Focus enters on the first item, which is now a page action.
    expect(document.activeElement).toBe(
      screen.getByRole('menuitem', { name: 'On this page' })
    );
  });

  it('moves through links and buttons alike with the arrow keys, Home and End', () => {
    const { trigger } = renderToolbar({ pageActions: <PageItems /> });
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    const focused = () => document.activeElement?.textContent?.trim();
    const press = (key: string) =>
      fireEvent.keyDown(document.activeElement ?? menu, { key });

    expect(focused()).toBe('On this page');
    press('ArrowDown');
    expect(focused()).toBe('View as Markdown');
    expect(document.activeElement?.tagName).toBe('A');
    press('ArrowDown');
    expect(focused()).toBe('Jump to contents');
    press('ArrowDown');
    expect(focused()).toBe('Activity');
    press('ArrowDown');
    expect(focused()).toBe('Settings');
    press('ArrowDown');
    expect(focused()).toBe('On this page');
    press('ArrowUp');
    expect(focused()).toBe('Settings');
    press('Home');
    expect(focused()).toBe('On this page');
    press('End');
    expect(focused()).toBe('Settings');
    press('ArrowUp');
    press('ArrowUp');
    press('ArrowUp');
    expect(focused()).toBe('View as Markdown');
  });

  it('lets an action keep the menu open and joins its new rows to the keyboard order', () => {
    const { trigger } = renderToolbar({ pageActions: <PageItems /> });
    fireEvent.click(trigger);
    const onThisPage = screen.getByRole('menuitem', { name: 'On this page' });
    fireEvent.click(onThisPage);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(document.activeElement).toBe(onThisPage);
    fireEvent.keyDown(onThisPage, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(
      screen.getByRole('menuitem', { name: 'Overview' })
    );
  });

  it('closes and returns focus to the button when an action asks it to', () => {
    const { trigger } = renderToolbar({ pageActions: <PageItems /> });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'View as Markdown' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('closes without taking focus back when the action moved it elsewhere', () => {
    const { trigger } = renderToolbar({
      pageActions: (
        <PageItems
          onFocusElsewhere={() =>
            screen.getByRole('button', { name: 'Outside' }).focus()
          }
        />
      ),
    });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Jump to contents' }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Outside' })
    );
  });

  it.each(['Escape', 'Tab'])(
    'closes on %s from a page-action link and refocuses the button',
    (key) => {
      const { trigger } = renderToolbar({ pageActions: <PageItems /> });
      fireEvent.click(trigger);
      const link = screen.getByRole('menuitem', { name: 'View as Markdown' });
      link.focus();
      fireEvent.keyDown(link, { key });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    }
  );

  it('closes on an outside press and when focus leaves the menu', () => {
    const { trigger } = renderToolbar({ pageActions: <PageItems /> });
    fireEvent.click(trigger);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(trigger);
    const first = screen.getByRole('menuitem', { name: 'On this page' });
    fireEvent.blur(first, {
      relatedTarget: screen.getByRole('button', { name: 'Outside' }),
    });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens from the button with ArrowDown', () => {
    const { trigger } = renderToolbar({ pageActions: <PageItems /> });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(
      screen.getByRole('menuitem', { name: 'On this page' })
    );
  });

  it('still reports unread problems on Activity beside page actions', () => {
    const { trigger, onUtilityChange } = renderToolbar({
      pageActions: <PageItems />,
      unseenProblems: 3,
    });
    fireEvent.click(trigger);
    const activity = screen.getByRole('menuitem', { name: /^Activity/ });
    expect(
      activity.querySelector('[data-workspace-toolbar-unread]')?.textContent
    ).toBe('3 unread problems');
    fireEvent.click(activity);
    expect(onUtilityChange).toHaveBeenCalledWith('activity');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('gives page actions no menu outside the toolbar', () => {
    function Probe() {
      return <span>{useWorkspaceToolbarMenu() === null ? 'none' : 'menu'}</span>;
    }
    render(<Probe />);
    expect(screen.getByText('none')).toBeTruthy();
  });

  describe('presentation', () => {
    type Listener = (event: { matches: boolean }) => void;
    let matches = false;
    let listeners: Listener[] = [];
    const original = window.matchMedia;

    const mockPhone = (value: boolean) => {
      matches = value;
      listeners = [];
      window.matchMedia = ((query: string) => ({
        get matches() {
          return query === '(max-width: 47.999rem)' ? matches : false;
        },
        media: query,
        addEventListener: (_: string, listener: Listener) => {
          listeners.push(listener);
        },
        removeEventListener: (_: string, listener: Listener) => {
          listeners = listeners.filter((entry) => entry !== listener);
        },
      })) as unknown as typeof window.matchMedia;
    };

    afterEach(() => {
      window.matchMedia = original;
      document.body.style.overflow = '';
    });

    it('is a popover without a scrim when the phone query does not match', () => {
      mockPhone(false);
      const { trigger } = renderToolbar({ pageActions: <PageItems /> });
      fireEvent.click(trigger);
      expect(screen.getByRole('menu').getAttribute('data-presentation')).toBe(
        'popover'
      );
      expect(document.querySelector('[data-workspace-toolbar-scrim]')).toBeNull();
      expect(document.querySelector('[data-workspace-toolbar-group-label]')).toBeNull();
      expect(document.body.style.overflow).toBe('');
    });

    it('is a sheet with a scrim, labelled groups and a locked page on a phone', () => {
      mockPhone(true);
      const { trigger } = renderToolbar({ pageActions: <PageItems /> });
      fireEvent.click(trigger);
      expect(screen.getByRole('menu').getAttribute('data-presentation')).toBe(
        'sheet'
      );
      expect(document.querySelector('[data-workspace-toolbar-scrim]')).not.toBeNull();
      expect(document.body.style.overflow).toBe('hidden');
      const labels = Array.from(
        document.querySelectorAll('[data-workspace-toolbar-group-label]')
      );
      expect(labels.map((label) => label.textContent)).toEqual(['Workspace']);
      expect(labels[0].getAttribute('aria-hidden')).toBe('true');
      expect(
        screen.getByRole('group', { name: 'Workspace' }).contains(labels[0])
      ).toBe(true);
    });

    it('returns focus to the button when a resize past the phone range closes the sheet', () => {
      mockPhone(true);
      const { trigger } = renderToolbar({ pageActions: <PageItems /> });
      fireEvent.click(trigger);
      expect(screen.getByRole('menu')).toBeTruthy();
      matches = false;
      act(() => {
        for (const listener of listeners) listener({ matches: false });
      });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });

    it('closes from the scrim, returns focus to the button and restores scrolling', () => {
      mockPhone(true);
      document.body.style.overflow = 'auto';
      const { trigger } = renderToolbar({ pageActions: <PageItems /> });
      fireEvent.click(trigger);
      fireEvent.click(
        document.querySelector('[data-workspace-toolbar-scrim]') as Element
      );
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(document.body.style.overflow).toBe('auto');
    });

    it('keeps Tab inside the sheet and wraps between its first and last items', () => {
      mockPhone(true);
      const { trigger } = renderToolbar({ pageActions: <PageItems /> });
      fireEvent.click(trigger);
      const items = screen.getAllByRole('menuitem');
      const last = items[items.length - 1];
      last.focus();
      fireEvent.keyDown(last, { key: 'Tab' });
      expect(document.activeElement).toBe(items[0]);
      fireEvent.keyDown(items[0], { key: 'Tab', shiftKey: true });
      expect(document.activeElement).toBe(last);
      expect(screen.getByRole('menu')).toBeTruthy();
    });

    it('closes on Escape with focus back on the button', () => {
      mockPhone(true);
      const { trigger } = renderToolbar();
      fireEvent.click(trigger);
      fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Activity' }), {
        key: 'Escape',
      });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });

    it('closes when the viewport grows past the phone query while open', () => {
      mockPhone(true);
      const { trigger } = renderToolbar();
      fireEvent.click(trigger);
      act(() => {
        matches = false;
        listeners.forEach((listener) => listener({ matches: false }));
      });
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.body.style.overflow).toBe('');
    });

    it('tells page actions which presentation they are in', () => {
      mockPhone(true);
      function Probe() {
        return <span>{useWorkspaceToolbarMenu()?.presentation}</span>;
      }
      const { trigger } = renderToolbar({ pageActions: <Probe /> });
      fireEvent.click(trigger);
      expect(screen.getByText('sheet')).toBeTruthy();
    });
  });
});
