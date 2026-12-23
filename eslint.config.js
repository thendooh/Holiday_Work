import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      // Typed-array maths is full of provably in-range indexing.
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-console': 'error',
    },
  },
  {
    // Uploaded media must never leave the device, so the app may not talk to a network at all. The
    // browser's own policy (vite.config.ts) cannot block WebRTC, which makes this rule matter.
    files: ['src/**/*.ts'],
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
