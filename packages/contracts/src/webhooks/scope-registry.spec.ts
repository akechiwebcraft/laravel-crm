import { expandScopes, VALID_API_KEY_SCOPES, API_KEY_SCOPE_PERMISSIONS } from '@rocketcrm/contracts';

describe('scope-registry', () => {
  it('VALID_API_KEY_SCOPES lists all registered scopes', () => {
    expect(VALID_API_KEY_SCOPES.length).toBeGreaterThan(5);
    expect(VALID_API_KEY_SCOPES).toContain('crm:read');
    expect(VALID_API_KEY_SCOPES).toContain('crm:write');
    expect(VALID_API_KEY_SCOPES).toContain('billing:read');
  });

  it('expandScopes returns empty array for empty scopes', () => {
    expect(expandScopes([])).toEqual([]);
  });

  it('expandScopes returns permissions for crm:read', () => {
    const perms = expandScopes(['crm:read']);
    expect(perms).toContain('crm.lead.read');
    expect(perms).toContain('crm.contact.read');
    // Must NOT include write permissions
    expect(perms).not.toContain('crm.lead.create');
  });

  it('expandScopes includes reads for crm:write', () => {
    const perms = expandScopes(['crm:write']);
    expect(perms).toContain('crm.lead.read');
    expect(perms).toContain('crm.lead.create');
    expect(perms).toContain('crm.lead.update');
  });

  it('expandScopes deduplicates when overlapping scopes given', () => {
    const perms = expandScopes(['crm:read', 'crm:write']);
    const readPerm = 'crm.lead.read';
    expect(perms.filter((p) => p === readPerm)).toHaveLength(1);
  });

  it('expandScopes ignores unknown scopes', () => {
    const perms = expandScopes(['unknown:scope']);
    expect(perms).toHaveLength(0);
  });

  it('crm:read does NOT include billing permissions', () => {
    const perms = expandScopes(['crm:read']);
    expect(perms.some((p) => p.startsWith('billing.'))).toBe(false);
  });

  it('every registered scope maps to at least one permission', () => {
    for (const scope of VALID_API_KEY_SCOPES) {
      const perms = API_KEY_SCOPE_PERMISSIONS[scope];
      expect(perms?.length).toBeGreaterThan(0);
    }
  });
});
