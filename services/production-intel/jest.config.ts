// Copyright (c) 2025. Cognizyn — Titan Production Suite. MIT License.
import type { Config } from 'jest';

const config: Config = {
  displayName: 'production-intel',
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^@titan/common$': '<rootDir>/../../libs/common/__mocks__/@titan/common.ts',
    '^(\\.\\.?\\/.*)\\.js$': '$1',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  },
};

export default config;
