import type { Config } from 'jest';
const config: Config = {
  displayName:     'integration',
  preset:          '../../jest.preset.cjs',
  testEnvironment: 'node',
  testMatch:       ['**/*.test.ts'],
  moduleNameMapper: {
    '^(\\.{1,2}/.*)\\.js$': '$1',
    '^@titan/common(.*)$':     '<rootDir>/../../libs/common/src$1',
    '^@titan/database(.*)$':   '<rootDir>/../../libs/database/src$1',
    '^@titan/networking(.*)$': '<rootDir>/../../libs/networking/src$1',
  },
  moduleFileExtensions: ['ts','tsx','js','jsx','json'],
  extensionsToTreatAsEsm: [],
  transformIgnorePatterns: ['node_modules/(?!(jose)/)'],
  testTimeout: 15000,
  coverageDirectory: '../../coverage/integration',
};
export default config;
