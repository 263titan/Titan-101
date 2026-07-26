import type { Config } from 'jest';

const config: Config = {
  displayName: 'production-intel',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@titan/common$': '<rootDir>/../../libs/common/__mocks__/@titan/common.ts',
    '^(\\.\\.?\\/.*)\\.js$': '$1',
  },
};

export default config;
