import { applyFlatMessageOverrides, deepMergeMessages } from './merge';

describe('deepMergeMessages', () => {
  it('deep-merges nested namespaces, override wins', () => {
    const base = { a: { x: 1, y: 2 }, b: 'base' };
    const override = { a: { y: 20, z: 30 } };
    expect(deepMergeMessages(base, override)).toEqual({ a: { x: 1, y: 20, z: 30 }, b: 'base' });
  });

  it('replaces a base value entirely when the override is not an object', () => {
    const base = { a: { x: 1 } };
    const override = { a: 'flat now' };
    expect(deepMergeMessages(base, override)).toEqual({ a: 'flat now' });
  });

  it('does not mutate the inputs', () => {
    const base = { a: { x: 1 } };
    const override = { a: { y: 2 } };
    const result = deepMergeMessages(base, override);
    expect(base).toEqual({ a: { x: 1 } });
    expect(override).toEqual({ a: { y: 2 } });
    expect(result).toEqual({ a: { x: 1, y: 2 } });
  });
});

describe('applyFlatMessageOverrides', () => {
  it('sets a dotted key into nested namespaces, creating them as needed', () => {
    const messages = { portal: { crm: { leads: { title: 'Leads' } } } };
    const result = applyFlatMessageOverrides(messages, { 'portal.crm.leads.title': 'Prospectos' });
    expect(result).toEqual({ portal: { crm: { leads: { title: 'Prospectos' } } } });
  });

  it('creates intermediate namespaces for a brand-new key path', () => {
    const messages = {};
    const result = applyFlatMessageOverrides(messages, { 'a.b.c': 'value' });
    expect(result).toEqual({ a: { b: { c: 'value' } } });
  });

  it('applies multiple overrides independently', () => {
    const messages = { ui: { common: { save: 'Save', cancel: 'Cancel' } } };
    const result = applyFlatMessageOverrides(messages, {
      'ui.common.save': 'Guardar',
      'ui.common.cancel': 'Cancelar',
    });
    expect(result).toEqual({ ui: { common: { save: 'Guardar', cancel: 'Cancelar' } } });
  });

  it('leaves unrelated namespaces untouched', () => {
    const messages = { shell: { nav: { dashboard: 'Dashboard' } }, portal: { nav: { crm: 'CRM' } } };
    const result = applyFlatMessageOverrides(messages, { 'shell.nav.dashboard': 'Panel' });
    expect(result.portal).toEqual({ nav: { crm: 'CRM' } });
    expect(result.shell).toEqual({ nav: { dashboard: 'Panel' } });
  });
});
