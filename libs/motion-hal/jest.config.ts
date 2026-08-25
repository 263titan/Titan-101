import type { Config } from 'jest';

const config: Config = {
  displayName: '@titan/motion-hal',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@titan/motion-hal(.*)$': '<rootDir>/src$1',
  },
  coverageDirectory: '../../coverage/libs/motion-hal',
};

export default config;
