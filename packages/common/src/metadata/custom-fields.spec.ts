import { FieldType } from '@rocketcrm/contracts';
import { ValidationException } from '../exceptions/domain.exception';
import { mergeCustomFields, validateCustomFields } from './custom-fields';

const DEFS = [
  { key: 'cf_priority', type: FieldType.TEXT, required: true, defaultValue: null, options: [] },
  { key: 'cf_score', type: FieldType.NUMBER, required: false, defaultValue: 5, options: [] },
] as never[];

const metadata = (definitions: unknown[] = DEFS) => ({
  getDefinitions: jest.fn().mockResolvedValue(definitions),
});

describe('validateCustomFields', () => {
  it('does not consult metadata-service when the caller sent no custom fields', async () => {
    // An unreachable metadata-service must not block ordinary writes — only
    // writes that actually carry custom data.
    const m = metadata();
    await expect(validateCustomFields(m, 't1', 'leads', undefined)).resolves.toBeUndefined();
    expect(m.getDefinitions).not.toHaveBeenCalled();
  });

  it('fills declared defaults for keys the caller omitted', async () => {
    const m = metadata();
    await expect(validateCustomFields(m, 't1', 'leads', { cf_priority: 'high' })).resolves.toEqual({
      cf_priority: 'high',
      cf_score: 5,
    });
  });

  it('rejects a payload that fails the compiled validator, naming the fields', async () => {
    const m = metadata();
    await expect(validateCustomFields(m, 't1', 'leads', { cf_score: 3 })).rejects.toBeInstanceOf(
      ValidationException,
    );
    await expect(validateCustomFields(m, 't1', 'leads', { cf_score: 3 })).rejects.toThrow(/cf_priority/);
  });

  it('resolves definitions for the entity it was asked about', async () => {
    const m = metadata();
    await validateCustomFields(m, 't1', 'tickets', { cf_priority: 'x' });
    expect(m.getDefinitions).toHaveBeenCalledWith('t1', 'tickets');
  });

  it('fails closed when definitions cannot be resolved', async () => {
    // Deliberately not caught: the alternative to rejecting is persisting
    // values nothing has checked against the tenant's schema.
    const m = { getDefinitions: jest.fn().mockRejectedValue(new Error('metadata unavailable')) };
    await expect(validateCustomFields(m, 't1', 'leads', { cf_priority: 'x' })).rejects.toThrow(
      /metadata unavailable/,
    );
  });
});

describe('mergeCustomFields', () => {
  it('leaves the column untouched when an update did not mention custom fields', () => {
    expect(mergeCustomFields({ a: 1 }, undefined)).toBeUndefined();
  });

  it('merges over what the record already holds rather than replacing it', () => {
    // A PATCH naming one field must not clear the others, and only the server
    // knows the rest — the client sends just what changed.
    expect(mergeCustomFields({ a: 1, b: 2 }, { b: 3 })).toEqual({ a: 1, b: 3 });
  });

  it('treats a record with no custom fields yet as empty', () => {
    expect(mergeCustomFields(null, { a: 1 })).toEqual({ a: 1 });
    expect(mergeCustomFields(undefined, { a: 1 })).toEqual({ a: 1 });
  });
});
