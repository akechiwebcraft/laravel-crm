import {
  applyFieldDefaults,
  compileFieldValidator,
  isSafeRegex,
  MAX_REGEX_LENGTH,
  FieldType,
  type CompiledFieldDefinition,
} from './index';

function def(partial: Partial<CompiledFieldDefinition> & { key: string; type: CompiledFieldDefinition['type'] }): CompiledFieldDefinition {
  return { required: false, ...partial };
}

describe('compileFieldValidator', () => {
  it('rejects unknown keys (deny-by-default)', () => {
    const validate = compileFieldValidator([def({ key: 'cf_known', type: FieldType.TEXT })]);
    const res = validate({ cf_unknown: 'x' });
    expect(res.valid).toBe(false);
    expect(res.errors.cf_unknown).toMatch(/unknown/i);
  });

  it('passes an empty payload when nothing is required', () => {
    const validate = compileFieldValidator([def({ key: 'cf_a', type: FieldType.TEXT })]);
    expect(validate({}).valid).toBe(true);
    expect(validate(null).valid).toBe(true);
    expect(validate(undefined).valid).toBe(true);
  });

  it('errors when a required field is missing and has no default', () => {
    const validate = compileFieldValidator([def({ key: 'cf_req', type: FieldType.TEXT, required: true })]);
    expect(validate({}).valid).toBe(false);
    expect(validate({}).errors.cf_req).toMatch(/required/i);
  });

  it('treats a required field with a default as satisfied', () => {
    const validate = compileFieldValidator([
      def({ key: 'cf_req', type: FieldType.TEXT, required: true, defaultValue: 'x' }),
    ]);
    expect(validate({}).valid).toBe(true);
  });

  it('validates TEXT with length + regex bounds', () => {
    const validate = compileFieldValidator([
      def({ key: 'cf_code', type: FieldType.TEXT, validation: { minLength: 2, maxLength: 5, regex: '^[A-Z]+$' } }),
    ]);
    expect(validate({ cf_code: 'AB' }).valid).toBe(true);
    expect(validate({ cf_code: 'A' }).errors.cf_code).toMatch(/at least/i);
    expect(validate({ cf_code: 'ABCDEF' }).errors.cf_code).toMatch(/at most/i);
    expect(validate({ cf_code: 'abc' }).errors.cf_code).toMatch(/pattern/i);
    expect(validate({ cf_code: 123 }).errors.cf_code).toMatch(/string/i);
  });

  it('validates NUMBER (integer) with min/max', () => {
    const validate = compileFieldValidator([
      def({ key: 'cf_n', type: FieldType.NUMBER, validation: { min: 0, max: 10 } }),
    ]);
    expect(validate({ cf_n: 5 }).valid).toBe(true);
    expect(validate({ cf_n: 5.5 }).errors.cf_n).toMatch(/whole/i);
    expect(validate({ cf_n: -1 }).errors.cf_n).toMatch(/>= 0/);
    expect(validate({ cf_n: 11 }).errors.cf_n).toMatch(/<= 10/);
    expect(validate({ cf_n: 'x' }).errors.cf_n).toMatch(/number/i);
  });

  it('validates DECIMAL allowing fractions', () => {
    const validate = compileFieldValidator([def({ key: 'cf_d', type: FieldType.DECIMAL, validation: { min: 0 } })]);
    expect(validate({ cf_d: 12.5 }).valid).toBe(true);
    expect(validate({ cf_d: -1 }).valid).toBe(false);
  });

  it('validates BOOLEAN, DATE, DATETIME, EMAIL, URL, PHONE, USER_REFERENCE', () => {
    const validate = compileFieldValidator([
      def({ key: 'cf_bool', type: FieldType.BOOLEAN }),
      def({ key: 'cf_date', type: FieldType.DATE }),
      def({ key: 'cf_dt', type: FieldType.DATETIME }),
      def({ key: 'cf_email', type: FieldType.EMAIL }),
      def({ key: 'cf_url', type: FieldType.URL }),
      def({ key: 'cf_phone', type: FieldType.PHONE }),
      def({ key: 'cf_user', type: FieldType.USER_REFERENCE }),
    ]);
    expect(
      validate({
        cf_bool: true,
        cf_date: '2026-07-14',
        cf_dt: '2026-07-14T10:00:00.000Z',
        cf_email: 'a@b.com',
        cf_url: 'https://example.com',
        cf_phone: '+1 (555) 123-4567',
        cf_user: '00000000-0000-0000-0000-000000000001',
      }).valid,
    ).toBe(true);

    expect(validate({ cf_bool: 'yes' }).errors.cf_bool).toBeTruthy();
    expect(validate({ cf_date: 'not-a-date' }).errors.cf_date).toBeTruthy();
    expect(validate({ cf_email: 'nope' }).errors.cf_email).toBeTruthy();
    expect(validate({ cf_url: 'not a url' }).errors.cf_url).toBeTruthy();
    expect(validate({ cf_phone: '!!' }).errors.cf_phone).toBeTruthy();
    expect(validate({ cf_user: 'abc' }).errors.cf_user).toBeTruthy();
  });

  it('validates single + multi picklists against active options', () => {
    const options = [
      { value: 'a', label: 'A', active: true },
      { value: 'b', label: 'B', active: true },
      { value: 'old', label: 'Old', active: false },
    ];
    const validate = compileFieldValidator([
      def({ key: 'cf_single', type: FieldType.PICKLIST_SINGLE, options }),
      def({ key: 'cf_multi', type: FieldType.PICKLIST_MULTI, options }),
    ]);
    expect(validate({ cf_single: 'a', cf_multi: ['a', 'b'] }).valid).toBe(true);
    expect(validate({ cf_single: 'old' }).errors.cf_single).toMatch(/allowed/i);
    expect(validate({ cf_multi: ['a', 'zzz'] }).errors.cf_multi).toMatch(/allowed/i);
    expect(validate({ cf_multi: 'a' }).errors.cf_multi).toMatch(/list/i);
  });
});

describe('applyFieldDefaults', () => {
  it('fills missing keys from defaults but never overwrites provided values', () => {
    const defs = [
      def({ key: 'cf_a', type: FieldType.TEXT, defaultValue: 'x' }),
      def({ key: 'cf_b', type: FieldType.NUMBER, defaultValue: 1 }),
    ];
    expect(applyFieldDefaults(defs, { cf_a: 'given' })).toEqual({ cf_a: 'given', cf_b: 1 });
    expect(applyFieldDefaults(defs, null)).toEqual({ cf_a: 'x', cf_b: 1 });
  });
});

describe('isSafeRegex', () => {
  it('accepts simple patterns and rejects unsafe / oversized ones', () => {
    expect(isSafeRegex('^[A-Z]{2,5}$')).toBe(true);
    expect(isSafeRegex('(a+)+')).toBe(false);
    expect(isSafeRegex('([ab]+)*')).toBe(false);
    expect(isSafeRegex('a'.repeat(MAX_REGEX_LENGTH + 1))).toBe(false);
    expect(isSafeRegex('(')).toBe(false);
  });
});
