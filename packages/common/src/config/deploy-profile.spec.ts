import { getDeployProfile } from './deploy-profile';

describe('getDeployProfile', () => {
  const originalValue = process.env.DEPLOY_PROFILE;

  afterEach(() => {
    if (originalValue === undefined) {
      delete process.env.DEPLOY_PROFILE;
    } else {
      process.env.DEPLOY_PROFILE = originalValue;
    }
  });

  it('defaults to "local" when unset', () => {
    delete process.env.DEPLOY_PROFILE;
    expect(getDeployProfile()).toBe('local');
  });

  it.each(['azure', 'fallback', 'local'] as const)('passes through a valid value: %s', (value) => {
    process.env.DEPLOY_PROFILE = value;
    expect(getDeployProfile()).toBe(value);
  });

  it('rejects an invalid value rather than silently coercing it', () => {
    process.env.DEPLOY_PROFILE = 'production';
    expect(() => getDeployProfile()).toThrow();
  });
});
