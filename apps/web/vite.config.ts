import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Firebase decoupe par produit : meilleure mise en cache entre deploiements et
        // telechargements en parallele ; App Check reste un chunk a la demande.
        manualChunks(id) {
          const fb = /node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?@?firebase\/([^/]+)/.exec(id);
          if (fb) {
            const pkg = fb[1] as string;
            if (pkg.startsWith('app-check')) return undefined;
            if (pkg.startsWith('firestore')) return 'firebase-firestore';
            if (pkg.startsWith('database')) return 'firebase-database';
            if (pkg.startsWith('storage')) return 'firebase-storage';
            if (pkg.startsWith('auth')) return 'firebase-auth';
            return 'firebase-core';
          }
          if (id.includes('node_modules/react')) return 'react';
        },
      },
    },
  },
  server: { port: 5173 },
});
