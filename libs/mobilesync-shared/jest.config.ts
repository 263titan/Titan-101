import type { Config } from 'jest';

const config: Config = {
  displayName: 'mobilesync-shared',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  testMatch: ['<rootDir>/src/**/*.(spec|test).(ts|tsx|js)'],
  coverageDirectory: '../../coverage/libs/mobilesync-shared',
};

export default config;