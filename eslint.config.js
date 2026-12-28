import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dist-visualizer', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // Typed-array maths is full of provably in-range indexing.
      '@typescript-eslint/no-non-null-assertion': 'off',
      // `const { gone: _, ...rest } = thing` is how to copy something without one part.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-console': 'error',
    },
  },
  {
    // Uploaded media must never leave the device, so the app may not talk to a network at all. The
    // browser's own policy (vite.config.ts) cannot block WebRTC, which makes this rule matter.
    files: ['src/**/*.ts', 'visualizer/**/*.ts'],
    rules: Object.fromEntries(
      [
        ['no-restricted-globals', (name) => name],
        ['no-restricted-properties', (property) => ({ property })],
      ].map(([rule, entry]) => [
        rule,
        [
          'error',
          ...[
            'fetch',
            'XMLHttpRequest',
            'WebSocket',
            'WebSocketStream',
            'WebTransport',
            'EventSource',
            'RTCPeerConnection',
            'sendBeacon',
          ].map(entry),
        ],
      ]),
    ),
  },
  {
    // Runs outside the page. It may fetch, because it only ever sees the app's own files.
    files: ['src/serviceWorker.js'],
    languageOptions: {
      globals: {
        self: 'readonly',
        caches: 'readonly',
        URL: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
      },
    },
  },
  {
    // The engine never reaches up into the UI.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/ui/**'], message: 'The engine must not import UI code.' }] },
      ],
    },
  },
);
