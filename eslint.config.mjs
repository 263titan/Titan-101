import tseslint from 'typescript-eslint';
import nxPlugin from '@nx/eslint-plugin';
import eslintJs from '@eslint/js';

export default [
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['**/*.ts', '**/*.tsx'],
  })),
  {
    files: ['**/*.ts', '**/*.tsx'],
    plugins: {
      '@nx': nxPlugin,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-require-imports': 'off',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      '@nx/enforce-module-boundaries': ['error', {
        allow: ['^@titan/.*', '^@nx/.*'],
      }],
    },
  },
  {
    files: ['**/*.js', '**/*.jsx'],
    ...eslintJs.configs.recommended,
    plugins: {
      '@nx': nxPlugin,
    },
    rules: {},
  },
  {
    ignores: ['**/dist/**', '**/out/**', '**/node_modules/**', '**/build/**', '**/coverage/**', '**/storybook-static/**'],
  },
];
