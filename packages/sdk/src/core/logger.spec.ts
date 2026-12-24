import { createConsoleLogger, noopLogger, redact } from './logger';

describe('redact', () => {
  it('passes through undefined unchanged', () => {
    expect(redact(undefined)).toBeUndefined();
  });

  it('redacts sensitive keys case-insensitively, leaving others untouched', () => {
    expect(
      redact({ Authorization: 'Bearer x', password: 'hunter2', userId: 'u-1', Token: 'abc' }),
    ).toEqual({ Authorization: '[redacted]', password: '[redacted]', userId: 'u-1', Token: '[redacted]' });
  });
});

describe('noopLogger', () => {
  it('all methods are no-ops that do not throw', () => {
    expect(() => {
      noopLogger.debug('x');
      noopLogger.info('x');
      noopLogger.warn('x');
      noopLogger.error('x');
    }).not.toThrow();
  });
});

describe('createConsoleLogger', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns noopLogger for level "silent"', () => {
    expect(createConsoleLogger('silent')).toBe(noopLogger);
  });

  it('drops messages below the configured threshold', () => {
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    const logger = createConsoleLogger('warn');
    logger.debug('should be dropped');
    expect(debugSpy).not.toHaveBeenCalled();
  });

  it('emits messages at or above the threshold, prefixed, with redacted meta', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const logger = createConsoleLogger('warn', '[test]');
    logger.warn('careful', { password: 'secret', ok: true });
    expect(warnSpy).toHaveBeenCalledWith('[test] careful', { password: '[redacted]', ok: true });
  });

  it('emits without a second argument when no meta is given', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const logger = createConsoleLogger('warn');
    logger.error('boom');
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('boom'));
    expect(errorSpy.mock.calls[0]).toHaveLength(1);
  });
});
