import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Les fichiers qui ont besoin du DOM le demandent avec
    // `// @vitest-environment jsdom`. Le Blob de jsdom n'est pas clonable
    // dans IndexedDB, donc les tests de stockage restent sous Node.
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
});
