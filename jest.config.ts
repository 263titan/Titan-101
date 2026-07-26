import type { Config } from 'jest';

const config: Config = {
  projects: [
    '<rootDir>/apps/*/jest.config.ts',
    '<rootDir>/authorities/*/jest.config.ts',
    '<rootDir>/libs/*/jest.config.ts',
    '<rootDir>/sdk/*/jest.config.ts',
    '<rootDir>/services/*/jest.config.ts',
    '<rootDir>/tests/integration/jest.config.ts',
  ],
};

export default config;
