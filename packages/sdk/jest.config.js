/** @type {import('jest').Config} */
module.exports = {
  displayName: 'sdk',
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testMatch: ['**/*.spec.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  collectCoverageFrom: ['**/*.ts', '!**/*.spec.ts', '!**/index.ts', '!**/models.ts'],
  coverageDirectory: '../coverage',
  coverageThreshold: {
    global: { lines: 80 },
  },
};
