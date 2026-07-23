import type { Config } from 'jest';
const config: Config = {
  displayName: 'titan-mobilesync-android',
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/+(*.)+(spec|test).+(ts|tsx|js)'],
  transform: { '^.+\\.tsx?$': 'ts-jest' },
};
export default config;
