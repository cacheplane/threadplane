import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  a2uiMessageReports,
  type A2uiMessageReport,
} from './a2ui-message-reports';

const report = (key: string, label = key): A2uiMessageReport => ({
  key,
  label,
  status: 'checked',
  findings: [],
  omitted: 0,
});
const keys = () => a2uiMessageReports.getSnapshot().map((entry) => entry.key);

describe('A2UI message reports', () => {
  beforeEach(() => {
    for (const key of keys()) a2uiMessageReports.remove(key);
  });

  it('appends a new report', () => {
    a2uiMessageReports.write(report('a'));
    a2uiMessageReports.write(report('b'));
    expect(keys()).toEqual(['a', 'b']);
  });

  it('replaces the report with the same key where it is', () => {
    a2uiMessageReports.write(report('a'));
    a2uiMessageReports.write(report('b'));
    a2uiMessageReports.write(report('a', 'again'));
    expect(keys()).toEqual(['a', 'b']);
    expect(a2uiMessageReports.getSnapshot()[0].label).toBe('again');
  });

  it('removes a report', () => {
    a2uiMessageReports.write(report('a'));
    a2uiMessageReports.write(report('b'));
    a2uiMessageReports.remove('a');
    expect(keys()).toEqual(['b']);
  });

  it('keeps the latest 100 reports', () => {
    for (let index = 0; index < 101; index++)
      a2uiMessageReports.write(report(`k${index}`));
    expect(keys()).toHaveLength(100);
    expect(keys()[0]).toBe('k1');
    expect(keys()[99]).toBe('k100');
  });

  it('keeps the same snapshot until the next change', () => {
    const before = a2uiMessageReports.getSnapshot();
    expect(a2uiMessageReports.getSnapshot()).toBe(before);
    a2uiMessageReports.write(report('a'));
    const added = a2uiMessageReports.getSnapshot();
    expect(a2uiMessageReports.getSnapshot()).toBe(added);
    a2uiMessageReports.write(report('a'));
    const replaced = a2uiMessageReports.getSnapshot();
    a2uiMessageReports.remove('a');
    expect(added).not.toBe(before);
    expect(replaced).not.toBe(added);
    expect(a2uiMessageReports.getSnapshot()).not.toBe(replaced);
  });

  it('calls listeners on write and remove until they unsubscribe', () => {
    const listener = vi.fn();
    const unsubscribe = a2uiMessageReports.subscribe(listener);
    a2uiMessageReports.write(report('a'));
    a2uiMessageReports.remove('a');
    expect(listener).toHaveBeenCalledTimes(2);
    // Removing what is not there changes nothing.
    a2uiMessageReports.remove('a');
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    a2uiMessageReports.write(report('b'));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
