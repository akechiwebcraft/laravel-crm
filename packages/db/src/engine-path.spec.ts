import { join, resolve } from 'node:path';

jest.mock('node:fs', () => ({
  existsSync: jest.fn(),
  readdirSync: jest.fn(),
}));

import { existsSync, readdirSync } from 'node:fs';
import { resolveQueryEnginePath } from './engine-path';

const mockExistsSync = existsSync as jest.MockedFunction<typeof existsSync>;
const mockReaddirSync = readdirSync as unknown as jest.MockedFunction<
  (dir: string) => string[]
>;

/** The layout a Vercel serverless function actually runs with. */
const TASK_ROOT = resolve('/var/task');
const CWD = join(TASK_ROOT, 'apps', 'web');
const ENGINE_DIR = join(TASK_ROOT, 'packages', 'db', 'generated', 'prisma');
const LINUX_ENGINE = 'libquery_engine-rhel-openssl-3.0.x.so.node';

const realPlatform = process.platform;

function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
}

/** Only `dir` holds an engine; every other candidate is absent. */
function onlyEngineDir(dir: string, files: string[]) {
  mockExistsSync.mockImplementation((p) => p === dir);
  mockReaddirSync.mockImplementation((p) => (p === dir ? files : []));
}

describe('resolveQueryEnginePath', () => {
  let cwdSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.PRISMA_QUERY_ENGINE_LIBRARY;
    setPlatform('linux');
    cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue(CWD);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    cwdSpy.mockRestore();
    warnSpy.mockRestore();
    delete process.env.PRISMA_QUERY_ENGINE_LIBRARY;
  });

  afterAll(() => {
    Object.defineProperty(process, 'platform', {
      value: realPlatform,
      configurable: true,
    });
  });

  // The bug this module exists for: the client is bundled into a .next chunk
  // and searches next to the chunk, while tracing puts the engine two levels
  // up at the monorepo root. Walking up from cwd has to bridge that gap.
  it('finds the traced engine above the app directory and exports it', () => {
    onlyEngineDir(ENGINE_DIR, [LINUX_ENGINE]);

    const found = resolveQueryEnginePath();

    expect(found).toBe(join(ENGINE_DIR, LINUX_ENGINE));
    expect(process.env.PRISMA_QUERY_ENGINE_LIBRARY).toBe(join(ENGINE_DIR, LINUX_ENGINE));
  });

  // `binaryTargets` names both "native" and "rhel-openssl-3.0.x", so a client
  // generated on Windows ships a .dll.node beside the Linux .so.node. Picking
  // by filename order rather than by platform suffix would load the wrong one.
  it('picks the engine matching the running platform, not the first on disk', () => {
    onlyEngineDir(ENGINE_DIR, [
      'libquery_engine-windows.dll.node',
      'libquery_engine-darwin-arm64.dylib.node',
      LINUX_ENGINE,
    ]);

    expect(resolveQueryEnginePath()).toBe(join(ENGINE_DIR, LINUX_ENGINE));
  });

  it('leaves an operator-set path alone and does not search', () => {
    process.env.PRISMA_QUERY_ENGINE_LIBRARY = '/opt/custom/libquery_engine.so.node';

    expect(resolveQueryEnginePath()).toBe('/opt/custom/libquery_engine.so.node');
    expect(mockExistsSync).not.toHaveBeenCalled();
  });

  // Prisma's own "could not locate the Query Engine" error lists a different,
  // misleading set of paths in a bundle, so we report ours — but we must not
  // throw, or we would turn a recoverable lookup into a crash at import time.
  it('warns with the directories it tried when no engine exists, without throwing', () => {
    mockExistsSync.mockReturnValue(false);

    expect(resolveQueryEnginePath()).toBeUndefined();
    expect(process.env.PRISMA_QUERY_ENGINE_LIBRARY).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toContain(ENGINE_DIR);
  });
});
