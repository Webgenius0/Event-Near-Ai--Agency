import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  {
    ignores: [
      '.next/**',
      '.next-*/**', // NEXT_DIST_DIR builds (e2e-api dev server, TASK-093)
      'node_modules/**',
      'public/mockServiceWorker.js',
      'src/types/*.generated.ts',
      'src/theme/tokens.generated.ts',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/mocks/*', '!@/mocks/runtime'],
              message: 'UI and state code never import a mock (spine §4). Use a repository.',
            },
          ],
        },
      ],
    },
  },
  {
    // The mock layer itself, its bootstrap and tests may import mocks.
    files: ['src/mocks/**', 'src/components/providers/mock-provider.tsx', 'src/components/dev/**', '**/*.test.ts', '**/*.test.tsx', 'src/test/**'],
    rules: { 'no-restricted-imports': 'off' },
  },
];

export default config;
