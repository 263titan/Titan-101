/**
 * Shared Jest transpilation for the TypeScript ~5.8.3 workspace.
 * Babel parses TypeScript syntax without depending on the TypeScript compiler.
 */
module.exports = {
  transform: {
    '^.+\\.[tj]sx?$': [
      'babel-jest',
      {
        presets: [
          ['@babel/preset-env', { targets: { node: 'current' } }],
          ['@babel/preset-typescript', { allExtensions: true, isTSX: true }],
          ['@babel/preset-react', { runtime: 'automatic' }],
        ],
      },
    ],
  },
};
