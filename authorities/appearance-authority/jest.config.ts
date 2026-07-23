import type { Config } from 'jest';
const config: Config = {
  displayName: 'appearance-authority',
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/+(*.)+(spec|test).+(ts|tsx|js)'],
  transform: { '^.+\\.tsx?$': 'ts-jest' },
  moduleNameMapper: {
    '^@titan/(.*)$': '<rootDir>/../../libs/$1/src',
  },
};
export default config;
