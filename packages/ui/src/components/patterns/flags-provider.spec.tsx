import { filterVisibleNavSections } from './permission-gate';

describe('filterVisibleNavSections — flag+permission conjunction (doc 22)', () => {
  const sections = [
    {
      key: 'general',
      items: [
        { key: 'dashboard', permission: undefined, flag: undefined },
        { key: 'assistant', permission: undefined, flag: 'module.assistant' },
        { key: 'admin', permission: 'admin.read', flag: undefined },
        { key: 'gated', permission: 'admin.read', flag: 'module.gated' },
      ],
    },
  ];

  it('shows items with no permission or flag', () => {
    const result = filterVisibleNavSections(sections, () => false, () => false);
    expect(result[0].items.map((i) => i.key)).toEqual(['dashboard']);
  });

  it('hides items when flag is disabled even if permission is granted', () => {
    const result = filterVisibleNavSections(
      sections,
      () => true,
      (flag) => flag !== 'module.gated',
    );
    expect(result[0].items.map((i) => i.key)).toEqual(['dashboard', 'assistant', 'admin']);
  });

  it('hides items when permission is denied even if flag is enabled', () => {
    const result = filterVisibleNavSections(
      sections,
      () => false,
      () => true,
    );
    expect(result[0].items.map((i) => i.key)).toEqual(['dashboard', 'assistant']);
  });

  it('shows items when both permission and flag pass', () => {
    const result = filterVisibleNavSections(
      sections,
      () => true,
      () => true,
    );
    expect(result[0].items.map((i) => i.key)).toEqual([
      'dashboard',
      'assistant',
      'admin',
      'gated',
    ]);
  });

  it('works without hasFlag callback (backward compat)', () => {
    const result = filterVisibleNavSections(sections, () => true);
    // All items pass (no flag check)
    expect(result[0].items.map((i) => i.key)).toEqual([
      'dashboard',
      'assistant',
      'admin',
      'gated',
    ]);
  });

  it('drops sections with no visible items', () => {
    const result = filterVisibleNavSections(
      [
        { key: 'only-gated', items: [{ key: 'x', permission: 'admin.read', flag: undefined }] },
      ],
      () => false,
    );
    expect(result).toHaveLength(0);
  });
});
