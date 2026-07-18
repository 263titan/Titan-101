import type { Config } from 'jest';
const config: Config = {
  displayName: 'hardware',
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/*.test.ts'],
  testTimeout: 120_000,  // Hardware tests can be slow
  moduleNameMapper: {
    '^@titan/common(.*)$': '<rootDir>/../../libs/common/src$1',
  },
  globalSetup:    '<rootDir>/setup.ts',
  globalTeardown: '<rootDir>/teardown.ts',
};
export default config;
