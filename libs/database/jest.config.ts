import type { Config } from 'jest';
const config: Config = {
  displayName: '@titan/database',
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@titan/common(.*)$': '<rootDir>/../common/src$1',
    '^@titan/database(.*)$': '<rootDir>/src$1',
  },
  coverageDirectory: '../../coverage/libs/database',
};
export default config;
