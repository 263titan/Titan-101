import type { Config } from 'jest';
const config: Config = {
  displayName:     'integration',
  preset:          'ts-jest',
  testEnvironment: 'node',
  testMatch:       ['**/*.test.ts'],
  moduleNameMapper: {
    '^@titan/common(.*)$':     '<rootDir>/../../libs/common/src$1',
    '^@titan/database(.*)$':   '<rootDir>/../../libs/database/src$1',
    '^@titan/networking(.*)$': '<rootDir>/../../libs/networking/src$1',
  },
  moduleFileExtensions: ['ts','tsx','js','jsx','json'],
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/../../tsconfig.base.json', useESM: false }] },
  extensionsToTreatAsEsm: [],
  testTimeout: 15000,
  coverageDirectory: '../../coverage/integration',
};
export default config;
