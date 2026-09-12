import type { Config } from 'jest';

const config: Config = {
  displayName: 'titan-printsync',
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@titan/motion-hal(.*)$': '<rootDir>/../../libs/motion-hal/src$1',
  },
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  coverageDirectory: '../../coverage/apps/titan-printsync',
};

export default config;
