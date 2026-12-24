/** @type {import('jest').Config} */
module.exports = {
  displayName: 'db',
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: 'src',
  testMatch: ['**/*.spec.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  // index.ts and client.ts both pull in the generated Prisma client, which is
  // a build artifact rather than source; engine-path.ts is the unit under test
  // and deliberately imports nothing but node builtins.
  collectCoverageFrom: ['**/*.ts', '!**/*.spec.ts', '!**/index.ts', '!**/client.ts'],
  coverageDirectory: '../coverage',
};
