import { beforeEach, describe, expect, it } from 'vitest';
import {
  ɵa2uiMessageReports,
  ɵremoveA2uiMessageReport,
  ɵwriteA2uiMessageReport,
  type ɵA2uiMessageReport,
} from './a2ui-message-reports';

const report = (key: string, label = key): ɵA2uiMessageReport => ({
  key,
  label,
  status: 'checked',
  findings: [],
  omitted: 0,
});
const keys = () => ɵa2uiMessageReports().map((entry) => entry.key);

describe('A2UI message reports', () => {
  beforeEach(() => {
    for (const key of keys()) ɵremoveA2uiMessageReport(key);
  });

  it('appends a new report', () => {
    ɵwriteA2uiMessageReport(report('a'));
    ɵwriteA2uiMessageReport(report('b'));
    expect(keys()).toEqual(['a', 'b']);
  });

  it('replaces the report with the same key where it is', () => {
    ɵwriteA2uiMessageReport(report('a'));
    ɵwriteA2uiMessageReport(report('b'));
    ɵwriteA2uiMessageReport(report('a', 'again'));
    expect(keys()).toEqual(['a', 'b']);
    expect(ɵa2uiMessageReports()[0].label).toBe('again');
  });

  it('removes a report', () => {
    ɵwriteA2uiMessageReport(report('a'));
    ɵwriteA2uiMessageReport(report('b'));
    ɵremoveA2uiMessageReport('a');
    expect(keys()).toEqual(['b']);
  });

  it('keeps the same value when there is nothing to remove', () => {
    ɵwriteA2uiMessageReport(report('a'));
    const before = ɵa2uiMessageReports();
    ɵremoveA2uiMessageReport('b');
    expect(ɵa2uiMessageReports()).toBe(before);
  });

  it('keeps the latest 100 reports', () => {
    for (let index = 0; index < 101; index++)
      ɵwriteA2uiMessageReport(report(`k${index}`));
    expect(keys()).toHaveLength(100);
    expect(keys()[0]).toBe('k1');
    expect(keys()[99]).toBe('k100');
  });

  it('gives the signal a new value on every change', () => {
    const before = ɵa2uiMessageReports();
    ɵwriteA2uiMessageReport(report('a'));
    const added = ɵa2uiMessageReports();
    ɵwriteA2uiMessageReport(report('a'));
    const replaced = ɵa2uiMessageReports();
    ɵremoveA2uiMessageReport('a');
    expect(added).not.toBe(before);
    expect(replaced).not.toBe(added);
    expect(ɵa2uiMessageReports()).not.toBe(replaced);
  });
});
