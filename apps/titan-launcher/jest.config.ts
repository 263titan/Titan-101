import type { Config } from 'jest';
const config: Config = {
  displayName: 'titan-launcher',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testMatch: ['<rootDir>/src/**/*.(spec|test).(ts|tsx|js)'],
};
export default config;
