import type { Config } from 'jest';
const config: Config = {
  displayName: '@titan/common',
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: { '^@titan/common(.*)$': '<rootDir>/src$1' },
  coverageDirectory: '../../coverage/libs/common',
};
export default config;
