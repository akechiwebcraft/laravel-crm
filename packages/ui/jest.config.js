/** @type {import('jest').Config} */
module.exports = {
  displayName: 'ui',
  preset: 'ts-jest',
  testEnvironment: 'jsdom',
  rootDir: 'src',
  setupFilesAfterEnv: ['<rootDir>/../jest.setup.ts'],
  testMatch: ['**/*.spec.ts', '**/*.spec.tsx'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'json'],
  moduleNameMapper: {
    '^lucide-react$': '<rootDir>/test-utils/lucide-react-mock.js',
    '^@/(.*)$': '<rootDir>/$1',
  },
  // Doc 11 FR3 named a specific, small surface (DataTable, EmptyState, Dialog
  // focus traps) — not the whole 87-file component library, most of which is
  // undecorated Radix passthrough. Doc 12 adds the pagination/virtualization/
  // density surface it names (list-pager, virtual-list, density-toggle). The
  // ≥60% bar applies to this named surface; widen it as later docs add specs.
  collectCoverageFrom: [
    'components/patterns/data-table.tsx',
    'components/patterns/empty-state.tsx',
    'components/ui/dialog.tsx',
    'components/patterns/list-pager.tsx',
    'components/patterns/virtual-list.tsx',
    'components/patterns/density-toggle.tsx',
    'lib/virtual.ts',
  ],
  coverageDirectory: '../coverage',
  coverageThreshold: {
    global: { lines: 60 },
  },
};
