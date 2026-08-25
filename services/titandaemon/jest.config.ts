import type { Config } from 'jest';

const config: Config = {
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts', '**/*.spec.ts'],
  moduleNameMapper: {
    '^@titan/common$': '<rootDir>/../../libs/common/__mocks__/@titan/common.ts',
    '^(\\.\\.?\\/.*)\\.js$': '$1',
  },
};

export default config;
