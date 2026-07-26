import type { Config } from 'jest';
const config: Config = {
  displayName: '@titan/database',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@titan/common(.*)$': '<rootDir>/../common/src$1',
    '^@titan/database(.*)$': '<rootDir>/src$1',
  },
  coverageDirectory: '../../coverage/libs/database',
};
export default config;
