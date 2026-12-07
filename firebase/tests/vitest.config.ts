import { defineConfig } from 'vitest/config';

// Les fichiers partagent les memes emulateurs : execution sequentielle.
export default defineConfig({ test: { fileParallelism: false, testTimeout: 20000 } });
