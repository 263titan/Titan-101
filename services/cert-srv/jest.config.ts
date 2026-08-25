import type { Config } from 'jest';

const config: Config = {
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts', '**/*.spec.ts'],
  // jose is ESM-only — must be transformed through Babel
  transformIgnorePatterns: [
    'node_modules/(?!(jose)/)',
  ],
  moduleNameMapper: {
    '^@titan/common$': '<rootDir>/../../libs/common/__mocks__/@titan/common.ts',
    '^(\\.\\.\\/.*)\\.js$': '$1',
    '^(\\.\\/.*)\\.js$': '$1',
  },
  extensionsToTreatAsEsm: [],
};

export default config;
