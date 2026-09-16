import config from '@commitlint/config-conventional';

export default {
  ...config,
  rules: {
    ...config.rules,
    'type-enum': [2, 'always', ['feat', 'fix', 'refactor', 'perf', 'test', 'docs', 'build', 'ci', 'chore', 'revert']],
    'scope-empty': [2, 'never'],
    'subject-min-length': [2, 'always', 5],
  },
};