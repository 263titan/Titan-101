/** @type {import('jest').Config} */
module.exports = {
  preset: '../../jest.preset.cjs',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@titan/common$': '<rootDir>/__mocks__/@titan/common.ts',
    '^(\\.\\.?\\/.*)\\.js$': '$1',
  },
};
