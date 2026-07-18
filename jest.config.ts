import type { Config } from 'jest';

const config: Config = {
  projects: ['<rootDir>/libs/*/jest.config.ts', '<rootDir>/services/*/jest.config.ts'],
};

export default config;
